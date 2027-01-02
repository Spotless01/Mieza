"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {createLocationLookup,searchText,upstreamBase}=require("../services/locationLookup");
async function run(fn,body){
 const out={status:200,headers:{}};
 await fn({body},{status(s){out.status=s;return this;},set(k,v){out.headers[k]=v;return this;},json(data){out.data=data;return this;}});
 return out;
}
const json=value=>new Response(JSON.stringify(value),{headers:{"Content-Type":"application/json"}});
test("location lookup accepts explicit Ghana place searches only; fixed provider and safe results",async()=>{
 const calls=[];
 const service=createLocationLookup({env:{},fetcher:async(url,options)=>{calls.push({url,options});return json([{lat:"6.202",lon:"-1.67",display_name:"Obuasi, Ghana",private:"ignore"},{lat:"91",lon:"1",display_name:"invalid"},{lat:"6.2",lon:"-1.66",display_name:"<script>\nSample"}]);}});
 for(const q of ["", "a", "12.34, -1.23","https://example.com","<script>","x".repeat(101),null,{}])assert.equal(searchText(q),null);
 assert.equal((await run(service.search,{query:"Obuasi",url:"https://other.example/"})).status,400);
 assert.equal((await run(service.search,{query:"<script>"})).status,400);
 assert.equal(calls.length,0);
 const result=await run(service.search,{query:" Obuasi "});
 assert.equal(result.status,200);assert.deepEqual(result.data.results,[{lat:6.202,lng:-1.67,label:"Obuasi, Ghana"},{lat:6.2,lng:-1.66,label:"script Sample"}]);
 assert.equal(calls[0].url.origin,"https://nominatim.openstreetmap.org");assert.equal(calls[0].url.pathname,"/search");
 assert.equal(calls[0].url.searchParams.get("countrycodes"),"gh");assert.equal(calls[0].url.searchParams.get("limit"),"5");
 assert.equal(calls[0].options.redirect,"error");assert.match(calls[0].options.headers["User-Agent"],/MiezaMarketplace/);
 assert.equal(upstreamBase({MIEZA_NOMINATIM_BASE_URL:"http://localhost/"}),null);
});
test("bounded cache and shared upstream budget; reverse lookup sends approximate area only",async()=>{
 let time=1000;const calls=[];
 const service=createLocationLookup({env:{},now:()=>time,fetcher:async url=>{calls.push(url);return json(url.pathname==="/search"?[]:{display_name:"Obuasi, Ghana",private:"ignore"});}});
 await run(service.search,{query:"Obuasi"});await run(service.search,{query:"obuasi"});assert.equal(calls.length,1);
 const throttled=await run(service.reverse,{latitude:6.202456,longitude:-1.673456});assert.equal(throttled.status,429);assert.equal(throttled.headers["Retry-After"],"2");
 time+=1101;
 const reply=await run(service.reverse,{latitude:6.202456,longitude:-1.673456});
 assert.deepEqual(reply.data,{label:"Obuasi, Ghana"});assert.equal(calls[1].searchParams.get("lat"),"6.202");assert.equal(calls[1].searchParams.get("lon"),"-1.673");
 assert.equal((await run(service.reverse,{latitude:0,longitude:0})).status,400);
 time+=16*60*1000;await run(service.search,{query:"Obuasi"});assert.equal(calls.length,3);
});
test("location lookup rejects oversized or failed providers and honors owner kill switch",async()=>{
 for(const fetcher of [async()=>new Response("x".repeat(131073)),async()=>new Response("",{status:500}),async()=>json({unexpected:[]}),async()=>{throw Error("private detail");}]){
  const service=createLocationLookup({env:{},fetcher});const response=await run(service.search,{query:"Accra"});assert.equal(response.status,503);assert.doesNotMatch(JSON.stringify(response.data),/private detail/);
 }
 const disabled=createLocationLookup({env:{MIEZA_LOCATION_LOOKUP_ENABLED:"false"},fetcher:()=>{throw Error("must not fetch");}});
 assert.equal((await run(disabled.search,{query:"Accra"})).status,503);
});
test("configuration lookup routes are POST and share rate middleware; rider registration rejects missing or invalid point before DB/payment",async()=>{
 const config=require("../routes/config"),rider=require("../routes/riderAuth");
 const route=(router,path)=>router.stack.find(l=>l.route?.path===path).route;
 const search=route(config,"/location-search"),reverse=route(config,"/location-label");
 assert.ok(search.methods.post&&reverse.methods.post);assert.equal(search.stack[0].handle,reverse.stack[0].handle);
 const base={fullName:"Test Rider",phone:"0550000000",email:"example@example.test",password:"test-password",vehicleType:"bicycle",nationalIdNumber:"test-id",currentLocation:"Obuasi"};
 const handler=route(rider,"/register").stack.at(-1).handle;
 for(const extra of [{},{currentLatitude:"",currentLongitude:"-1.6"},{currentLatitude:0,currentLongitude:0},{currentLatitude:91,currentLongitude:1},{currentLatitude:6.2,currentLongitude:-1.67,currentLocation:"<script>"}]){
  const result=await run(handler,{...base,...extra});assert.equal(result.status,400);assert.match(result.data.message,/Confirm your current location/);
 }
});
test("local public shops supplement missing neighbourhood geocoding without revealing private records",async()=>{
 const {localResults,searchPublicShops}=require("../services/locationLookup");
 const publicRow={shopName:"Sample landmark shop",shopLocation:"New Baakoyeden, Obuasi, Ghana",latitude:6.21,longitude:-1.66,country:"GH",isApproved:true,isActive:true,ownerName:"PRIVATE",phone:"PRIVATE"};
 const rows=[publicRow,{...publicRow,shopName:"Hidden vendor",isApproved:false},{...publicRow,shopName:"Inactive",isActive:false},{...publicRow,shopName:"Bad point",latitude:0},{...publicRow,shopName:"Other town",shopLocation:"Accra"}];
 let filter,projection;
 const model={find(f){filter=f;return {select(p){projection=p;return this;},limit(v){assert.equal(v,30);return this;},maxTimeMS(v){assert.equal(v,1200);return this;},async lean(){return rows;}};}};
 const spots=await searchPublicShops(model,"New Baakoyeden Obuasi");
 assert.equal(filter.isApproved,true);assert.equal(filter.isActive,true);assert.equal(filter.$and.length,3);assert.doesNotMatch(projection,/ownerName|phone|email|password/);
 assert.deepEqual(spots,[{lat:6.21,lng:-1.66,label:"Nearby shop: Sample landmark shop — New Baakoyeden, Obuasi, Ghana",kind:"shop"}]);assert.doesNotMatch(JSON.stringify(spots),/PRIVATE/);
 const calls=[];
 const svc=createLocationLookup({env:{},localSearch:async q=>localResults(rows,q),fetcher:async url=>{calls.push(url);return json([]);}});
 assert.deepEqual((await run(svc.search,{query:"New Baakoyeden Obuasi"})).data,{results:spots});
 const failed=createLocationLookup({env:{},localSearch:async q=>localResults(rows,q),fetcher:async()=>{throw Error("private");}});
 assert.deepEqual((await run(failed.search,{query:"New Baakoyeden Obuasi"})).data,{results:spots,limited:true});
});
test("public place-centre bias is bounded and rounded; no false overseas results",async()=>{
 const calls=[];
 const svc=createLocationLookup({env:{},fetcher:async url=>{calls.push(url);return json([{lat:40,lon:2,display_name:"Not Ghana"},{lat:6.2,lon:-1.67,display_name:"Sample Stadium, Ghana"}]);}});
 assert.equal((await run(svc.search,{query:"Stadium",near:{lat:40,lng:2}})).status,400);
 assert.equal((await run(svc.search,{query:"Stadium",near:{lat:6.20234,lng:-1.67456,private:"no"}})).status,400);
 const out=await run(svc.search,{query:"Stadium",near:{lat:6.20234,lng:-1.67456}});
 assert.equal(calls.length,1);assert.equal(calls[0].searchParams.get("viewbox"),"-1.87,6.40,-1.47,6.00");assert.deepEqual(out.data.results,[{lat:6.2,lng:-1.67,label:"Sample Stadium, Ghana"}]);
});
test("documented Obuasi public landmarks work without provider results and never guess unknown locations",async()=>{
 const {findPublicPlaces}=require("../services/localPlaceDirectory");
 const kyek=findPublicPlaces("Kyekyewere Obuasi"),stadium=findPublicPlaces("Stadium");
 assert.equal(kyek.length,1);assert.match(kyek[0].label,/Adansi North/);
 assert.equal(stadium.length,1);assert.match(stadium[0].label,/Len Clay/);
 assert.deepEqual(findPublicPlaces("New Baakoyeden"),[]);
 assert.deepEqual(findPublicPlaces("Kyekyewere Accra"),[]);
 assert.equal(kyek[0].kind,"landmark");
 let time=1234;
 const svc=createLocationLookup({env:{},now:()=>time,directorySearch:findPublicPlaces,fetcher:async()=>{throw Error("Offline");}});
 assert.deepEqual((await run(svc.search,{query:"Kyekyewere Obuasi"})).data,{results:kyek,limited:true});
 // The upstream budget is still shared; an already verified local result needs no provider call.
 assert.deepEqual((await run(svc.search,{query:"Stadium"})).data,{results:stadium,limited:true});
 time+=1200;
 assert.equal((await run(svc.search,{query:"New Baakoyeden"})).status,503);
});
