// Local-only browser check of the real homepage markup, CSS and shops.js.
// Synthetic requests and a controlled clock: no production calls or real cart data.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const candidates=[process.env.MIEZA_BROWSER,...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium","/usr/bin/chromium-browser"].filter(Boolean);
let browser;for(const p of candidates){try{await fs.access(p);browser=p;break;}catch{}}
if(!browser)throw Error("Set MIEZA_BROWSER to an installed Chrome or Edge executable.");
const html=await fs.readFile(path.join(root,"index.html"),"utf8");
const css=(await Promise.all([...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"?]+)[^"]*"/g)].map(([,file])=>fs.readFile(path.join(root,file.replace(/^\//,"")),"utf8")))).join("\n");
const source=await fs.readFile(path.join(root,"js/shops.js"),"utf8");
const fixture=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"")
 .replace(/<link\b[^>]*>/gi,"")
 .replace("</head>",()=>"<style>"+css+"</style></head>")
 .replace("</body>",()=>"<script>"+String.raw`
let tick=0,next=0;const timers=new Map(),requests=[];
window.setTimeout=(fn,delay)=>{const id=++next;timers.set(id,{fn,at:tick+delay});return id;};
window.clearTimeout=id=>timers.delete(id);
window.advance=ms=>{
 const end=tick+ms;
 for(;;){
  const due=[...timers.entries()].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
  if(!due)break;tick=due[1].at;timers.delete(due[0]);due[1].fn();
 }
 tick=end;
};
window.MiezaSEO={loadPublished(){},refreshLinks(){}};
window.fetch=(url,{signal})=>new Promise((resolve,reject)=>requests.push({url,signal,resolve,reject}));
window.requestCount=()=>requests.length;
window.requestAborted=i=>requests[i].signal.aborted;
window.release=(index=0)=>{
 requests[index].resolve({ok:true,json:async()=>[{_id:"b".repeat(24),shopId:"a".repeat(24),name:"Local Rice",category:"Groceries",price:20,shopName:"Example shop",image:"/fixture.png",inStock:true}]});
 requests[index+1].resolve({ok:true,json:async()=>[]});
};
window.fail=()=>requests[0].reject(new Error("Synthetic offline"));
`+"</script><script>"+source+"</script></body>");
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const out=document.getElementById("result"),pause=ms=>new Promise(r=>setTimeout(r,ms));
const check=(condition,message)=>{if(!condition)throw Error(message);};
async function until(predicate){for(let i=0;i<80;i++){if(predicate())return;await pause(25);}throw Error("Timed out waiting for page state");}
async function frame(width){const f=document.createElement("iframe");f.style.cssText="display:block;width:"+width+"px;height:850px;border:0";const loaded=new Promise(r=>f.onload=r);f.src="/fixture";document.body.append(f);await loaded;return f;}
const hidden=(w,e)=>!e||e.hidden||w.getComputedStyle(e).display==="none";
function geometry(f){
 const d=f.contentDocument,p=d.getElementById("marketplaceLoadPanel"),r=p.getBoundingClientRect();
 check(r.width>0&&r.left>=0&&r.right<=d.documentElement.clientWidth+1,"Loading panel overflows viewport");
 check(p.scrollWidth<=p.clientWidth+1,"Loading panel content overflows");
 for(const a of p.querySelectorAll("#marketplaceLoadActions a,#marketplaceLoadRetry")){
  if(hidden(f.contentWindow,a)||hidden(f.contentWindow,a.parentElement))continue;
  const b=a.getBoundingClientRect(),style=f.contentWindow.getComputedStyle(a);
  check(b.width>0&&b.height>=44&&b.left>=r.left&&b.right<=r.right+1,"Fallback action is too small or overflows");
  check(style.textDecorationLine==="none","Fallback still looks like a raw link");
 }
}
async function testWidth(width){
 let f=await frame(width),d=f.contentDocument,w=f.contentWindow;
 let get=id=>d.getElementById(id);
 check(w.requestCount()===2&&!hidden(w,get("marketplaceLoadSpinner"))&&hidden(w,get("marketplaceLoadActions")),"First paint must show only the loader");
 check(d.querySelector('footer a[href="/catalog/"]'),"Permanent catalogue link missing");
 geometry(f);
 w.advance(9999);check(hidden(w,get("marketplaceLoadActions")),"Catalogue appears too early");
 w.release();await until(()=>!!d.querySelector(".marketplace-product-card"));
 check(!get("marketplaceLoadPanel")&&d.querySelector(".marketplace-product-card").textContent.includes("Local Rice"),"Fast products not rendered");
 w.advance(40000);check(!get("marketplaceLoadPanel"),"A late timer replaced loaded products");f.remove();

 f=await frame(width);d=f.contentDocument;w=f.contentWindow;
 get("clearMarketplaceFilters").click();
 check(get("marketplaceLoadPanel"),"A pending filter replaced the loading panel");
 w.advance(10000);
 check(!hidden(w,get("marketplaceLoadActions"))&&hidden(w,get("marketplaceLoadRetry"))&&!hidden(w,get("marketplaceLoadSpinner")),"Slow mode must offer catalogue only");
 check(get("marketplaceLoadActions").querySelector("a").getAttribute("href")==="/catalog/","Wrong fallback link");
 geometry(f);
 w.advance(65000);
 await until(()=>!hidden(w,get("marketplaceLoadRetry")));
 check(hidden(w,get("marketplaceLoadSpinner"))&&w.requestAborted(0),"Timeout did not finish loading");
 geometry(f);
 get("marketplaceLoadRetry").click();
 check(w.requestCount()===4&&hidden(w,get("marketplaceLoadActions"))&&!hidden(w,get("marketplaceLoadSpinner")),"Retry did not return to clean loader");
 w.release(2);await until(()=>!!d.querySelector(".marketplace-product-card"));
 check(!get("marketplaceLoadPanel"),"Retry did not recover");f.remove();

 f=await frame(width);d=f.contentDocument;w=f.contentWindow;
 w.fail();await until(()=>!hidden(w,get("marketplaceLoadRetry")));
 check(!hidden(w,get("marketplaceLoadActions"))&&hidden(w,get("marketplaceLoadSpinner")),"Network failure must offer retry immediately");
 geometry(f);f.remove();
 return width+"px: clean first paint, delayed catalogue, timeout, retry and recovered products OK";
}
(async()=>{try{const lines=[];for(const width of [320,390,768,1280])lines.push(await testWidth(width));out.textContent="MIEZA_HOMEPAGE_LOADING_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_HOMEPAGE_LOADING_FAIL\n"+e.message;}})();
</script>`;
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jmmkAAAAASUVORK5CYII=","base64");
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,"http://localhost").pathname;
 if(p==="/fixture"){res.setHeader("Content-Type","text/html; charset=utf-8");res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");res.end(fixture);}
 else if(p.endsWith(".png")){res.setHeader("Content-Type","image/png");res.end(png);}
 else if(p==="/"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end(runner);}
 else{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-home-loader-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--disable-background-timer-throttling","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(tmp,"profile"),"--window-size=1440,900","--virtual-time-budget=30000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:90000,maxBuffer:8*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_HOMEPAGE_LOADING_PASS"))process.exitCode=1;
}finally{await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
