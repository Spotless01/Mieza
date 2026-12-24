import fs from "node:fs/promises";
import SEO from "../js/seo.js";
const {ORIGIN}=SEO;
const key=(await fs.readFile(new URL("./indexnow-key.txt",import.meta.url),"utf8")).trim();
const statusPath="/catalog/status.json";
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function readLive(){
  const r=await fetch(ORIGIN+statusPath+"?v="+Date.now(),{cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(r.status===404)return {pages:{}};
  if(!r.ok)throw Error("Live catalogue status unavailable");
  const x=await r.json();if(x.version!==1||!x.pages||typeof x.pages!=="object")throw Error("Unexpected live catalogue status");return x;
}
export function changed(oldPages,newPages){
  // URL list is strictly same-origin; include removed pages.
  const safe=p=>p==="/"||/^\/(?:catalog\/(?:[a-z0-9-]+\.html)?|[a-z0-9-]+\.html)$/.test(p);
  return [...new Set([...Object.keys(oldPages),...Object.keys(newPages)])].filter(p=>safe(p)&&oldPages[p]!==newPages[p]).map(p=>ORIGIN+p);
}
if(process.argv[2]==="prepare"){
  const next=JSON.parse(await fs.readFile("_site/catalog/status.json","utf8"));
  let urls;
  try{urls=changed((await readLive()).pages,next.pages);}catch(e){console.warn("Skipping IndexNow on this deployment:",e.message);urls=[];}
  await fs.writeFile("indexnow-plan.json",JSON.stringify({generatedAt:next.generatedAt,urls}));
}else if(process.argv[2]==="submit"){
  const plan=JSON.parse(await fs.readFile("indexnow-plan.json","utf8"));
  if(!plan.urls.length){console.log("No public URLs to notify.");process.exit(0);}
  let verified=false;
  for(let i=0;i<6;i++){try{if((await readLive()).generatedAt===plan.generatedAt){verified=true;break;}}catch{}await wait(10000);}
  if(!verified)throw Error("New Pages deployment not yet visible; no IndexNow notification sent");
  const r=await fetch(ORIGIN+"/"+key+".txt",{signal:AbortSignal.timeout(15000)});
  if(!r.ok||(await r.text()).trim()!==key)throw Error("IndexNow key not verified on public domain");
  for(let i=0;i<plan.urls.length;i+=10000){
    const res=await fetch("https://api.indexnow.org/indexnow",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({host:new URL(ORIGIN).host,key,keyLocation:ORIGIN+"/"+key+".txt",urlList:plan.urls.slice(i,i+10000)}),signal:AbortSignal.timeout(30000)});
    if(![200,202].includes(res.status))throw Error("IndexNow returned HTTP "+res.status);
  }
  console.log("IndexNow accepted notification for "+plan.urls.length+" changed URLs. Indexing is not guaranteed.");
}
