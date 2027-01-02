import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const Location=require("../js/location-picker.js");
const {coordinates}=require("../backend/utils/coordinates.js");
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const position=(accuracy,lat=6.2,lng=-1.67)=>({coords:{latitude:lat,longitude:lng,accuracy}});
const tick=()=>new Promise(r=>setImmediate(r));
function clock(){
  let id=0,now=0;const timers=new Map();
  return {timers,setTimeout(fn,ms){timers.set(++id,{fn,ms,due:now+ms});return id;},clearTimeout(i){timers.delete(i);},expire(){const [i,t]=Array.from(timers).sort((a,b)=>a[1].due-b[1].due)[0];timers.delete(i);now=t.due;t.fn();}};
}
test("fast fresh GPS, high-accuracy fallback and approximate location require manual confirmation",async()=>{
 const options=[];const geo={getCurrentPosition(ok,err,o){options.push(o);ok(position(options.length===1?120:25));}};
 const r=await Location.capture(geo);assert.equal(r.fix.accuracy,25);
 assert.deepEqual(options.map(o=>[o.enableHighAccuracy,o.maximumAge]),[[false,0],[true,0]]);
 const coarse=await Location.capture({getCurrentPosition(ok){ok(position(1200));}});
 assert.equal(coarse.reason,"approximate");assert.equal(coarse.hint.accuracy,1200);assert.equal(coarse.fix,undefined);
 let calls=0;const denied=await Location.capture({getCurrentPosition(ok,err){calls++;err({code:1});}});
 assert.equal(denied.reason,"denied");assert.equal(calls,1);
 assert.equal((await Location.capture(null)).reason,"unsupported");
});
test("hard deadline handles missing callbacks, late callbacks and cancelled GPS attempts",async()=>{
 const c=clock(),callbacks=[];const geo={getCurrentPosition(ok,err,o){callbacks.push(ok);}};
 const promise=Location.capture(geo,{clock:c});
 c.expire();await tick();assert.equal(callbacks.length,2);
 callbacks[0](position(1,8,-2));c.expire();assert.equal((await promise).reason,"unavailable");assert.equal(c.timers.size,0);
 let active=true;const p=Location.capture(geo,{clock:c,active:()=>active});active=false;callbacks.at(-1)(position(1));assert.equal((await p).reason,"cancelled");assert.equal(c.timers.size,0);
});
function watching(initial=900){
 const c=clock(),cleared=[],options=[],callbacks={};
 const geo={getCurrentPosition(ok,err,o){options.push(o);if(options.length===1)ok(position(initial));else{callbacks.snapshot=ok;callbacks.snapshotError=err;}},
 watchPosition(ok,err,o){callbacks.watch=ok;callbacks.error=err;callbacks.watchOptions=o;return 0;},
 clearWatch(id){cleared.push(id);}};
 return {c,cleared,options,callbacks,geo};
}
test("a coarse first reading does not end high-accuracy listening; best precise fix stops watch immediately",async()=>{
 const f=watching(),pending=Location.capture(f.geo,{clock:f.c});await tick();
 assert.deepEqual(f.options.map(o=>[o.enableHighAccuracy,o.maximumAge]),[[false,0]]);
 assert.equal(f.callbacks.watchOptions.enableHighAccuracy,true);assert.equal(f.callbacks.watchOptions.maximumAge,0);
 f.callbacks.watch(position(800));f.callbacks.watch(position(130));f.callbacks.watch(position(23));
 const result=await pending;assert.equal(result.fix.accuracy,23);assert.deepEqual(f.cleared,[0]);assert.equal(f.c.timers.size,0);
 f.callbacks.watch(position(1,9,-3));assert.equal(result.fix.lat,6.2);assert.deepEqual(f.cleared,[0]);
});
test("usable GPS within 200 metres gets a precision grace period; best fix wins and map remains unnecessary",async()=>{
 const f=watching(135),pending=Location.capture(f.geo,{clock:f.c});await tick();
 f.callbacks.watch(position(160,7,-2));f.callbacks.watch(position(90,6.21,-1.66));
 assert.equal(f.c.timers.size,2);f.c.expire();
 const result=await pending;assert.deepEqual(result.fix,{lat:6.21,lng:-1.66,accuracy:90});assert.deepEqual(f.cleared,[0]);assert.equal(f.c.timers.size,0);
 for(const [accuracy,accepted] of [[50,true],[51,true],[200,true],[201,false],[1200,false]]){
  const r=await Location.capture({getCurrentPosition(ok){ok(position(accuracy));}});
  assert.equal(!!r.fix,accepted);if(!accepted)assert.equal(r.reason,"approximate");
 }
});
test("transient watch errors fall back to a single high-accuracy snapshot without ignoring improving callbacks",async()=>{
 const f=watching(),pending=Location.capture(f.geo,{clock:f.c});await tick();
 f.callbacks.error({code:2});f.callbacks.error({code:3});assert.equal(f.options.length,2);
 f.callbacks.snapshot(position(100));f.callbacks.watch(position(28));
 assert.equal((await pending).fix.accuracy,28);assert.deepEqual(f.cleared,[0]);assert.equal(f.c.timers.size,0);
});
test("watch timeouts, denied permission and cancellation stop listening; stale fixes cannot become accepted",async()=>{
 const f=watching(),pending=Location.capture(f.geo,{clock:f.c});await tick();f.c.expire();
 const r=await pending;assert.equal(r.reason,"approximate");assert.equal(r.hint.accuracy,900);assert.deepEqual(f.cleared,[0]);assert.equal(f.c.timers.size,0);
 f.callbacks.watch(position(5));assert.equal(r.fix,undefined);
 const denied=watching(120),d=Location.capture(denied.geo,{clock:denied.c});await tick();denied.callbacks.error({code:1});
 assert.deepEqual(await d,{reason:"denied"});assert.deepEqual(denied.cleared,[0]);assert.equal(denied.c.timers.size,0);
 let active=true;const cancelled=watching(),p=Location.capture(cancelled.geo,{clock:cancelled.c,active:()=>active});await tick();active=false;
 cancelled.callbacks.watch(position(3));assert.deepEqual(await p,{reason:"cancelled"});assert.deepEqual(cancelled.cleared,[0]);assert.equal(cancelled.c.timers.size,0);
});
test("unsupported or throwing watch uses high-accuracy snapshot; synchronous watch success still clears its ID",async()=>{
 const f=watching();f.geo.watchPosition=()=>{throw Error("not supported");};
 const p=Location.capture(f.geo,{clock:f.c});await tick();f.callbacks.snapshot(position(105));assert.equal((await p).fix.accuracy,105);assert.equal(f.c.timers.size,0);
 const sync=watching();sync.geo.watchPosition=ok=>{ok(position(19));return 9;};
 assert.equal((await Location.capture(sync.geo,{clock:sync.c})).fix.accuracy,19);assert.deepEqual(sync.cleared,[9]);assert.equal(sync.c.timers.size,0);
});
test("strict coordinate validation rejects coercion, non-finite values and default zero pair",()=>{
 for(const [lat,lng] of [[null,2],["",2],[true,2],[[6],2],["0x6",2],["Infinity",1],[91,1],[1,-181],[0,0]])assert.equal(coordinates(lat,lng),null);
 assert.deepEqual(coordinates("6.2","-1.67"),{lat:6.2,lng:-1.67});
 assert.equal(Location.valid(Location.parse("6.2"),Location.parse("-1.67")),true);
 for(const invalid of ["", "0x6","6e0","abc","NaN"])assert.ok(Number.isNaN(Location.parse(invalid)));
 assert.equal(Location.point(position(-1)),null);assert.equal(Location.point(position(5,91,0)),null);
});
test("all three form integrations require confirmed coordinates; checkout clears the old signed quote",()=>{
 for(const p of ["cart.html","shop-register.html","rider-register.html"]){assert.match(read(p),/location-picker\.js\?v=20270102-map-repair/);assert.match(read(p),/location-picker\.css/);}
 const checkout=read("js/checkout.js"),vendor=read("js/shop-register.js");
 assert.match(checkout,/!locationPicker\?\.ready\(\)/);assert.match(vendor,/!locationPicker\?\.ready\(\)/);
 assert.match(checkout,/onReset:[\s\S]*?deliveryQuoteKey=null[\s\S]*?shopDeliveryQuoteTokens=\{\}/);
 assert.match(checkout,/onCommit:async\(latitude,longitude\)[\s\S]*?calculateDeliveryFees\(latitude,longitude\)/);
 assert.match(read("js/rider-register.js"),/!riderLocationPicker\?\.ready\(\)/);
 assert.match(read("js/partner-registration.js"),/miezaLocationReady\?\.\(\)/);
 assert.doesNotMatch(vendor,/watchPosition\(/);assert.doesNotMatch(checkout,/watchPosition\(/);
});
test("temporary status text is excluded from previews without excluding live marketplace or listing content",()=>{
 const home=read("index.html"),services=read("js/services.js");
 assert.match(home,/id="workingHours"[^>]*>\s*24\/7/);assert.match(home,/Browse Mieza online 24\/7; individual vendor hours and delivery availability vary/i);
 assert.match(home,/id="marketplaceLoadProgress" data-nosnippet/);
 assert.doesNotMatch(home,/id="miezaServicesGrid"[^>]*data-nosnippet/);
 assert.match(services,/data-nosnippet><h3>Could not load the service listings/);
 assert.doesNotMatch(services,/Services are temporarily unavailable/);
 assert.match(services,/retryMiezaServices/);
 for(const kind of ["shop","product"])assert.match(read(kind+".html"),new RegExp('id="'+kind+'Loading" data-nosnippet'));
 assert.match(read("js/shops.js"),/MARKETPLACE_TIMEOUT_MS = 75000/);
});
function adminFixture(store,{permission="granted",fail=false}={}){
 const A="a".repeat(24),B="b".repeat(24),calls=[],listeners={};
 const node=()=>({textContent:"",hidden:false,disabled:false,values:{},addEventListener(n,fn){this[n]=fn;},setAttribute(k,v){this.values[k]=v;}});
 const nodes={adminAlertToggle:node(),adminAlertCancel:node(),adminAlertStatus:node()};
 const sub={toJSON:()=>({endpoint:"fixture",keys:{auth:"fixture",p256dh:"fixture"}}),unsubscribe:async()=>{calls.push("unsubscribe");return true;}};
 const reg={pushManager:{getSubscription:async()=>sub}};
 const window={isSecureContext:true,PushManager:function(){},Notification:{},addEventListener(n,fn){listeners[n]=fn;}};
 const ctx={window,AbortController,setTimeout,clearTimeout,document:{getElementById:id=>nodes[id]},navigator:{serviceWorker:{register:async()=>reg,ready:Promise.resolve(reg),getRegistration:async()=>reg}},Notification:{permission,requestPermission:async()=>{}},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},sessionStorage:{getItem:()=>"cookie-session"},fetch:async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return {ok:!fail,status:fail?503:204};}};
 vm.runInNewContext(read("js/admin-alerts.js"),ctx);
 return {A,B,calls,nodes,init:account=>window.initializeMiezaAdminAlerts({id:account,role:"owner"})};
}
test("admin preference survives new login on same browser but never auto-enables a different account",async()=>{
 const store=new Map();const f=adminFixture(store);
 assert.equal(f.nodes.adminAlertToggle.disabled,true);f.init(f.A);assert.equal(f.calls.length,0);
 f.nodes.adminAlertToggle.click();await tick();assert.equal(f.nodes.adminAlertToggle.values["aria-pressed"],"true");
 assert.equal(store.get("miezaAdminAlerts:v2:"+f.A),"on");assert.equal(f.calls[0].body.accountId,f.A);
 const next=adminFixture(store);next.init(f.A);await tick();assert.equal(next.calls[0].body.accountId,f.A);assert.equal(next.nodes.adminAlertToggle.values["aria-pressed"],"true");
 const other=adminFixture(store);other.init(f.B);await tick();assert.equal(other.calls.length,0);assert.equal(other.nodes.adminAlertToggle.values["aria-pressed"],"false");
 next.nodes.adminAlertToggle.click();await tick();assert.equal(next.calls[1].body.accountId,f.A);assert.equal(store.get("miezaAdminAlerts:v2:"+f.A),"off");
 const off=adminFixture(store);off.init(f.A);await tick();assert.equal(off.calls.length,0);
});
test("failed notification restore does not pretend success; explicit opt-out remains available",async()=>{
 const A="a".repeat(24),store=new Map([["miezaAdminAlerts:v2:"+A,"on"]]);
 const f=adminFixture(store,{fail:true});f.init(A);await tick();
 assert.equal(f.nodes.adminAlertToggle.values["aria-pressed"],"false");
 assert.match(f.nodes.adminAlertStatus.textContent,/Unable to update/);assert.equal(f.nodes.adminAlertCancel.hidden,false);
 const blocked=adminFixture(store,{permission:"denied"});blocked.init(A);await tick();assert.equal(blocked.calls.length,0);assert.equal(blocked.nodes.adminAlertCancel.hidden,false);
});

