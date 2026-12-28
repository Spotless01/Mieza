// Local fixtures only. Native installation is mocked, not performed by the browser.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const candidates=[process.env.MIEZA_BROWSER,...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium"].filter(Boolean);
let browser;for(const p of candidates){try{await fs.access(p);browser=p;break;}catch{}}
if(!browser)throw Error("Set MIEZA_BROWSER to a Chrome or Edge executable.");
const script=await fs.readFile(path.join(root,"js/pwa-install.js"),"utf8");
const fixtures=new Map();
for(const name of ["index.html","shop.html","product.html","catalog/index.html"]){
  const html=await fs.readFile(path.join(root,name),"utf8");
  const css=(await Promise.all([...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"?]+)[^"]*"/g)].map(([,file])=>fs.readFile(path.join(root,file.replace(/^\//,"")),"utf8")))).join("\n")+[...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join("\n");
  const header=html.match(/<header[\s\S]*?<\/header>/i)?.[0];
  const slot=html.match(/<div id="miezaInstallSlot"><\/div>/)?.[0];
  const body=html.match(/<body[^>]*>/i)?.[0]||"<body>";
  const footer=name==="index.html"?html.match(/<footer[\s\S]*?<\/footer>/i)?.[0]:"";
  if(!header||!slot||(name==="index.html"&&!footer))throw Error("Missing page layout: "+name);
  fixtures.set(name,'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style>'+body+header+slot+'<main style="min-height:1000px"></main>'+footer+'<script>'+script+'</script><script>'+String.raw`
const kind=new URLSearchParams(location.search).get("kind");
const nav={userAgent:kind==="ios"?"iPhone Safari":"Windows Chrome",standalone:kind==="installed"};
window.installFlow=MiezaInstall.mount(window,document,nav);
window.fakeCalls=0;
window.capturePrompt=()=>{const e=new Event("beforeinstallprompt",{cancelable:true});e.prompt=()=>{fakeCalls++;return Promise.resolve({outcome:"accepted"});};window.dispatchEvent(e);};
`+'</script></body>');
}
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const check=(condition,message)=>{if(!condition)throw Error(message)},pause=()=>new Promise(r=>setTimeout(r,100)),out=document.getElementById("result");
async function frame(width,page,kind){const f=document.createElement("iframe");f.style.cssText="display:block;border:0;width:"+width+"px;height:780px";const loaded=new Promise(r=>f.onload=r);f.src="/fixture?page="+encodeURIComponent(page)+"&kind="+kind;document.body.append(f);await loaded;await pause();return f;}
function geometry(f,width,page){
 const d=f.contentDocument,box=d.getElementById("miezaInstallPanel"),action=d.getElementById("miezaInstallAction"),close=box.querySelector(".mieza-install-close");
 const b=box.getBoundingClientRect(),a=action.getBoundingClientRect(),c=close.getBoundingClientRect(),h=d.querySelector("header").getBoundingClientRect();
 check(!box.hidden&&b.width>0,"Missing recommendation "+page+" "+width);
 check(b.right<=d.documentElement.clientWidth+1&&box.scrollWidth<=box.clientWidth+2,"Recommendation overflows "+page+" "+width);
 check(a.width>=44&&a.height>=44&&c.width>=44&&c.height>=44,"Touch controls too small "+page+" "+width);
 check(a.right<=b.right&&c.right<=b.right&&a.left>=b.left&&c.left>=b.left,"Controls overflow "+page+" "+width);
 check(b.top>=h.bottom-1,"Recommendation overlaps navigation "+page+" "+width);
 const input=d.getElementById("shopSearchInput");
 if(input){const r=input.getBoundingClientRect();check(d.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===input,"Search cannot receive tap "+width);}
}
async function testWidth(width){
 localStorage.clear();sessionStorage.clear();
 let f=await frame(width,"index.html","desktop"),d=f.contentDocument,w=f.contentWindow;
 check(d.getElementById("miezaInstallPanel").hidden,"Desktop recommends too early");
 w.capturePrompt();await pause();geometry(f,width,"index.html");
 check(w.fakeCalls===0,"Prompt called automatically");
 d.getElementById("miezaInstallAction").click();await pause();
 check(w.fakeCalls===1&&d.getElementById("miezaInstallPanel").hidden,"Native installation flow failed");
 check([...d.querySelectorAll("[data-mieza-install-trigger]")].every(a=>a.hidden),"Install links remain after installation");f.remove();
 f=await frame(width,"shop.html","ios");check(f.contentDocument.getElementById("miezaInstallPanel").hidden,"Install suppression lost on navigation");f.remove();
 localStorage.clear();sessionStorage.clear();
 for(const page of ["index.html","shop.html","product.html","catalog/index.html"]){
   f=await frame(width,page,"ios");d=f.contentDocument;geometry(f,width,page);
   d.getElementById("miezaInstallAction").click();await pause();
   const guide=d.getElementById("miezaInstallGuide");check(!guide.hidden&&guide.textContent.includes("Add to Home Screen"),"Safari instructions missing "+page);
   check(guide.scrollWidth<=guide.clientWidth+2,"Guide overflow "+page);f.remove();
 }
 f=await frame(width,"index.html","ios");d=f.contentDocument;d.querySelector(".mieza-install-close").click();check(d.getElementById("miezaInstallPanel").hidden,"Dismiss failed");f.remove();
 f=await frame(width,"index.html","ios");d=f.contentDocument;check(d.getElementById("miezaInstallPanel").hidden,"Dismiss not persisted");const footerLink=d.querySelector("footer [data-mieza-install-trigger]"),menuLink=d.querySelector("header [data-mieza-install-trigger]");
 check(footerLink&&!footerLink.hidden&&menuLink&&!menuLink.hidden,"Manual install links missing");
 footerLink.click();await pause();check(!d.getElementById("miezaInstallGuide").hidden,"Footer install unavailable after dismiss");f.remove();
 f=await frame(width,"index.html","installed");d=f.contentDocument;check(d.getElementById("miezaInstallPanel").hidden,"Installed app still prompted");
 check(d.querySelectorAll("[data-mieza-install-trigger]").length===2&&[...d.querySelectorAll("[data-mieza-install-trigger]")].every(a=>a.hidden),"Installed mode still offers install links");f.remove();
 return width+"px: native prompt fixture, Safari guidance, footer installation, dismissal and installed mode OK";
}
(async()=>{try{const lines=[];for(const width of [320,390,768,1280])lines.push(await testWidth(width));out.textContent="MIEZA_PWA_INSTALL_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_PWA_INSTALL_FAIL\n"+e.message;}})();
</script>`;
const icon=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jmmkAAAAASUVORK5CYII=","base64");
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==="/fixture"){res.setHeader("Content-Type","text/html; charset=utf-8");res.setHeader("Content-Security-Policy","default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'");res.end(fixtures.get(url.searchParams.get("page"))||"");}
  else if(url.pathname.endsWith(".png")){res.setHeader("Content-Type","image/png");res.end(icon);}
  else{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(runner);}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-pwa-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(tmp,"profile"),"--window-size=1440,900","--virtual-time-budget=30000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:90000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";console.log(result);if(!result.startsWith("MIEZA_PWA_INSTALL_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
