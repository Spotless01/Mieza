import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const Location=require("../js/location-picker.js");
const read=name=>fs.readFileSync(new URL("../"+name,import.meta.url),"utf8");
const tick=()=>new Promise(r=>setImmediate(r));
const PREF="miezaShoppingLocation:v1";
const vendors=[
 {_id:"near",shopName:"Sample Obuasi Shop",shopLocation:"Obuasi, Ashanti, Ghana",country:"GH",latitude:6.203,longitude:-1.67},
 {_id:"far",shopName:"Sample Accra Shop",shopLocation:"Accra, Greater Accra, Ghana",country:"GH",latitude:5.56,longitude:-0.20},
 {_id:"missing",shopName:"Sample Shop Missing GPS",shopLocation:"Obuasi, Ashanti, Ghana",country:"GH",latitude:null,longitude:null},
 {_id:"invalid",shopName:"Invalid GPS shop",shopLocation:"Obuasi, Ghana",country:"GH",latitude:true,longitude:-1.67}
];
const sample=vendors.map((s,i)=>({...s,_id:"product"+i,shopId:s._id,name:["Apple juice","Bread","Carrot","Dates"][i],category:["Food","Groceries","Groceries","Food"][i],price:10,inStock:true}));
function fixture({store=new Map(),mode="improving",deferred=false,blocked=false}={}){
 class Node{
  constructor(){this.events={};this.value="";this.textContent="";this.innerHTML="";this.hidden=false;this.disabled=false;this.open=false;}
  addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
  fire(name,event={}){return Promise.all((this.events[name]||[]).map(fn=>fn(event)));}
  contains(){return true;}
  querySelector(){return {focus:()=>{this.focused=true;}};}
  focus(){this.focused=true;} blur(){} scrollIntoView(){}
 }
 const ids=["marketCountry","marketRegion","marketRadius","marketLocationStatus","marketLocationPanel","marketLocationSummary","marketLocationFeedback","marketLocationForm","marketLocate","marketLocationApply","marketLocationReset","shopsGrid","vendorDirectoryGrid","marketplaceCategories","marketplaceResultsTitle","marketplaceResultsCount","marketplaceActiveFilters","shopSearchInput","searchSuggestions","marketplaceSearchForm","marketplaceSort","clearMarketplaceFilters"];
 const n=Object.fromEntries(ids.map(id=>[id,new Node()]));
 n.marketCountry.value="GH";n.marketRadius.value="all";n.marketplaceSort.value="name";n.marketLocationPanel.open=true;
 let calls=0,watchCleared=0,late,geoMode=mode;const fetches=[],pending=[];
 const pos=accuracy=>({coords:{latitude:geoMode==="far"?5.56:6.2,longitude:geoMode==="far"?-0.20:-1.67,accuracy}});
 const geolocation={getCurrentPosition(ok,err){calls++;if(geoMode==="deferred"){late=ok;return;}if(geoMode==="denied"){err({code:1});return;}ok(pos(geoMode==="improving"?900:20));},
  watchPosition(ok){ok(pos(800));ok(pos(25));return 4;},clearWatch(id){assert.equal(id,4);watchCleared++;}};
 const doc={getElementById:id=>n[id]||null,activeElement:n.shopSearchInput};
 const localStorage={getItem:k=>{if(blocked)throw Error("blocked");return store.get(k)||null;},setItem:(k,v)=>{if(blocked)throw Error("blocked");store.set(k,v);},removeItem:k=>{if(blocked)throw Error("blocked");store.delete(k);}};
 const response=url=>({ok:true,json:async()=>url.endsWith("/products")?sample:vendors});
 const ctx={window:{MiezaLocation:Location,MiezaSEO:{},matchMedia:()=>({matches:false})},document:doc,navigator:{geolocation},localStorage,console,AbortController,setTimeout,clearTimeout,
  fetch:url=>{fetches.push(url);return deferred?new Promise(r=>pending.push(()=>r(response(url)))):Promise.resolve(response(url));}};
 // MiezaSEO optional call expects method when object exists.
 ctx.window.MiezaSEO={loadPublished(){},refreshLinks(){}};
 vm.runInNewContext(read("js/shops.js"),ctx);
 const submit=()=>n.marketLocationForm.fire("submit",{preventDefault(){}});
 return {n,store,submit,fetches,release:()=>pending.splice(0).forEach(r=>r()),late:()=>late?.(pos(1)),mode:m=>geoMode=m,calls:()=>calls,watchCleared:()=>watchCleared};
}
test("town is a draft until Apply filters; visible applied summary, products/vendors/categories/suggestions and reset agree",async()=>{
 const f=fixture();await tick();const {n}=f;
 assert.match(n.marketplaceResultsCount.textContent,/4 products/);
 n.marketRegion.value="Ashanti, Obuasi";await n.marketRegion.fire("input");
 assert.match(n.marketLocationStatus.textContent,/not applied/);assert.match(n.marketplaceResultsCount.textContent,/4 products/);
 await f.submit();assert.equal(n.marketLocationPanel.open,false);assert.equal(n.marketLocationPanel.focused,true);
 assert.match(n.marketLocationSummary.textContent,/Ashanti, Obuasi/);assert.match(n.marketLocationFeedback.textContent,/Filters applied.*2 matching products/);
 assert.match(n.marketplaceActiveFilters.innerHTML,/data-clear-location/);
 assert.doesNotMatch(n.shopsGrid.innerHTML,/Bread/);assert.doesNotMatch(n.vendorDirectoryGrid.innerHTML,/Accra Shop/);
 assert.match(n.marketplaceCategories.innerHTML,/Groceries[\s\S]*?<small>1<\/small>/);
 n.shopSearchInput.value="bread";await n.shopSearchInput.fire("input");assert.match(n.searchSuggestions.innerHTML,/No matching products/);
 n.marketRegion.value="Does not exist";await f.submit();
 assert.match(n.marketLocationFeedback.textContent,/0 matching products/);assert.match(n.vendorDirectoryGrid.innerHTML,/No vendors match/);
 await n.marketLocationReset.fire("click");assert.match(n.marketLocationFeedback.textContent,/cleared.*4 matching products/);assert.equal(n.marketLocationSummary.textContent,"Filter by location");assert.equal(f.store.has(PREF),false);
});
test("distance cannot silently apply without GPS; improving GPS stays a draft, then filters nearby and excludes absent/invalid coordinates",async()=>{
 const f=fixture();await tick();const {n}=f;
 n.marketRadius.value="5";await f.submit();assert.match(n.marketLocationStatus.textContent,/Use my location/);assert.equal(n.marketLocationPanel.open,true);
 assert.equal(n.marketplaceResultsCount.textContent,"4 products available");
 await n.marketLocate.fire("click");assert.equal(f.watchCleared(),1);assert.match(n.marketLocationStatus.textContent,/Location found.*Apply filters/);
 assert.equal(n.marketplaceResultsCount.textContent,"4 products available");
 await f.submit();assert.match(n.marketLocationSummary.textContent,/Within 5 km/);assert.match(n.marketLocationFeedback.textContent,/1 matching product/);
 assert.match(n.shopsGrid.innerHTML,/Apple juice/);assert.doesNotMatch(n.shopsGrid.innerHTML,/Bread|Carrot|Dates/);
 assert.equal(f.store.has(PREF),false);assert.equal(f.fetches.length,2);
});
test("any distance preserves GPS only for optional nearest sorting without restricting results",async()=>{
 const f=fixture({mode:"far"});await tick();const {n}=f;
 await n.marketLocate.fire("click");n.marketRadius.value="all";await f.submit();
 assert.equal(n.marketplaceResultsCount.textContent,"4 products available");
 n.marketplaceSort.value="recommended";await n.marketplaceSort.fire("change");
 assert.ok(n.shopsGrid.innerHTML.indexOf("Bread")<n.shopsGrid.innerHTML.indexOf("Apple juice"));
 assert.equal(f.store.has(PREF),false);
});
test("GPS failure leaves prior filters intact; no permission prompt until explicit Use my location",async()=>{
 const f=fixture({mode:"denied"});await tick();const {n}=f;
 n.marketRegion.value="Accra";await f.submit();assert.equal(n.marketplaceResultsCount.textContent,"1 product available");
 n.marketLocationPanel.open=true;n.marketRadius.value="10";await n.marketRadius.fire("change");
 assert.equal(f.calls(),0);
 await n.marketLocate.fire("click");assert.match(n.marketLocationStatus.textContent,/permission is blocked/);
 assert.equal(n.marketplaceResultsCount.textContent,"1 product available");assert.match(n.marketLocationSummary.textContent,/Accra/);
 await f.submit();assert.match(n.marketLocationStatus.textContent,/Use my location/);assert.equal(n.marketLocationPanel.open,true);
});
test("reset during GPS request invalidates late callbacks and never resurrects a filter",async()=>{
 const f=fixture({mode:"deferred"});await tick();const {n}=f;
 const request=n.marketLocate.fire("click");assert.equal(n.marketLocationApply.disabled,true);
 await n.marketLocationReset.fire("click");assert.equal(n.marketLocationApply.disabled,false);f.late();await request;
 assert.equal(n.marketRadius.value,"all");assert.equal(n.marketLocationSummary.textContent,"Filter by location");assert.equal(n.marketplaceResultsCount.textContent,"4 products available");
});
test("only bounded town preference persists, no GPS or checkout data; restored filters and blocked storage are safe",async()=>{
 const store=new Map([["miezaCart","[]"],["checkoutLocation","untouched"]]);const f=fixture({store});await tick();
 f.n.marketRegion.value="Obuasi";await f.n.marketLocate.fire("click");await f.submit();
 const saved=JSON.parse(store.get(PREF));assert.deepEqual(saved,{country:"GH",region:"Obuasi"});assert.equal(store.get("checkoutLocation"),"untouched");
 const next=fixture({store});await tick();assert.equal(next.n.marketRegion.value,"Obuasi");assert.equal(next.n.marketRadius.value,"all");assert.match(next.n.marketLocationFeedback.textContent,/Saved shopping location.*3 matching products/);assert.equal(next.calls(),0);
 const blocked=fixture({blocked:true});await tick();blocked.n.marketRegion.value="<img src=x onerror=alert(1)>";await blocked.submit();assert.doesNotMatch(blocked.n.marketplaceActiveFilters.innerHTML,/<img src=x/);
 assert.match(blocked.n.marketplaceActiveFilters.innerHTML,/&lt;img/);assert.match(blocked.n.marketLocationFeedback.textContent,/0 matching products/);
});
test("applying while loading never claims a false empty result; actual results follow selected filters",async()=>{
 const f=fixture({deferred:true});f.n.marketRegion.value="Accra";await f.submit();
 assert.match(f.n.marketLocationFeedback.textContent,/Loading matching products/);assert.doesNotMatch(f.n.marketLocationFeedback.textContent,/0 matching/);
 f.release();await tick();assert.match(f.n.marketLocationFeedback.textContent,/1 matching product/);
});
test("home uses shared GPS script before controller, persistent feedback, cache version and submit button",()=>{
 const h=read("index.html");
 assert.ok(h.indexOf('js/location-picker.js?v=')<h.indexOf('js/shops.js?v='));
 assert.match(h,/id="marketLocationApply"[^>]*>Apply filters/);
 assert.match(h,/<\/details>\s*<p id="marketLocationFeedback"/);
 assert.match(h,/js\/shops.js\?v=20270102-location-label/);
});
function functionSource(src,name){
 const start=src.indexOf("function "+name+"(");
 assert.notEqual(start,-1);
 const end=src.indexOf("\nfunction ",start+1);
 return src.slice(start,end<0?src.length:end);
}
test("existing rider flat registration fields render with private map link; legacy nested and missing/invalid coordinates handled safely",()=>{
 const src=read("js/admin-dashboard.js"),ctx={canManageProviders:false};
 for(const name of ["riderRegisteredLocation","buildRiderDetails","riderDetail","riderStat","getRiderInitials","formatRiderDate","escapeHtml","safeAdminImage"])vm.runInNewContext(functionSource(src,name),ctx);
 const build=rider=>ctx.buildRiderDetails({_id:"sample",fullName:"Sample Rider",isApproved:true,isActive:true,...rider});
 const current=build({currentLocation:"Obuasi, Ghana",currentLatitude:6.2,currentLongitude:-1.67});
 assert.match(current,/Registered Location/);assert.match(current,/Saved during registration \(not live\)/);assert.match(current,/Obuasi, Ghana/);assert.match(current,/https:\/\/www.google.com\/maps\?q=6\.2,-1\.67/);assert.doesNotMatch(current,/GPS coordinates not available|No saved GPS coordinates/);
 const nested=build({currentLocation:{address:"Legacy address",latitude:"6.3",longitude:"-1.4"}});assert.match(nested,/Legacy address/);assert.match(nested,/q=6\.3,-1\.4/);
 for(const [lat,lng] of [[null,null],[undefined,2],[true,2],["",2],[91,2],[0,0],["0x6",2],[Infinity,2]]){
  const h=build({currentLocation:"<img src=x onerror=alert(1)>",currentLatitude:lat,currentLongitude:lng});
  assert.match(h,/No saved GPS coordinates/);assert.doesNotMatch(h,/maps\?q=|<img src=x/);assert.match(h,/&lt;img/);
 }
 assert.equal(read("backend/admin-ui/js/admin-dashboard.js"),src);
 const api=read("backend/routes/admin.js");assert.match(api,/currentLocation:\s*rider.currentLocation/);assert.match(api,/currentLatitude:\s*rider.currentLatitude/);assert.match(api,/currentLongitude:\s*rider.currentLongitude/);
});