// Exercise the real shared picker without any external maps, browser permissions,
// customer data or provider calls. The map double emits the same Leaflet events.
function pickerFixture({mode="denied",failSearch=false,slowSearch=false,emptySearch=false,tileMode="ready",coarsePoint=null}={}){
 const nodes=new Map(),calls=[],mapEvents={},tileEvents={};
 function element(){
  return {textContent:"",value:"",hidden:false,disabled:false,children:[],attrs:{},
   addEventListener(type,fn){this[type]=fn;},setAttribute(k,v){this.attrs[k]=v;},after(){},
   append(el){this.children.push(el);},replaceChildren(){this.children=[];},
   querySelector(sel){if(!nodes.has(sel))nodes.set(sel,element());return nodes.get(sel);}
  };
 }
 const panel=element();Object.defineProperty(panel,"innerHTML",{set(html){this.html=html;for(const [,cls,attrs] of html.matchAll(/class="([^"]+)"([^>]*?)>/g)){const n=this.querySelector("."+cls);n.hidden=/\bhidden\b/.test(attrs);n.disabled=/\bdisabled\b/.test(attrs);}}});
 // The generated markup places some attributes before class; check the exact ones.
 const button=element(),address=element(),status=element(),latitude=element(),longitude=element();
 let created=0,zoom=7,center,finishSearch;
 const map={setView(c,z){center=c;zoom=z;return this;},getZoom(){return zoom;},on(type,fn){mapEvents[type]=fn;},remove(){},removeLayer(){},invalidateSize(){}};
 const L={map(){return map;},tileLayer(){return {on(type,fn){tileEvents[type]=fn;return this;},addTo(){if(tileMode==="ready"){tileEvents.tileload?.();tileEvents.load?.();}else if(tileMode==="partial"){tileEvents.tileload?.();tileEvents.tileerror?.();tileEvents.load?.();}return this;}};},circleMarker(){return {addTo(){return this;},setLatLng(){}};}};
 const ctx={window:{L},document:{createElement(){return created++===0?panel:element();}},navigator:{geolocation:{getCurrentPosition(ok,fail){if(mode==="denied")fail({code:1});else if(mode==="unavailable")fail({code:2});else ok(mode==="coarse"&&coarsePoint?position(1200,...coarsePoint):position(mode==="coarse"?1200:mode==="usable"?135:12));}}},AbortController,setTimeout,clearTimeout,fetch:async(url,opts)=>{
  calls.push({url,body:JSON.parse(opts.body)});
  if(url.endsWith("location-label"))return {ok:true,json:async()=>({label:"Obuasi, Ghana"})};
  if(failSearch)return {ok:false,status:503};
  const response={ok:true,json:async()=>({results:emptySearch?[]:[{lat:6.2,lng:-1.67,label:"Obuasi, Ghana"},{lat:91,lng:0,label:"Bad"}]})};
  if(slowSearch)return new Promise(resolve=>{finishSearch=()=>resolve(response);});
  return response;
 }};
 vm.runInNewContext(read("js/location-picker.js"),ctx);
 const commits=[],picker=ctx.window.MiezaLocation.mount({button,address,status,latitude,longitude,onCommit:(lat,lng)=>commits.push([lat,lng])});
 return {button,address,status,latitude,longitude,commits,calls,picker,panel,q:s=>panel.querySelector(s),setMode:v=>mode=v,center:()=>Array.from(center||[]),finishSearch:()=>finishSearch?.(),setTileMode:v=>tileMode=v,tile:(name)=>tileEvents[name]?.(),tap(lat,lng,z=17){zoom=z;mapEvents.click?.({latlng:{lat,lng}});}};
}
test("manual map only after GPS failure; search narrows view, exact map pin confirms without exposing coordinates",async()=>{
 const f=pickerFixture(),q=f.q;assert.equal(q(".location-manual-toggle").hidden,true);assert.equal(q(".location-manual").hidden,true);
 assert.doesNotMatch(f.panel.html,/location-lat|location-lng|Latitude|Longitude/);
 await f.button.click();assert.equal(q(".location-manual-toggle").hidden,false);assert.equal(q(".location-manual").hidden,true);assert.equal(f.latitude.value,"");
 q(".location-manual-toggle").click();await tick();assert.equal(q(".location-manual").hidden,false);
 assert.equal(q(".location-confirm").disabled,true);
 q(".location-search-input").value="Obuasi";await q(".location-search-button").click();
 assert.equal(q(".location-search-results").children.length,1);
 q(".location-search-results").children[0].click();
 assert.deepEqual(f.center(),[6.2,-1.67]);assert.equal(f.latitude.value,"");assert.equal(f.picker.ready(),false);
 await q(".location-confirm").click();assert.equal(f.commits.length,0);
 f.tap(6.21,-1.66,10);assert.equal(q(".location-confirm").disabled,true);
 f.tap(6.21,-1.66);assert.equal(q(".location-confirm").disabled,false);assert.equal(f.latitude.value,"");
 await q(".location-confirm").click();
 assert.deepEqual(f.commits,[[6.21,-1.66]]);assert.equal(f.latitude.value,"6.21");assert.equal(f.longitude.value,"-1.66");assert.equal(f.picker.ready(),true);
 assert.equal(q(".location-manual-toggle").hidden,true);assert.equal(q(".location-manual").hidden,true);assert.doesNotMatch(f.address.value,/6\.21|-1\.66/);
 f.setMode("precise");await f.button.click();assert.equal(q(".location-manual-toggle").hidden,true);assert.equal(f.picker.ready(),true);
});
test("coarse GPS reveals manual option; search errors still allow map selection, cancellation clears pin",async()=>{
 const f=pickerFixture({mode:"coarse",failSearch:true}),q=f.q;
 await f.button.click();assert.equal(f.picker.ready(),false);q(".location-manual-toggle").click();await tick();assert.deepEqual(f.center(),[6.2,-1.67]);
 q(".location-search-input").value="Kumasi";await q(".location-search-button").click();assert.match(q(".location-search-status").textContent,/unavailable/i);
 f.tap(6.2,-1.67);q(".location-cancel").click();assert.equal(f.latitude.value,"");assert.equal(q(".location-manual-toggle").hidden,false);
 q(".location-manual-toggle").click();await tick();assert.equal(q(".location-confirm").disabled,true);
});
test("cancelled search cannot overwrite a new GPS capture or reopen the map",async()=>{
 const f=pickerFixture({slowSearch:true}),q=f.q;
 await f.button.click();q(".location-manual-toggle").click();await tick();q(".location-search-input").value="Obuasi";
 const pending=q(".location-search-button").click();await tick();q(".location-cancel").click();f.setMode("precise");await f.button.click();
 f.finishSearch();await pending;assert.equal(q(".location-search-results").children.length,0);assert.equal(q(".location-manual-toggle").hidden,true);assert.equal(f.picker.ready(),true);
});

test("usable GPS automatically commits the best location without exposing the manual fallback",async()=>{
 const f=pickerFixture({mode:"usable"});await f.button.click();
 assert.equal(f.picker.ready(),true);assert.deepEqual(f.commits,[[6.2,-1.67]]);
 assert.equal(f.q(".location-manual-toggle").hidden,true);assert.equal(f.q(".location-manual").hidden,true);
 assert.equal(f.status.textContent,"");
});


test("a coarse fix outside Ghana starts at the Ghana overview; usable Ghana hints choose sensible zoom",async()=>{
 const f=pickerFixture({mode:"coarse",coarsePoint:[0.1,-0.2]});await f.button.click();f.q(".location-manual-toggle").click();await tick();
 assert.deepEqual(f.center(),[7.95,-1.02]);f.q(".location-cancel").click();
 assert.equal(Location.mapStart(null,{lat:6.2,lng:-1.67,accuracy:1200}).zoom,13);
 assert.equal(Location.mapStart(null,{lat:6.2,lng:-1.67,accuracy:100000}).zoom,7);
});
test("partial map tiles cannot confirm a point; retry a complete tile batch, then confirm",async()=>{
 const f=pickerFixture({tileMode:"partial"}),q=f.q;await f.button.click();q(".location-manual-toggle").click();await tick();
 assert.match(q(".location-map-status").textContent,/could not load/);
 assert.equal(q(".location-open-map").hidden,false);
 f.tap(6.2,-1.67);assert.equal(q(".location-confirm").disabled,true);await q(".location-confirm").click();assert.equal(f.commits.length,0);
 f.setTileMode("ready");q(".location-open-map").click();await tick();f.tap(6.2,-1.67);
 assert.equal(q(".location-confirm").disabled,false);
 // New tiles after moving the map invalidate the confirm action until loaded.
 f.tile("loading");assert.equal(q(".location-confirm").disabled,true);await q(".location-confirm").click();assert.equal(f.commits.length,0);
 f.tile("tileload");assert.equal(q(".location-confirm").disabled,true);
 f.tile("load");assert.equal(q(".location-confirm").disabled,false);await q(".location-confirm").click();assert.deepEqual(f.commits,[[6.2,-1.67]]);
});
test("empty search offers shorter explicit searches but never guesses coordinates",async()=>{
 const f=pickerFixture({emptySearch:true}),q=f.q;await f.button.click();q(".location-manual-toggle").click();await tick();
 q(".location-search-input").value="New Baakoyeden Obuasi";await q(".location-search-button").click();
 const options=q(".location-search-alternatives").children;assert.equal(options.length,2);assert.match(options[0].textContent,/New Baakoyeden/);assert.match(options[1].textContent,/Obuasi/);
 assert.equal(f.latitude.value,"");assert.equal(q(".location-confirm").disabled,true);
 options[0].click();await tick();assert.equal(f.calls.at(-1).body.query,"New Baakoyeden");assert.equal(f.commits.length,0);q(".location-cancel").click();
});
test("search uses only rounded selected place centre to bias the next search",async()=>{
 const f=pickerFixture(),q=f.q;await f.button.click();q(".location-manual-toggle").click();await tick();
 q(".location-search-input").value="Obuasi";await q(".location-search-button").click();q(".location-search-results").children[0].click();
 q(".location-search-input").value="Stadium";q(".location-search-input").input();await q(".location-search-button").click();
 assert.equal(f.calls.at(-1).body.query,"Stadium");assert.deepEqual(JSON.parse(JSON.stringify(f.calls.at(-1).body.near)),{lat:6.2,lng:-1.67});
 assert.equal(f.latitude.value,"");assert.equal(f.commits.length,0);q(".location-cancel").click();
});
