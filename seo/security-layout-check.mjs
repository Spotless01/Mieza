import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const paths=[process.env.MIEZA_BROWSER,...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium"].filter(Boolean);
let browser;for(const p of paths){try{await fs.access(p);browser=p;break}catch{}}
if(!browser)throw Error("Set MIEZA_BROWSER to a Chrome or Edge executable.");
const common=await fs.readFile(path.join(ROOT,"js/order-access.js"),"utf8");
const mock=String.raw`
 window.fixtureCalls=[];
 const fixtureGrant="1799999999."+"A".repeat(43);
 const fixtureId="aaaaaaaaaaaaaaaaaaaaaaaa";
 window.alert=()=>{};
 window.fetch=async(url,options={})=>{
   fixtureCalls.push({url,method:options.method||"GET",headers:options.headers||{}});
   const json=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{"Content-Type":"application/json"}});
   if(url.endsWith("/checkout-verification/send-code"))return json({message:"Sent"});
   if(url.endsWith("/checkout-verification/verify-code"))return json({token:"verification-fixture"});
   if(url.endsWith("/tracking/"+fixtureId+"/access"))return json({accessToken:fixtureGrant});
   if(url.endsWith("/tracking/"+fixtureId)){
     if(options.headers?.["X-Mieza-Order-Access"]!==fixtureGrant)return json({message:"Verify"},403);
     return json({status:"delivered",customer:"Fixture customer",items:[{name:"Fixture product",quantity:1,price:12}],total:12,subtotal:12,deliveryFee:0,notifications:[]});
   }
   if(url.endsWith("/reviews")){
     if(options.headers?.["X-Mieza-Order-Access"]!==fixtureGrant)return json({message:"Verify"},403);
     return json({success:true});
   }
   throw Error("Unexpected fixture request");
 };
`;
async function page(name,js){
 let html=await fs.readFile(path.join(ROOT,name+".html"),"utf8");
 const links=[...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"?]+)[^"]*"/g)].map(x=>x[1]).filter(x=>!x.startsWith("http"));
 const css=await Promise.all(links.map(f=>fs.readFile(path.join(ROOT,f),"utf8")));
 const code=await fs.readFile(path.join(ROOT,"js",js+".js"),"utf8");
 return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"")
 .replace("</head>","<style>"+css.join("\n")+"</style></head>")
 .replace("</body>","<script>"+mock+"</script><script>"+common+"</script><script>"+code+"</script></body>");
}
const track=await page("track-order","track-order"),review=await page("review","review");
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const result=document.getElementById("result"),id="aaaaaaaaaaaaaaaaaaaaaaaa",grant="1799999999."+"A".repeat(43);
const check=(v,m)=>{if(!v)throw Error(m);},pause=()=>new Promise(r=>setTimeout(r,200));
async function frame(url,width){
 const f=document.createElement("iframe");f.style.cssText="display:block;border:0;width:"+width+"px;height:780px";
 const loaded=new Promise(r=>f.onload=r);f.src=url;document.body.appendChild(f);await loaded;await pause();return f;
}
async function testWidth(width){
 sessionStorage.clear();
 const f=await frame("/track?orderId="+id,width),w=f.contentWindow,d=f.contentDocument,p=d.getElementById("orderAccessPanel");
 check(!p.hidden,"Missing phone fallback: "+width);
 check(p.scrollWidth<=p.clientWidth+2,"Overflow: "+width);
 check(!w.fixtureCalls.some(c=>c.method==="GET"),"Private tracking requested before verification");
 const buttons=p.querySelectorAll("button"),phone=p.querySelector('input[type="tel"]'),code=p.querySelector('input[inputmode="numeric"]');
 phone.value="0241234567";buttons[0].click();await pause();check(!code.disabled,"Code input not enabled");
 code.value="123456";buttons[1].click();await pause();await pause();
 check(p.hidden,"Verification did not finish");
 check(d.getElementById("trackingResult").textContent.includes("Fixture product"),"Authorized order was not displayed");
 check(w.fixtureCalls.some(c=>c.headers["X-Mieza-Order-Access"]===grant),"Tracking grant absent");
 f.remove();sessionStorage.clear();
 const secure=await frame("/track?orderId="+id+"#access="+grant,width);
 check(secure.contentWindow.location.hash==="","Grant remained in browser URL");
 check(secure.contentDocument.getElementById("trackingResult").textContent.includes("Fixture product"),"Secure link failed");
 secure.remove();
 const rev=await frame("/review?orderId="+id,width);
 check(!rev.contentDocument.getElementById("submitReviewBtn").disabled,"Review did not recognize verified grant");
 rev.remove();
 return width+"px: legacy SMS verification, secure link, private order and review grant OK";
}
(async()=>{try{const lines=[];for(const width of [320,390,768,1280])lines.push(await testWidth(width));result.textContent="MIEZA_SECURITY_UI_PASS\n"+lines.join("\n");}catch(e){result.textContent="MIEZA_SECURITY_UI_FAIL\n"+e.message;}})();
</script>`;
const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(req.url.startsWith("/track")?track:req.url.startsWith("/review")?review:runner);});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-security-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=20000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:60000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_SECURITY_UI_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
