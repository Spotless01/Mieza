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
function sanitizeSearch(data){
 if(!Array.isArray(data))throw Error("Invalid provider response");
 const result=[];
 for(const row of data.slice(0,5)){
  const point=coordinates(row?.lat,row?.lon),label=clean(row?.display_name);
  if(!point||!label)continue;
  if(result.some(x=>x.lat===point.lat&&x.lng===point.lng&&x.label===label))continue;
  result.push({...point,label});
 }
 return result;
}
function createLocationLookup({fetcher=(...args)=>fetch(...args),env=process.env,now=Date.now}={}){
 let busy=false,nextAllowed=0;
 const cache=new Map();
 async function lookup(req,res,kind){
  // Search is intentionally not autocomplete. Do not log or persist user queries.
  if(env.MIEZA_LOCATION_LOOKUP_ENABLED==="false")return res.status(503).json({message:"Place lookup is unavailable. Use the map instead."});
  const base=upstreamBase(env);
  if(!base)return res.status(503).json({message:"Place lookup is unavailable. Use the map instead."});
  const body=req.body;
  if(!body||typeof body!=="object"||Array.isArray(body))return res.status(400).json({message:"Invalid location lookup."});
  let parameters,key;
  if(kind==="search"){
   const q=searchText(body.query);
   if(!q||Object.keys(body).some(k=>k!=="query"))return res.status(400).json({message:"Enter a town, area or landmark."});
   parameters={q,format:"jsonv2",countrycodes:"gh",limit:"5",addressdetails:"0"};
   key="s:"+q.toLocaleLowerCase("en");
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
  if(busy||time<nextAllowed){res.set("Retry-After","2");return res.status(429).json({message:"Place lookup is busy. Try again in a moment or use the map."});}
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
   const value=await Promise.race([request,deadline]);
   // Short-lived bounded memory only. No query or GPS history is stored in DB.
   for(const [k,v] of cache)if(v.expires<=now())cache.delete(k);
   if(cache.size>=150)cache.delete(cache.keys().next().value);
   cache.set(key,{value,expires:now()+15*60*1000});
   return res.json(value);
  }catch{return res.status(503).json({message:"Place lookup is unavailable. Retry or use the map."});}
  finally{clearTimeout(timeout);busy=false;}
 }
 return {search:(req,res)=>lookup(req,res,"search"),reverse:(req,res)=>lookup(req,res,"reverse")};
}
module.exports={createLocationLookup,searchText,sanitizeSearch,upstreamBase};
