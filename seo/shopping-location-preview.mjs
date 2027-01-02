// Safe loopback preview of the actual homepage and admin rider renderer.
// No production APIs, payments, SMS, push, real rider records or credentials.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=rel=>fs.readFile(path.join(root,rel),"utf8");
const check=process.argv.includes("--check");
const script=s=>"<script>"+s.replace(/<\/script/gi,"<\\/script")+"</script>";
const [home,shops,gps,admin,adminJS]=await Promise.all(["index.html","js/shops.js","js/location-picker.js","admin-dashboard.html","js/admin-dashboard.js"].map(read));
const styleLinks=async html=>(await Promise.all([...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"?]+)[^"]*"/g)].map(([,file])=>read(file.replace(/^\//,""))))).join("\n");
const shopCss=await styleLinks(home);
const adminCss=await styleLinks(admin);
const vendors=[
 {_id:"sample1",shopName:"Sample Obuasi Shop",shopLocation:"Obuasi, Ashanti, Ghana",country:"GH",latitude:6.203,longitude:-1.67},
 {_id:"sample2",shopName:"Sample Accra Shop",shopLocation:"Accra, Greater Accra, Ghana",country:"GH",latitude:5.56,longitude:-0.20},
 {_id:"sample3",shopName:"Sample Vendor Without GPS",shopLocation:"Obuasi, Ashanti, Ghana",country:"GH",latitude:null,longitude:null}
];
const products=vendors.map((s,i)=>({...s,_id:"sample-product"+i,shopId:s._id,name:["Apple juice","Bread","Carrot"][i],category:i?"Groceries":"Food & Beverages",price:[12,15,18][i],inStock:true,image:"/sample.png",openingHours:{days:[0,1,2,3,4,5,6],open:"00:00",close:"23:59"}}));
const controls='<section style="margin:12px 0;padding:12px;background:#fff;border:1px dashed #086b4a;border-radius:8px"><strong>Local preview — sample data only</strong><p>Test location filters before deploying. <a href="/rider">View sample rider profile</a></p><label>GPS simulation <select id="previewGPS"><option value="improving">GPS improves from 900 m to 25 m</option><option value="precise">Precise GPS</option><option value="denied">Permission denied</option><option value="unavailable">Unavailable GPS</option><option value="real">Real device GPS</option></select></label></section>';
const initial=String.raw`
if(new URL(location.href).searchParams.has("fresh"))localStorage.removeItem("miezaShoppingLocation:v1");
const native=navigator.geolocation,mode=document.getElementById("previewGPS");
const sample=accuracy=>({coords:{latitude:6.2,longitude:-1.67,accuracy}});
Object.defineProperty(navigator,"geolocation",{configurable:true,value:{
 getCurrentPosition(ok,err,options){if(mode.value==="real"){if(native)native.getCurrentPosition(ok,err,options);else err({code:2});return;}if(mode.value==="denied"||mode.value==="unavailable"){err({code:mode.value==="denied"?1:2});return;}ok(sample(mode.value==="improving"?900:20));},
 get watchPosition(){return mode.value==="real"?native?.watchPosition?.bind(native):mode.value==="improving"?(ok=>{ok(sample(400));ok(sample(25));return 1;}):undefined;},
 get clearWatch(){return mode.value==="real"?native?.clearWatch?.bind(native):mode.value==="improving"?(()=>{}):undefined;}
}});
window.fetch=async url=>{if(String(url).endsWith("/marketplace/products"))return{ok:true,json:async()=>PRODUCTS};if(String(url).endsWith("/shops"))return{ok:true,json:async()=>VENDORS};throw Error("Network blocked in local preview");};
`.replace("PRODUCTS",JSON.stringify(products)).replace("VENDORS",JSON.stringify(vendors));
const shopPage=home.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"")
 .replace("</head>",()=>"<style>"+shopCss+"</style></head>")
 .replace('<details class="shopping-location"',()=>controls+'<details class="shopping-location"')
 .replace("</body>",()=>script(initial)+script(gps)+script(shops)+"</body>");
function functionSource(src,name){
 const start=src.indexOf("function "+name+"("),end=src.indexOf("\nfunction ",start+1);
 if(start<0)throw Error("Missing rider renderer "+name);
 return src.slice(start,end<0?src.length:end);
}
const riderRenderer=["riderRegisteredLocation","buildRiderDetails","riderDetail","riderStat","getRiderInitials","formatRiderDate","escapeHtml","safeAdminImage"].map(n=>functionSource(adminJS,n)).join("\n");
const riderPage=`<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sample rider profile</title><style>${adminCss}
body{background:#f2f7f4}main{max-width:720px;margin:auto;padding:14px;box-sizing:border-box}.preview-heading{background:white;padding:14px;border-radius:12px;margin-bottom:10px}.preview-heading a{color:#086b4a}#riderDetails{min-width:0;overflow-wrap:anywhere}
</style><body class="admin-body"><main><div class="preview-heading"><h2>Sample delivery rider</h2><p>Local preview only. This is not a real rider profile. The map link is not opened by the preview.</p><a href="/shop">Back to shopping preview</a><p><label>Registration record <select id="riderMode"><option value="stored">Saved address and GPS</option><option value="legacy">Legacy nested location</option><option value="missing">No saved GPS</option></select></label></p></div><div id="riderDetails" class="delivery-rider-details"></div></main>${script("const canManageProviders=false;"+riderRenderer+String.raw`
const rider={_id:"sample",fullName:"Sample Rider",isApproved:true,isActive:true,isAvailable:true,vehicleType:"motorbike",createdAt:"2026-12-01"};
const mode=document.getElementById("riderMode");
function display(){
 const loc=mode.value==="stored"?{currentLocation:"Obuasi, Ashanti, Ghana (sample)",currentLatitude:6.2,currentLongitude:-1.67}:mode.value==="legacy"?{currentLocation:{address:"Legacy sample location",latitude:6.3,longitude:-1.4}}:{currentLocation:"Address only (sample)",currentLatitude:null,currentLongitude:null};
 document.getElementById("riderDetails").innerHTML=buildRiderDetails({...rider,...loc});
}
mode.onchange=display;display();
document.addEventListener("click",event=>{if(event.target.closest("a.delivery-rider-map-btn"))event.preventDefault();});
`)}</body></html>`;
const runner=String.raw`<!doctype html><html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const wait=ms=>new Promise(r=>setTimeout(r,ms)),out=document.getElementById("result");
function assert(x,m){if(!x)throw Error(m);}
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await wait(20);}throw Error("Timed out");}
async function frame(url,width){const f=document.createElement("iframe");f.style.cssText="display:block;width:"+width+"px;height:900px;border:0";const p=new Promise(r=>f.onload=r);f.src=url;document.body.append(f);await p;return f;}
async function verify(width){
 const f=await frame("/shop?fresh=1",width),d=f.contentDocument,w=f.contentWindow,q=s=>d.querySelector(s);
 await until(()=>q("#marketplaceResultsCount").textContent==="3 products available");
 q("#marketLocationPanel").open=true;
 const form=q("#marketLocationForm"),r=form.getBoundingClientRect();
 assert(r.left>=0&&r.right<=d.documentElement.clientWidth+1&&form.scrollWidth<=form.clientWidth+1,"Filter overflow at "+width);
 for(const b of form.querySelectorAll("button"))assert(b.getBoundingClientRect().height>=44,"Small touch target");
 q("#marketRegion").value="Obuasi";q("#marketRegion").dispatchEvent(new w.Event("input",{bubbles:true}));
 assert(q("#marketplaceResultsCount").textContent==="3 products available","Draft applied prematurely");
 q("#marketLocationApply").click();
 assert(!q("#marketLocationPanel").open&&q("#marketLocationFeedback").textContent.includes("2 matching products"),"Missing town confirmation");
 assert(q("#marketLocationSummary").textContent.includes("Obuasi"),"Collapsed summary missing");
 q("#marketLocationPanel").open=true;q("#marketLocationReset").click();
 assert(q("#marketplaceResultsCount").textContent==="3 products available","Reset failed");
 q("#marketLocationPanel").open=true;q("#marketLocate").click();
 await until(()=>q("#marketLocationStatus").textContent.includes("Location found"));
 assert(q("#marketplaceResultsCount").textContent==="3 products available","GPS applied before confirmation");
 q("#marketLocationApply").click();
 assert(q("#marketLocationFeedback").textContent.includes("1 matching product")&&q("#marketLocationSummary").textContent.includes("Within 10 km"),"GPS filter failed");
 q("#marketLocationPanel").open=true;q("#previewGPS").value="denied";q("#marketLocate").click();
 await until(()=>q("#marketLocationStatus").textContent.includes("permission is blocked"));
 assert(q("#marketplaceResultsCount").textContent==="1 product available","GPS denial changed active filter");
 q("#marketLocationReset").click();f.remove();
 const a=await frame("/rider",width),ad=a.contentDocument;
 const card=ad.querySelector(".delivery-rider-location-card");
 assert(card&&card.textContent.includes("Obuasi")&&card.querySelector("a").href.includes("6.2,-1.67"),"Saved rider coordinates missing");
 assert(card.scrollWidth<=card.clientWidth+1,"Rider location card overflow");
 const mode=ad.getElementById("riderMode");mode.value="missing";mode.dispatchEvent(new a.contentWindow.Event("change"));
 assert(ad.querySelector(".delivery-rider-location-card").textContent.includes("No saved GPS")&&!ad.querySelector(".delivery-rider-map-btn"),"Missing GPS presented as map");
 a.remove();return width+"px: apply, active summary, count, GPS improvement, denial, reset and rider location OK";
}
(async()=>{try{const lines=[];for(const width of [320,390,768,1280])lines.push(await verify(width));out.textContent="MIEZA_SHOPPING_LOCATION_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_SHOPPING_LOCATION_FAIL\n"+e.message;}})();
</script></html>`;
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jmmkAAAAASUVORK5CYII=","base64");
const server=http.createServer(async(req,res)=>{
 const p=new URL(req.url,"http://localhost").pathname;
 res.setHeader("Cache-Control","no-store");
 res.setHeader("X-Robots-Tag","noindex, nofollow");
 res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; frame-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'");
 if(req.method!=="GET")return res.writeHead(405).end();
 if(p==="/shop"||(!check&&p==="/")){res.setHeader("Content-Type","text/html; charset=utf-8");return res.end(shopPage);}
 if(p==="/rider"){res.setHeader("Content-Type","text/html; charset=utf-8");return res.end(riderPage);}
 if(check&&p==="/"){res.setHeader("Content-Type","text/html; charset=utf-8");return res.end(runner);}
 if(p==="/icons/mieza-logo.png"){res.setHeader("Content-Type","image/png");return res.end(await fs.readFile(path.join(root,"icons/mieza-logo.png")).catch(()=>png));}
 if(/\.(?:png|jpg|jpeg|webp|ico)$/i.test(p)){res.setHeader("Content-Type","image/png");return res.end(png);}
 res.writeHead(404).end("Not found");
});
await new Promise(r=>server.listen(check?0:4182,"127.0.0.1",r));
if(!check)console.log("MIEZA LOCAL SHOPPING PREVIEW — sample data only\nShopping: http://127.0.0.1:4182/shop\nRider: http://127.0.0.1:4182/rider\nStop with Ctrl+C.");
else{
 const candidates=[process.env.MIEZA_BROWSER,...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium"].filter(Boolean);
 let browser;for(const p of candidates){try{await fs.access(p);browser=p;break;}catch{}}
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-shopping-preview-"));
 try{
  if(!browser)throw Error("Set MIEZA_BROWSER to Chrome or Edge.");
  const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--disable-background-timer-throttling","--no-first-run","--user-data-dir="+path.join(tmp,"profile"),"--window-size=1440,1000","--virtual-time-budget=30000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:90000,maxBuffer:8*1024*1024});
  const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";console.log(result);if(!result.startsWith("MIEZA_SHOPPING_LOCATION_PASS"))process.exitCode=1;
 }finally{await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
}
