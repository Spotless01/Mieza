// Synthetic, local-only browser check. No request goes to Mieza production.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {buildCatalogue} from "./build.mjs";
import SEO from "../js/seo.js";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const candidates=[process.env.MIEZA_BROWSER,...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium","/usr/bin/chromium-browser"].filter(Boolean);
let browser;
for(const p of candidates){try{await fs.access(p);browser=p;break;}catch{}}
const manual=process.argv.includes("--preview");
if(!browser&&!manual)throw Error("No Chrome/Edge executable found. Set MIEZA_BROWSER.");
const a="a".repeat(24),b="b".repeat(24),c="c".repeat(24);
const shop={_id:a,thumbnail:"/images/default-shop.png",shopName:"Example Restaurant",shopLocation:"Obuasi, Ghana",openingHours:{days:[0,1,2,3,4,5,6],open:"00:00",close:"23:59"},products:[{_id:b,name:"Chicken Wings – 5 Pieces",description:"Five pieces of chicken wings.",category:"Food & Beverages",image:"/images/default-product.png",price:100,inStock:true},{_id:c,name:"Chicken Wings – 3 Pieces",description:"Three pieces of chicken wings.",category:"Food & Beverages",image:"/images/default-product.png",price:60,inStock:true}]};
const product=shop.products[0],pp=SEO.productPath(a,b),sp=SEO.shopPath(a),cp=SEO.productPath(a,c);
const templates={product:await fs.readFile(path.join(root,"product.html"),"utf8"),shop:await fs.readFile(path.join(root,"shop.html"),"utf8")};
const {pages}=buildCatalogue([shop],[],templates);
const status={version:1,pages:Object.fromEntries([...pages.keys()].map(p=>[p,"hash"]))};
const fixture=(html,mode,listing=product)=>html.replaceAll('src="https://miezadelivery.com/images/','src="/images/').replace("</head>",'<script>const fixtureMode='+JSON.stringify(mode)+';const fixtureShop='+JSON.stringify(shop)+';const fixtureProduct='+JSON.stringify(listing)+';const fixtureStatus='+JSON.stringify(status)+';'+String.raw`
let release;const pending=new Promise(r=>release=r);window.releaseLive=release;
const json=data=>new Response(JSON.stringify(data));
window.fetch=async url=>{
 const key=String(url);
 if(key.includes("/catalog/status.json"))return json(fixtureStatus);
 if(key.includes("/config/delivery-estimate"))return json({minMinutes:20,maxMinutes:50});
 if(key.includes("/reviews/shop-rating/"))return json({average:0,total:0});
 if(key.includes("/reviews/shop/"))return json([]);
 if(key.endsWith("/shops")||key.includes("/marketplace/products/")){
   await pending;
   if(fixtureMode==="offline")throw Error("synthetic offline");
   if(fixtureMode==="removed")return key.endsWith("/shops")?json([]):new Response("{}",{status:404});
   return key.endsWith("/shops")?json([fixtureShop]):json({shop:fixtureShop,product:fixtureProduct,shopProducts:fixtureShop.products.filter(p=>p._id!==fixtureProduct._id)});
 }
 throw Error("Unexpected external request: "+key);
};
</script></head>`).replace(/<script[^>]*src="(?:\/?js\/)(?:app-update|analytics|pwa-install)\.js[^"]*"[^>]*><\/script>/g,"");
const runner='<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>const pp='+JSON.stringify(pp)+';const sp='+JSON.stringify(sp)+';const cp='+JSON.stringify(cp)+';'+String.raw`
const out=document.getElementById("result"),pause=ms=>new Promise(r=>setTimeout(r,ms));
const check=(test,msg)=>{if(!test)throw Error(msg);};
async function until(predicate){for(let i=0;i<80;i++){if(predicate())return;await pause(25);}throw Error("Timed out waiting for page state");}
async function frame(route,width,mode){
 const f=document.createElement("iframe");f.style.cssText="width:"+width+"px;height:850px;border:0;display:block";
 const ready=new Promise(r=>f.onload=r);f.src=route+"?fixture="+mode;document.body.append(f);await ready;return f;
}
const hidden=(w,el)=>!el||w.getComputedStyle(el).display==="none"||el.hidden;
async function checkPage(route,width,mode){
 const f=await frame(route,width,mode),d=f.contentDocument,w=f.contentWindow,product=route===pp,kind=product?"product":"shop";
 const ref=d.querySelector("[data-seo-reference]"),loader=d.getElementById(kind+"Loading");
 check(ref&&!hidden(w,ref)&&ref.querySelector("h1").textContent.includes(product?"Chicken Wings":"Example Restaurant"),"Reference not visible");
 check(ref.matches(product?".product-page":".shop-products"),"Initial page does not use live storefront layout");
 check(!d.querySelector(".seo-snapshot"),"Obsolete separate preview card exists");
 check(loader&&!hidden(w,loader)&&ref.contains(loader)&&loader.classList.contains("storefront-inline-loading"),"Inline loader not visible");
 const heroSelector=product?".product-main-image-box":".shop-product-image";
 const hero=ref.querySelector(heroSelector),initialRect=hero.getBoundingClientRect();
 check(initialRect.width>0&&initialRect.height>0&&hero.querySelector("img"),"Initial listing photo or layout missing");
 if(!product){
   check(!hidden(w,d.getElementById("shopSearchForm"))&&d.getElementById("shopProductSearch").disabled&&d.getElementById("shopSearchSubmit").disabled,"Pending shop search must be present but disabled");
   check(ref.querySelectorAll(".shop-product-card").length===2,"Initial shop grid missing products");
 }
 const initialHeaderHeight=d.querySelector("header").getBoundingClientRect().height;
 const initialViewportWidth=d.documentElement.clientWidth;
 check(!d.querySelector("#addBtn,.shop-add-button"),"Stale purchase action exists");
 for(const el of ref.querySelectorAll(".seo-published-commerce,.price-badge,.shop-choose-amount,.quantity-box"))check(hidden(w,el),"Unverified commerce visible");
 check(d.documentElement.scrollWidth<=d.documentElement.clientWidth+1,"Horizontal overflow while loading");
 check(d.querySelector('link[rel="canonical"]').href==="https://miezadelivery.com"+route,"Wrong initial canonical");
 if(product){const pending=JSON.parse(d.getElementById("miezaSeoSchema").textContent);check(!pending.offers&&pending["@type"]==="WebPage","Unverified or incomplete product markup advertised");}
 w.releaseLive();
 if(mode==="success"){
   await until(()=>!!d.querySelector(product?"#addBtn":"#shopProductGrid"));
   check(!d.querySelector("[data-seo-reference],.seo-snapshot"),"Reference duplicates live storefront");
   const liveRect=d.querySelector(heroSelector).getBoundingClientRect();
   const scrollbarAllowance=Math.abs(initialViewportWidth-d.documentElement.clientWidth);
   check(Math.abs(initialRect.width-liveRect.width)<=4+scrollbarAllowance&&Math.abs(initialRect.height-liveRect.height)<=4+scrollbarAllowance,"Listing photo changes size on live render");
   if(!product) {
     check(!d.getElementById("shopProductSearch").disabled&&!d.getElementById("shopSearchSubmit").disabled,"Live search not enabled");
     check(Math.abs(initialHeaderHeight-d.querySelector("header").getBoundingClientRect().height)<=2,"Shop header jumps on live render");
   }
   check(d.querySelector('link[rel="canonical"]').href==="https://miezadelivery.com"+route,"Wrong live canonical");
   await until(()=>[...d.querySelectorAll("a")].some(a=>a.getAttribute("href")===cp));
   if(product){const live=JSON.parse(d.getElementById("miezaSeoSchema").textContent);check(live["@type"]==="Product"&&live.offers.price==="100.00"&&live.offers.priceCurrency==="GHS","Live offer not restored");}
   check(d.documentElement.scrollWidth<=d.documentElement.clientWidth+1,"Horizontal overflow live");
 }else if(mode==="offline"){
   await until(()=>!loader.querySelector("button").hidden);
   check(!hidden(w,ref)&&loader.querySelector("p").textContent.includes("couldn't load"),"Offline identity or error missing");
   check(!d.querySelector("#addBtn,.shop-add-button"),"Offline purchase action");
   check(!d.querySelector('meta[name="robots"][content*="noindex"]'),"Transient failure incorrectly marked noindex");
 }else{
   await until(()=>!!d.querySelector('meta[name="robots"][content*="noindex"]'));
   check(!d.querySelector("[data-seo-reference],.seo-snapshot"),"Removed listing remains visible");
   check(!d.querySelector("#addBtn,.shop-add-button"),"Removed listing still purchasable");
 }
 f.remove();
}
(async()=>{try{
 const lines=[];
 for(const width of [320,390,768,1280]){
   for(const route of [pp,sp])for(const mode of ["success","offline","removed"]){try{await checkPage(route,width,mode);}catch(e){throw Error(width+"px "+mode+" "+(route===pp?"product":"shop")+": "+e.message);}}
   lines.push(width+"px: same storefront layout, stable photos, safe live controls, retry and removal OK");
 }
 out.textContent="MIEZA_INDEXING_PASS\n"+lines.join("\n");
}catch(e){out.textContent="MIEZA_INDEXING_FAIL\n"+e.message;}})();
</script>`;
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".png":"image/png",".ico":"image/x-icon"};
const imageFixture=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jmmkAAAAASUVORK5CYII=","base64");
const server=http.createServer(async(req,res)=>{
 try{
   const u=new URL(req.url,"http://localhost"),p=u.pathname;
   if(manual&&p==="/"){res.setHeader("Content-Type",mime[".html"]);res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mieza local SEO preview</title><h1>Mieza SEO preview</h1><p>Synthetic data only. No production database or payments.</p><ul><li><a href="'+pp+'">Canonical product – successful live load</a></li><li><a href="/product.html?productId='+b+'">Legacy product link – redirects to canonical</a></li><li><a href="'+pp+'?fixture=offline">Temporary failure – read-only fallback</a></li><li><a href="'+pp+'?fixture=removed">Confirmed removed listing</a></li><li><a href="'+sp+'">Vendor storefront</a></li></ul>');return;}
   if(p==="/test.html"){res.setHeader("Content-Type",mime[".html"]);res.end(runner);return;}
   if(p==="/images/default-product.png"||p==="/images/default-shop.png"){res.setHeader("Content-Type",mime[".png"]);res.end(imageFixture);return;}
   if(p===pp||p===sp||(manual&&(p===cp||p==="/product.html"))){
      res.setHeader("Content-Type",mime[".html"]);res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'none'");
      let html=fixture(p==="/product.html"?templates.product:pages.get(p),u.searchParams.get("fixture")||"success",p===cp?shop.products[1]:product);
      if(manual)html=html.replace("</body>",'<aside style="padding:16px;background:#fff;border-top:2px solid #086b4a;overflow-wrap:anywhere"><a href="/">Back to local preview</a><h2>Local structured data inspector</h2><pre id="previewSchema" style="white-space:pre-wrap"></pre></aside><script>setTimeout(()=>window.releaseLive(),1000);setInterval(()=>{const n=document.getElementById("miezaSeoSchema");document.getElementById("previewSchema").textContent=n?JSON.stringify(JSON.parse(n.textContent),null,2):"No product schema (removed or unconfirmed legacy listing).";},250);</script></body>');
      res.end(html);return;
   }
   if(!/^\/(css|js|icons|images)\/[a-zA-Z0-9._-]+$/.test(p)&&!/^\/favicon[\w.-]*$/.test(p)){res.writeHead(404).end();return;}
   const data=await fs.readFile(path.join(root,p.slice(1)));res.setHeader("Content-Type",mime[path.extname(p)]||"application/octet-stream");res.end(data);
 }catch{res.writeHead(404).end();}
});
if(manual){
 await new Promise((r,reject)=>{server.once("error",reject);server.listen(4182,"127.0.0.1",r);});
 console.log("MIEZA LOCAL SEO PREVIEW: http://127.0.0.1:4182/ — synthetic data only. Ctrl+C to stop.");
}else{
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-indexing-"));
try{
 await new Promise((r,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",r);});
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--disable-background-timer-throttling","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(tmp,"profile"),"--window-size=1440,900","--virtual-time-budget=45000","--dump-dom","http://127.0.0.1:"+server.address().port+"/test.html"],{timeout:90000,maxBuffer:8*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_INDEXING_PASS"))process.exitCode=1;
}finally{await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}

}
