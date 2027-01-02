// Loopback-only fixture: no production API, no payments, no real push or SMS.
// Use --check for deterministic headless Chrome/Edge layout tests.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const check=process.argv.includes("--check");
const files={"location.js":"js/location-picker.js","location.css":"css/location-picker.css","alerts.js":"js/admin-alerts.js"};
const shell=(title,body)=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>
*{box-sizing:border-box}body{margin:0;background:#f2f7f4;color:#173c30;font:16px system-ui}main{max-width:580px;margin:auto;padding:20px}section{background:#fff;padding:16px;border:1px solid #dce8e1;border-radius:14px}h1{font-size:1.3rem;margin-top:0}p{line-height:1.5}button,input,select{font:inherit}button,select,input{min-height:44px}input,select{width:100%;border:1px solid #b7c9c0;border-radius:8px;padding:8px}button{background:#086b4a;color:white;border:0;border-radius:8px;padding:10px;cursor:pointer}button:disabled{opacity:.6}a{color:#086b4a}.nav{display:flex;gap:12px;flex-wrap:wrap;margin:8px 0 20px}#result{white-space:pre-wrap}</style><link rel="stylesheet" href="/location.css"><main>${body}</main></html>`;
const nav='<div class="nav"><a href="/location?kind=vendor">Vendor location</a><a href="/location?kind=customer">Customer checkout</a><a href="/location?kind=rider">Rider registration</a><a href="/alerts?account=a">Admin alerts</a></div>';
const locationPage=kind=>shell("Mieza location preview",nav+`<section><h1>${kind==="vendor"?"Shop location":kind==="rider"?"Rider registration location":"Delivery location"}</h1><p>Local preview, no registration or order is submitted. Choose a simulated GPS outcome to test automatic capture and manual recovery. Search is simulated (try Obuasi, Kumasi, Accra or KNUST); the interactive preview uses real map tiles. The test map does not prove real place coverage.</p><label>GPS test mode<select id="mode"><option value="precise">Precise GPS</option><option value="usable">Usable GPS (135 m)</option><option value="improving">GPS improves while listening</option><option value="coarse">Very approximate GPS (1200 m)</option><option value="denied">Permission denied</option><option value="unavailable">GPS unavailable</option><option value="real">Real device GPS</option></select></label><p><label>Confirmed address<input id="address" readonly></label></p><button type="button" id="gps">📍 Capture location</button><p id="status"></p><input type="hidden" id="lat"><input type="hidden" id="lng"><p id="quote">No location selected</p><button type="button" id="continue">Test continue</button><p id="result" role="status"></p></section><script>
const native=navigator.geolocation,mode=document.getElementById("mode");
const sample=accuracy=>({coords:{latitude:6.2,longitude:-1.67,accuracy}});
const fakeWatches=new Map();let nextWatch=0;
function simulatedWatch(ok){const id=++nextWatch;const timers=[400,110,25].map((accuracy,i)=>setTimeout(()=>ok(sample(accuracy)),40*(i+1)));fakeWatches.set(id,timers);return id;}
function clearSimulatedWatch(id){for(const timer of fakeWatches.get(id)||[])clearTimeout(timer);fakeWatches.delete(id);}
Object.defineProperty(navigator,"geolocation",{configurable:true,value:{
 getCurrentPosition(ok,err,options){const m=mode.value;if(m==="real"){if(native)native.getCurrentPosition(ok,err,options);else err({code:2});return;}if(m==="denied"||m==="unavailable"){err({code:m==="denied"?1:2});return;}ok(sample(m==="coarse"?1200:m==="improving"?900:m==="usable"?135:12));},
 get watchPosition(){return mode.value==="real"?native?.watchPosition?.bind(native):mode.value==="improving"?simulatedWatch:undefined;},
 get clearWatch(){return mode.value==="real"?native?.clearWatch?.bind(native):mode.value==="improving"?clearSimulatedWatch:undefined;}
}});
window.fetch=async(url,opts)=>{const body=JSON.parse(opts.body);if(String(url).endsWith("/location-label"))return {ok:true,json:async()=>({label:"Sample area, Ghana (preview only)"})};if(String(url).endsWith("/location-search")){const places=[{lat:6.202,lng:-1.67,label:"Obuasi, Ashanti, Ghana"},{lat:6.223,lng:-1.66,label:"KNUST Obuasi Campus, Ghana"},{lat:6.688,lng:-1.624,label:"Kumasi, Ashanti, Ghana"},{lat:5.56,lng:-0.205,label:"Accra, Ghana"}];return {ok:true,json:async()=>({results:places.filter(p=>p.label.toLowerCase().includes(body.query.toLowerCase()))})};}throw Error("Network blocked in preview");};
${check?String.raw`// Deterministic Leaflet double: no real map or provider traffic in --check.
let fixtureZoom=7,fixtureCenter=[],fixtureEvents={},fixtureTileEvents={},fixtureFailTiles=true;
window.L={map(node){node.textContent="Map test fixture";return {setView(c,z){fixtureCenter=c;fixtureZoom=z;return this;},getZoom(){return fixtureZoom;},on(n,fn){fixtureEvents[n]=fn;},remove(){node.textContent="";},removeLayer(){},invalidateSize(){}};},tileLayer(){return {on(n,fn){fixtureTileEvents[n]=fn;return this;},addTo(){fixtureTileEvents.tileload?.();if(fixtureFailTiles)fixtureTileEvents.tileerror?.();fixtureTileEvents.load?.();return this;}};},circleMarker(){return {addTo(){return this;},setLatLng(){}};}};
window.fixtureMapClick=(lat,lng,zoom)=>{fixtureZoom=zoom;fixtureEvents.click?.({latlng:{lat,lng}});};
window.fixtureMapCenter=()=>fixtureCenter;
window.fixtureRecoverTiles=()=>{fixtureFailTiles=false;};`:""}

</script><script src="/location.js"></script><script>
const get=id=>document.getElementById(id),picker=MiezaLocation.mount({button:get("gps"),address:get("address"),status:get("status"),latitude:get("lat"),longitude:get("lng"),onReset(){get("quote").textContent="No location selected";get("result").textContent="";},onCommit(lat,lng){get("quote").textContent=${JSON.stringify(kind==="customer"?"Sample delivery quote: GH₵10.00 (not a real quote)":"Registration location ready")};}});
get("continue").onclick=()=>{get("result").textContent=picker.ready()?"Confirmed location accepted in preview.":"Confirm a location first.";};
</script>`);
const alertsPage=account=>shell("Mieza admin alerts preview",nav+`<section><h1>Admin notification preference</h1><p>Simulated account ${account.toUpperCase()}, no real push provider. Enable alerts, sign out, then return as the same account.</p><button id="adminAlertToggle" disabled>Enable admin alerts</button><button id="adminAlertCancel" hidden>Turn off saved alert preference</button><p id="adminAlertStatus" role="status"></p><p><a href="/alerts?account=${account==="a"?"b":"a"}">Switch test account</a> · <a href="/alerts?account=${account}">Simulate sign out and sign back in</a></p><p id="result"></p></section><script>
const fakeSub={toJSON:()=>({endpoint:"fixture",keys:{auth:"fixture",p256dh:"fixture"}}),unsubscribe:async()=>true};
const registration={pushManager:{getSubscription:async()=>fakeSub}};
Object.defineProperty(navigator,"serviceWorker",{configurable:true,value:{register:async()=>registration,ready:Promise.resolve(registration),getRegistration:async()=>registration}});
Object.defineProperty(window,"Notification",{configurable:true,value:{permission:"granted",requestPermission:async()=>"granted"}});window.PushManager=function(){};
sessionStorage.setItem("adminToken","cookie-session");
window.fetch=async(url,opts)=>{const data=JSON.parse(opts.body);document.getElementById("result").textContent=(url.endsWith("/admin-subscribe")?"Registered":"Unregistered")+" simulated account "+data.accountId[0].toUpperCase();return {ok:true,status:204};};
</script><script src="/alerts.js"></script><script>initializeMiezaAdminAlerts({id:${JSON.stringify(account.repeat(24))},role:"owner"});</script>`);
const runner=shell("Mieza location test",String.raw`<pre id="result">PENDING</pre><script>
const wait=ms=>new Promise(r=>setTimeout(r,ms)),out=document.getElementById("result");
const assert=(x,m)=>{if(!x)throw Error(m);};
async function until(fn){for(let i=0;i<80;i++){if(fn())return;await wait(20);}throw Error("Timed out");}
async function frame(url,width){const f=document.createElement("iframe");f.style.cssText="display:block;width:"+width+"px;height:900px;border:0";const p=new Promise(r=>f.onload=r);f.src=url;document.body.append(f);await p;return f;}
async function testWidth(width){
 for(const kind of ["vendor","customer","rider"]){
  const f=await frame("/location?kind="+kind,width),d=f.contentDocument,w=f.contentWindow,q=s=>d.querySelector(s);
  assert(q(".location-manual-toggle").hidden,"Manual fallback initially visible");
  assert(q(".location-manual").hidden,"Map initially visible");
  q("#mode").value="denied";q("#gps").click();await until(()=>!q(".location-manual-toggle").hidden);
  assert(q(".location-manual").hidden,"Map opened without choosing manual");
  assert(q("#status").textContent.includes("permission"),"Missing permission guidance");
  assert(!q("#lat").value,"Denied GPS must not set coordinates");
  q("#continue").click();assert(q("#result").textContent.includes("Confirm"),"Invalid location accepted");
  q(".location-manual-toggle").click();await until(()=>!q(".location-map").hidden);
  const panel=q(".mieza-location-picker");assert(panel.scrollWidth<=panel.clientWidth+1,"Location form overflow");
  assert(!q(".location-lat")&&!q(".location-lng"),"Coordinate inputs are exposed");
  assert(q(".location-confirm").disabled,"Confirm enabled before map selection");
  await until(()=>!q(".location-open-map").hidden);
  w.fixtureMapClick(6.21,-1.66,17);assert(q(".location-confirm").disabled,"Partly loaded map accepted a point");
  w.fixtureRecoverTiles();q(".location-open-map").click();await until(()=>q(".location-open-map").hidden&&!q(".location-map").hidden);
  q(".location-search-input").value="Kyekyewere Obuasi";q(".location-search-button").click();await until(()=>q(".location-shorter-search"));
  assert(q(".location-search-alternatives").textContent.includes("Kyekyewere"),"Missing shorter search");

  q(".location-search-input").value="Obuasi";q(".location-search-button").click();
  await until(()=>q(".location-search-result"));
  q(".location-search-result").click();
  assert(w.fixtureMapCenter()[0]===6.202,"Search did not center map");
  assert(!q("#lat").value&&q(".location-confirm").disabled,"Search committed unconfirmed point");
  w.fixtureMapClick(6.21,-1.66,10);assert(q(".location-confirm").disabled,"Low zoom allowed");
  w.fixtureMapClick(6.21,-1.66,17);assert(!q(".location-confirm").disabled,"Exact point cannot be confirmed");
  assert(!q("#lat").value,"Point committed before confirmation");
  q(".location-confirm").click();await until(()=>q("#lat").value==="6.21"&&!q("#gps").disabled);
  q("#continue").click();assert(q("#result").textContent.includes("accepted"),"Manual selection not accepted");
  assert(q(".location-manual-toggle").hidden,"Manual option stayed visible after confirmation");
  q("#mode").value="coarse";q("#gps").click();await until(()=>!q(".location-manual-toggle").hidden);
  assert(!q("#lat").value,"Coarse GPS was silently accepted");q(".location-manual-toggle").click();await until(()=>!q(".location-map").hidden);
  q(".location-cancel").click();q("#mode").value="precise";q("#gps").click();await until(()=>q("#lat").value==="6.2"&&!q("#gps").disabled);
  q("#continue").click();assert(q("#result").textContent.includes("accepted"),"Precise GPS not accepted");
  assert(q(".location-manual-toggle").hidden,"Successful GPS revealed manual fallback");
  for(const mode of ["usable","improving"]){
   q("#mode").value=mode;q("#gps").click();await until(()=>q("#lat").value==="6.2"&&!q("#gps").disabled);
   assert(q(".location-manual-toggle").hidden,"Usable or improving GPS revealed manual fallback");
   assert(q("#status").textContent==="","GPS success status should be empty");
   
  }
  q("#mode").value="unavailable";q("#gps").click();await until(()=>!q(".location-manual-toggle").hidden);
  assert(!q("#lat").value,"Unavailable GPS reused old location");f.remove();
 }
 return width+"px: vendor, checkout and rider; precise/usable/improving GPS, failure-only map, failed-tile blocking, retry, shorter search, exact pin, no visible coordinates, recovery OK";
}
(async()=>{try{
 const lines=[];for(const w of [320,390,768,1280])lines.push(await testWidth(w));
 let f=await frame("/alerts?account=a",390);let d=f.contentDocument;
 d.getElementById("adminAlertToggle").click();await until(()=>d.getElementById("adminAlertToggle").textContent==="Disable admin alerts");f.remove();
 f=await frame("/alerts?account=b",390);d=f.contentDocument;assert(d.getElementById("adminAlertToggle").textContent==="Enable admin alerts","Other account inherited preference");f.remove();
 f=await frame("/alerts?account=a",390);d=f.contentDocument;await until(()=>d.getElementById("adminAlertToggle").textContent==="Disable admin alerts");d.getElementById("adminAlertToggle").click();await until(()=>d.getElementById("adminAlertToggle").textContent==="Enable admin alerts");f.remove();
 out.textContent="MIEZA_LOCATION_RELIABILITY_PASS\n"+lines.join("\n")+"\nAdmin preference: re-login, separate account and opt-out OK";
 }catch(e){out.textContent="MIEZA_LOCATION_RELIABILITY_FAIL\n"+e.message;}})();
</script>`);
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,"http://127.0.0.1"),p=u.pathname;
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Robots-Tag","noindex, nofollow");
  res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: https://tile.openstreetmap.org https://unpkg.com; frame-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'");
  if(req.method!=="GET"){res.writeHead(405).end();return;}
  if(files[p.slice(1)]){res.setHeader("Content-Type",p.endsWith(".js")?"application/javascript; charset=utf-8":"text/css; charset=utf-8");res.end(await fs.readFile(path.join(root,files[p.slice(1)])));return;}
  res.setHeader("Content-Type","text/html; charset=utf-8");
  if(p==="/location"||p==="/")res.end(locationPage(["customer","rider"].includes(u.searchParams.get("kind"))?u.searchParams.get("kind"):"vendor"));
  else if(p==="/alerts")res.end(alertsPage(u.searchParams.get("account")==="b"?"b":"a"));
  else if(check&&p==="/check")res.end(runner);
  else res.writeHead(404).end("Not found");
 }catch{res.writeHead(500).end("Preview failed");}
});
await new Promise(r=>server.listen(check?0:4180,"127.0.0.1",r));
if(!check){console.log("MIEZA LOCAL RELIABILITY PREVIEW — sample data; no production API, payments, SMS or push\nVendor: http://127.0.0.1:4180/location?kind=vendor\nCheckout: http://127.0.0.1:4180/location?kind=customer\nRider: http://127.0.0.1:4180/location?kind=rider\nAdmin: http://127.0.0.1:4180/alerts?account=a\nStop with Ctrl+C.");}
else{
 const candidates=[process.env.MIEZA_BROWSER,...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium"].filter(Boolean);
 let browser;for(const p of candidates){try{await fs.access(p);browser=p;break;}catch{}}
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-location-check-"));
 try{
  if(!browser)throw Error("Set MIEZA_BROWSER to Chrome or Edge.");
  const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--disable-background-timer-throttling","--no-first-run","--user-data-dir="+path.join(tmp,"profile"),"--window-size=1440,1000","--virtual-time-budget=25000","--dump-dom","http://127.0.0.1:"+server.address().port+"/check"],{timeout:90000,maxBuffer:4*1024*1024});
  const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";console.log(result);if(!result.startsWith("MIEZA_LOCATION_RELIABILITY_PASS"))process.exitCode=1;
 }finally{await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
}
