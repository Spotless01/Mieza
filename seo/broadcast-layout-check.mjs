// Browser regression using actual dashboard markup, CSS and broadcast scripts.
// All requests, admin tokens and provider responses are simulated. No production API calls.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const paths=[process.env.MIEZA_BROWSER,...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium","/usr/bin/chromium-browser"].filter(Boolean);
let browser;for(const p of paths){try{await fs.access(p);browser=p;break}catch{}}
if(!browser)throw Error("Set MIEZA_BROWSER to a Chrome or Edge executable.");
let html=await fs.readFile(path.join(ROOT,"admin-dashboard.html"),"utf8");
const css=await Promise.all([...html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"?]+)[^"]*"/g)].map(([,f])=>fs.readFile(path.join(ROOT,f),"utf8")));
const scripts=await Promise.all(["admin-workspace","admin-push","vendor-broadcast","customer-sms-broadcast"].map(n=>fs.readFile(path.join(ROOT,"js",n+".js"),"utf8")));
const bootstrap=String.raw`
  sessionStorage.setItem("adminToken","fake-test-token");
  document.getElementById("adminBusinessStats").style.visibility="visible";
  window.confirm=()=>true;
  window.requests=[];
  window.failPush=false;
  window.fetch=async (url,options={})=>{
    const p=new URL(url).pathname; requests.push({p,body:options.body});
    if(p.endsWith("/audience"))return new Response(JSON.stringify({total:4,subscribed:2,notSubscribed:1,optedOut:1,eligible:1,recentlyContacted:1}));
    if(p.endsWith("/history"))return new Response(JSON.stringify({enabled:false,campaigns:[]}));
    if(p.endsWith("/web-push/send"))return failPush?new Response("Bad Request",{status:400}):new Response(JSON.stringify({sent:2,failed:0}));
    throw Error("Unexpected test request: "+p);
  };
`;
html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"")
  .replace("</head>",'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'"><style>'+css.join("\n")+'</style></head>')
  .replace("</body>","<script>"+bootstrap+"\n</script>"+scripts.map(s=>"<script>"+s+"</script>").join("")+"</body>");
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const result=document.getElementById("result");
const check=(v,m)=>{if(!v)throw Error(m);};
const pause=()=>new Promise(r=>setTimeout(r,180));
async function widthTest(width){
  const f=document.createElement("iframe");
  f.style.cssText="display:block;border:0;width:"+width+"px;height:720px";
  const loaded=new Promise(r=>f.onload=r);f.src="/fixture";document.body.append(f);await loaded;
  const w=f.contentWindow,d=f.contentDocument,$=id=>d.getElementById(id);
  const open=$("broadcastHubToggle"),hub=$("broadcastHub"),main=hub.closest("main"),stats=$("adminBusinessStats");
  const sections={sms:$("customerSmsPanel"),push:$("adminPushSection"),vendor:$("vendorBroadcastSection")};
  const visible=el=>w.getComputedStyle(el).display!=="none";
  const chosen=name=>hub.querySelector('[data-broadcast-tab="'+name+'"]');
  const assertPanel=name=>{
    check(!hub.hidden&&main.classList.contains("broadcast-open"),"Hub not open "+name);
    for(const [key,section] of Object.entries(sections))check(visible(section)===(key===name),"Incorrect visible panel "+key);
    check(chosen(name).getAttribute("aria-pressed")==="true","Incorrect pressed tab "+name);
    check(!visible(stats),"Overview still visible behind broadcast");
    const rect=hub.getBoundingClientRect();
    check(rect.top>=-2&&rect.top<100,"Hub scroll lost at "+width+" "+name+": "+rect.top);
    const form=sections[name].querySelector("form"),input=form.querySelector("input,textarea");
    check(input.getBoundingClientRect().width>100,"Form input too narrow");
    check(rect.right<=d.documentElement.clientWidth+1,"Hub overflow");
  };
  open.click();await pause();assertPanel("sms");
  check($("smsAudienceMetrics").textContent.includes("Eligible now"),"Audience counts not loaded");
  chosen("push").click();await pause();assertPanel("push");
  const form=sections.push.querySelector("form");
  form.elements.title.value="New arrivals";
  form.elements.body.value="Browse shoes";
  form.elements.path.value="https://miezadelivery.com/catalog/product-6ae22027e9f2796456ff4e4d-6ae22691e9f2796456ff5744.html";
  form.requestSubmit();await pause();
  const payload=JSON.parse(w.requests.find(r=>r.p.endsWith("/web-push/send")).body);
  check(payload.path==="/catalog/product-6ae22027e9f2796456ff4e4d-6ae22691e9f2796456ff5744.html","Catalogue link not passed correctly");
  check(form.querySelector("[role=status]").textContent.includes("Accepted by push services: 2"),"Missing acceptance counts");
  w.failPush=true;form.requestSubmit();await pause();
  check(form.querySelector("[role=status]").textContent.includes("HTTP 400"),"Opaque HTTP errors not surfaced");
  chosen("vendor").click();await pause();assertPanel("vendor");
  chosen("push").click();await pause();assertPanel("push");
  check(form.elements.title.value==="New arrivals","Form draft was lost");
  chosen("push").click();await pause();assertPanel("push");
  $("broadcastClose").click();await pause();
  check(hub.hidden&&!main.classList.contains("broadcast-open")&&visible(stats),"Overview not restored");
  open.click();await pause();assertPanel("push");
  d.querySelector('[data-admin-section="orders"]').click();await pause();
  check(hub.hidden&&visible($("ordersTable").closest("section")),"Workspace navigation did not restore orders");
  open.click();await pause();assertPanel("push");
  w.showAdminSectionFor($("ordersTable"));await pause();
  check(hub.hidden&&visible($("ordersTable").closest("section")),"Notification jump did not restore workspace");
  f.remove();return width+"px: all tabs, catalogue URL, useful errors, audience and navigation OK";
}
(async()=>{try{const lines=[];for(const width of [320,390,768,1280])lines.push(await widthTest(width));result.textContent="MIEZA_BROADCAST_PASS\n"+lines.join("\n");}catch(e){result.textContent="MIEZA_BROADCAST_FAIL\n"+e.message;}})();
</script>`;
const server=http.createServer((req,res)=>{
 res.setHeader("Content-Type","text/html;charset=utf-8");
 if(req.url==="/fixture")res.end(html);else if(req.url==="/")res.end(runner);else{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-broadcast-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--headless=new","--disable-gpu","--disable-background-networking","--disable-component-update","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=20000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:60000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_BROADCAST_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
