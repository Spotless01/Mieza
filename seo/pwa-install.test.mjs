import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import PWA from "../js/pwa-install.js";
import {buildCatalogue} from "./build.mjs";
const {createFlow,platform,standalone,storageAdapter,PREF,DISMISS_MS,ACCEPT_MS}=PWA;
const read=file=>fs.readFile(new URL("../"+file,import.meta.url),"utf8");
function fixture(kind="desktop",opts={}){
  let value=0,time=1000;
  const storage={read:()=>value,write:v=>{value=v;}};
  return {storage,now:()=>time,advance:ms=>{time+=ms;},flow:createFlow({kind,storage,now:()=>time,...opts})};
}
function promptEvent(choice="accepted"){
  let calls=0,prevented=0;
  return {get calls(){return calls;},get prevented(){return prevented;},preventDefault(){prevented++;},prompt(){calls++;return Promise.resolve({outcome:choice});}};
}
test("recognises iOS including desktop iPad, Android, Mac Safari and embedded browsers",()=>{
  assert.equal(platform({userAgent:"iPhone Safari"}),"ios");
  assert.equal(platform({userAgent:"iPhone CriOS Safari"}),"iosOther");
  assert.equal(platform({userAgent:"Macintosh Safari",platform:"MacIntel",maxTouchPoints:5}),"ios");
  assert.equal(platform({userAgent:"Android Chrome"}),"android");
  assert.equal(platform({userAgent:"Android Instagram"}),"inApp");
  assert.equal(platform({userAgent:"iPhone GSA/123 Safari"}),"inApp");
  assert.equal(platform({userAgent:"Macintosh Safari"}),"safariMac");
  assert.equal(platform({userAgent:"Macintosh Chrome Safari"}),"desktop");
  assert.equal(platform({userAgent:"Windows Firefox"}),"desktop");
});
test("standalone application contexts and Mieza native wrapper suppress recommendations",()=>{
  const win={document:{referrer:""},matchMedia:q=>({matches:q==="(display-mode: standalone)"})};
  assert.ok(standalone(win,{}));
  win.matchMedia=()=>({matches:false});assert.ok(!standalone(win,{}));
  assert.ok(standalone(win,{standalone:true}));
  win.document.referrer="android-app://com.mieza.marketplace/";assert.ok(standalone(win,{}));
  win.document.referrer="android-app://com.mieza.marketplace.other/";assert.ok(!standalone(win,{}));
  const {flow}=fixture("ios",{isStandalone:()=>true});assert.ok(flow.current().installed);assert.ok(!flow.current().visible);
});
test("desktop waits for browser eligibility and never prompts without a click",async()=>{
  const {flow,storage,now}=fixture();const e=promptEvent();
  assert.equal(flow.current().visible,false);
  flow.capture(e);assert.equal(e.prevented,1);assert.equal(e.calls,0);
  assert.ok(flow.current().native&&flow.current().visible);
  await flow.action();assert.equal(e.calls,1);assert.ok(flow.current().installed);
  assert.equal(storage.read(),now()+ACCEPT_MS);assert.ok(!flow.current().visible);
  await flow.action();assert.equal(e.calls,1);
});
test("legacy prompt.userChoice works and a dismissed event cannot be reused",async()=>{
  const {flow,storage,now}=fixture("android");
  let calls=0;flow.capture({prompt(){calls++;},userChoice:Promise.resolve({outcome:"dismissed"})});
  await flow.action();assert.equal(storage.read(),now()+DISMISS_MS);assert.ok(!flow.current().visible);
  await flow.action(true);assert.equal(calls,1);assert.ok(flow.current().guide);
});
test("modern browser install API runs synchronously from action and rejects duplicate clicks",async()=>{
  let calls=0,resolve;const {flow}=fixture("desktop",{installNative:()=>{calls++;return new Promise(r=>resolve=r);}});
  assert.equal(calls,0);assert.ok(flow.current().native);
  const first=flow.action();assert.equal(calls,1);assert.ok(flow.current().busy);
  await flow.action();assert.equal(calls,1);resolve();await first;assert.ok(flow.current().installed);
});
test("native API unavailable falls back without issuing another prompt on the same click",async()=>{
  const {flow}=fixture("android",{installNative:()=>Promise.reject(Error("Unavailable"))});
  const event=promptEvent();flow.capture(event);
  await flow.action();assert.equal(event.calls,0);assert.ok(flow.current().guide);assert.match(flow.current().message,/not available/);
  await flow.action();assert.equal(event.calls,1);assert.ok(flow.current().installed);
});
test("native cancellation respects dismissal and Safari gives manual instructions",async()=>{
  const {flow,storage,now}=fixture("desktop",{installNative:()=>Promise.reject(Object.assign(Error("cancel"),{name:"AbortError"}))});
  await flow.action();assert.equal(storage.read(),now()+DISMISS_MS);assert.ok(!flow.current().visible);
  for(const [kind,expected] of [["ios","Add to Home Screen"],["safariMac","Add to Dock"],["iosOther","in Safari"],["inApp","regular browser"]]){
    const f=fixture(kind).flow;assert.ok(f.current().visible&&!f.current().native);
    await f.action();assert.ok(f.current().guide&&f.current().steps.join(" ").includes(expected));
  }
});
test("seven-day dismissal survives navigation but manual installation stays accessible",async()=>{
  const {flow,storage,now,advance}=fixture("ios");flow.dismiss();
  const next=createFlow({kind:"ios",storage,now});assert.ok(!next.current().visible);
  await next.action(true);assert.ok(next.current().visible&&next.current().guide);
  advance(DISMISS_MS+1);assert.ok(createFlow({kind:"ios",storage,now}).current().visible);
});
test("appinstalled event preserves accepted cooldown even if an older prompt settles later",async()=>{
  const {flow,now,storage}=fixture("android");let resolve;
  flow.capture({prompt:()=>new Promise(r=>resolve=r)});
  const pending=flow.action();flow.accepted();resolve({outcome:"dismissed"});await pending;
  assert.equal(storage.read(),now()+ACCEPT_MS);assert.ok(flow.current().installed);
  assert.ok(!createFlow({kind:"android",storage,now}).current().visible);
});
test("storage is optional, bounded to a preference, and newer fallback values win",()=>{
  const map=new Map(),session={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
  const win={get localStorage(){throw Error("blocked");},sessionStorage:session};
  const storage=storageAdapter(win);storage.write(10000);assert.equal(storage.read(),10000);
  assert.deepEqual([...map.keys()],[PREF]);
  const stale={getItem:()=>"100",setItem(){throw Error("blocked");}};
  assert.equal(storageAdapter({localStorage:stale,sessionStorage:session}).read(),10000);
  map.set(PREF,"Infinity");assert.equal(storage.read(),0);
  assert.doesNotThrow(()=>fixture("ios",{storage:{read(){throw Error();},write(){throw Error();}}}).flow.dismiss());
});
test("install preference updates across tabs without deleting data",()=>{
  const {flow,storage,now}=fixture("android");assert.ok(flow.current().visible);
  storage.write(now()+DISMISS_MS);flow.refreshPreference();assert.ok(!flow.current().visible);
});
test("one unchanged manifest identity, shared deep links and generated catalogue pages support installation; checkout and admin do not prompt",async()=>{
  const manifest=JSON.parse(await read("manifest.json"));
  assert.equal(manifest.id,"/");assert.equal(manifest.start_url,"/");assert.equal(manifest.scope,"/");assert.equal(manifest.display,"standalone");
  for(const size of ["192x192","512x512"])assert.ok(manifest.icons.some(i=>i.sizes===size));
  function verify(html){
    assert.match(html,/rel="manifest" href="\/manifest\.json"/);
    assert.match(html,/src="\/js\/pwa-install\.js\?[^"]+" defer/);
    assert.match(html,/href="\/css\/pwa-install\.css\?[^"]+"/);
    assert.equal((html.match(/id="miezaInstallSlot"/g)||[]).length,1);
  }
  const home=await read("index.html"),product=await read("product.html"),shop=await read("shop.html");
  for(const html of [home,product,shop,await read("catalog/index.html")])verify(html);
  assert.match(home,/data-mieza-install-trigger/);
  const {pages}=buildCatalogue([{_id:"a".repeat(24),shopName:"Fixture",shopLocation:"Obuasi, Ghana",products:[{_id:"b".repeat(24),name:"Rice",price:40,category:"Food"}]}],[{_id:"c".repeat(24),title:"Repair",location:"Obuasi, Ghana",category:"Repair"}],{product,shop});
  for(const [url,html] of pages){if(url.startsWith("/catalog/"))verify(html);}
  for(const file of ["cart.html","admin-dashboard.html","backend/admin-ui/admin-dashboard.html","admin-login.html","track-order.html","rider-dashboard.html"])
    assert.doesNotMatch(await read(file),/pwa-install\.js|miezaInstallSlot/);
});

test("homepage removes obsolete app-store promotion, mock phone and waitlist while retaining real install links",async()=>{
  const home=await read("index.html");
  assert.doesNotMatch(home,/coming soon|app-store versions launch|appNotifyEmail|notifyBtn|app-waitlist|miezaAppSection|app-phone|phone-frame|phone-screen|mini-order|notify-box/i);
  const header=home.match(/<header[\s\S]*?<\/header>/i)?.[0]||"";
  const footer=home.match(/<footer[\s\S]*?<\/footer>/i)?.[0]||"";
  for(const section of [header,footer]){
    assert.match(section,/<a href="#miezaInstallSlot" data-mieza-install-trigger>Install Mieza<\/a>/);
  }
  assert.equal((home.match(/data-mieza-install-trigger/g)||[]).length,2);
  assert.equal((home.match(/id="miezaInstallSlot"/g)||[]).length,1);
});
