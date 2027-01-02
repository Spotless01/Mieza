"use strict";
// Browser-initiated requests only. One bounded cache and one upstream request
// budget shared by the three Mieza location-picking flows in this instance.
const {coordinates}=require("../utils/coordinates");
const clean=value=>typeof value==="string"?value.replace(/[<>\x00-\x1f\x7f]/g," ").replace(/\s+/g," ").trim().slice(0,220):"";
function searchText(value){
 if(typeof value!=="string"||value.length>120||/[<>\x00-\x1f\x7f]/.test(value))return null;
 const q=value.trim().replace(/\s+/g," ");
 return q.length>=2&&q.length<=100&&/\p{L}/u.test(q)&&/^[\p{L}\p{M}\p{N} .,'’()&/-]+$/u.test(q)?q:null;
}
function upstreamBase(env){
 // The deployment owner may switch to a trusted Nominatim-compatible
 // host without publishing frontend changes. The client cannot choose a host.
 const value=env.MIEZA_NOMINATIM_BASE_URL||"https://nominatim.openstreetmap.org/";
 try{
   const u=new URL(value);
   if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash||!u.pathname.endsWith("/"))return null;
   return u;
 }catch{return null;}
}
async function readBounded(response){
 if(!response.ok)throw Error("Provider unavailable");
 if(Number(response.headers.get("content-length")||0)>131072)throw Error("Provider response too large");
 const reader=response.body?.getReader();
 if(!reader)throw Error("Missing provider response");
 let size=0,parts=[];
 try{
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>131072)throw Error("Provider response too large");parts.push(Buffer.from(value));}
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
 }finally{try{await reader.cancel();}catch{}}
}
const inGhana=point=>point&&point.lat>=4.5&&point.lat<=11.3&&point.lng>=-3.35&&point.lng<=1.25;
function coarseBias(value){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(k=>!["lat","lng"].includes(k)))return null;
 const p=coordinates(value.lat,value.lng);
 return inGhana(p)?{lat:Number(p.lat.toFixed(2)),lng:Number(p.lng.toFixed(2))}:null;
}
function searchTerms(query){
 return [...new Set(query.toLocaleLowerCase("en").split(/[^\p{L}\p{M}\p{N}]+/u).filter(t=>t.length>=2&&t!=="ghana"))].slice(0,8);
}
function localResults(rows,query){
 const terms=searchTerms(query);
 if(!terms.length||!Array.isArray(rows))return [];
 const out=[];
 for(const row of rows.slice(0,30)){
  const point=coordinates(row?.latitude,row?.longitude),name=clean(row?.shopName),area=clean(row?.shopLocation);
  if(!inGhana(point)||!name||!area||row.isApproved!==true||row.isActive!==true||(row.country&&row.country!=="GH"))continue;
  const hay=(name+" "+area).toLocaleLowerCase("en");
  if(!terms.every(t=>hay.includes(t)))continue;
  const label=clean("Nearby shop: "+name+" — "+area);
  if(!out.some(p=>p.label===label))out.push({...point,label,kind:"shop"});
 }
 return out.slice(0,5);
}
async function searchPublicShops(Shop,query){
 const terms=searchTerms(query);
 if(!terms.length||(Shop.db&&Shop.db.readyState!==1))return [];
 // All tokens must match an already-public storefront name or address.
 // No customer/rider records or private vendor fields are queried.
 const filters=terms.map(t=>{
   const safe=t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
   return {$or:[{shopName:{$regex:safe,$options:"i"}},{shopLocation:{$regex:safe,$options:"i"}}]};
 });
 const rows=await Shop.find({isApproved:true,isActive:true,$and:filters}).select("shopName shopLocation latitude longitude country isApproved isActive").limit(30).maxTimeMS(1200).lean();
 return localResults(rows,query);
}
function sanitizeSearch(data){
 if(!Array.isArray(data))throw Error("Invalid provider response");
 const result=[];
 for(const row of data.slice(0,5)){
  const point=coordinates(row?.lat,row?.lon),label=clean(row?.display_name);
  if(!inGhana(point)||!label)continue;
  if(result.some(x=>x.lat===point.lat&&x.lng===point.lng&&x.label===label))continue;
  result.push({...point,label});
 }
 return result;
}
function createLocationLookup({fetcher=(...args)=>fetch(...args),env=process.env,now=Date.now,localSearch=async()=>[],directorySearch=()=>[]}={}){
 let busy=false,nextAllowed=0;
 const cache=new Map();
 async function lookup(req,res,kind){
  // Search is intentionally not autocomplete. Do not log or persist user queries.
  if(env.MIEZA_LOCATION_LOOKUP_ENABLED==="false")return res.status(503).json({message:"Place lookup is unavailable. Use the map instead."});
  const base=upstreamBase(env);
  if(!base)return res.status(503).json({message:"Place lookup is unavailable. Use the map instead."});
  const body=req.body;
  if(!body||typeof body!=="object"||Array.isArray(body))return res.status(400).json({message:"Invalid location lookup."});
  let parameters,key,query,near;
  if(kind==="search"){
   const q=searchText(body.query);near=body.near===undefined?null:coarseBias(body.near);
   if(!q||(body.near!==undefined&&!near)||Object.keys(body).some(k=>!["query","near"].includes(k)))return res.status(400).json({message:"Enter a town, area or landmark."});
   query=q;
   parameters={q,format:"jsonv2",countrycodes:"gh",limit:"5",addressdetails:"0"};
   // Bias only around an explicitly chosen public search result, never exact GPS.
   if(near)parameters.viewbox=[near.lng-.2,near.lat+.2,near.lng+.2,near.lat-.2].map(v=>v.toFixed(2)).join(",");
   key="s:"+q.toLocaleLowerCase("en")+(near?":"+near.lat+","+near.lng:"");
  }else{
   const point=coordinates(body.latitude,body.longitude);
   if(!point||Object.keys(body).some(k=>!["latitude","longitude"].includes(k)))return res.status(400).json({message:"Invalid location lookup."});
   // Only a roughly 100m area is sent to the address-label service. The exact
   // point remains in the form and is used separately for actual registration/quotes.
   const lat=point.lat.toFixed(3),lon=point.lng.toFixed(3);
   parameters={lat,lon,format:"jsonv2",zoom:"15",addressdetails:"0"};
   key="r:"+lat+","+lon;
  }
  key=base.href+key;
  const time=now(),saved=cache.get(key);
  if(saved&&saved.expires>time)return res.json(saved.value);
  const directory=kind==="search"?directorySearch(query,near):[];
  if(busy||time<nextAllowed){if(directory.length)return res.json({results:directory,limited:true});res.set("Retry-After","2");return res.status(429).json({message:"Place lookup is busy. Try again in a moment or use the map."});}
  busy=true;nextAllowed=time+1100;
  const controller=new AbortController();let timeout;
  try{
   const url=new URL(kind,base);
   url.search=new URLSearchParams(parameters).toString();
   const deadline=new Promise((_,reject)=>{timeout=setTimeout(()=>{controller.abort();reject(Error("Lookup timeout"));},8000);});
   const request=(async()=>{
    const upstream=await fetcher(url,{method:"GET",signal:controller.signal,redirect:"error",headers:{Accept:"application/json","User-Agent":"MiezaMarketplace/1.0 (https://miezadelivery.com; miezadelivery@gmail.com)","Accept-Language":"en"}});
    const data=await readBounded(upstream);
    return kind==="search"?{results:sanitizeSearch(data)}:{label:clean(data?.display_name)};
   })();
   // The local directory is a supplemental source of actual public shop
   // landmarks even when the upstream geocoder misses a small area.
   let localTimer;
   const local=kind==="search"?Promise.race([Promise.resolve().then(()=>localSearch(query)).catch(()=>[]),new Promise(resolve=>{localTimer=setTimeout(()=>resolve([]),1800);})]).finally(()=>clearTimeout(localTimer)):Promise.resolve([]);
   const [provider,shops]=await Promise.all([Promise.race([request,deadline]).catch(()=>({failed:true})),local]);
   const nearby=Array.isArray(shops)?shops.slice(0,5):[];
   if(provider.failed&&!nearby.length&&!directory.length)throw Error("Provider unavailable");
   const combined=kind==="search"?[...directory,...nearby,...(provider.results||[])]:[];
   const value=kind==="search"?{results:combined.filter((p,i)=>!combined.slice(0,i).some(other=>Math.abs(other.lat-p.lat)<.0001&&Math.abs(other.lng-p.lng)<.0001)).slice(0,8),...(provider.failed?{limited:true}:{})}:provider;
   if(provider.failed)return res.json(value);
   // Short-lived bounded memory only. No query or GPS history is stored in DB.
   for(const [k,v] of cache)if(v.expires<=now())cache.delete(k);
   if(cache.size>=150)cache.delete(cache.keys().next().value);
   cache.set(key,{value,expires:now()+((kind==="search"&&(nearby.length||!combined.length))?2:15)*60*1000});
   return res.json(value);
  }catch{return res.status(503).json({message:"Place lookup is unavailable. Retry or use the map."});}
  finally{clearTimeout(timeout);busy=false;}
 }
 return {search:(req,res)=>lookup(req,res,"search"),reverse:(req,res)=>lookup(req,res,"reverse")};
}
module.exports={createLocationLookup,searchText,sanitizeSearch,upstreamBase,searchPublicShops,localResults,coarseBias};
