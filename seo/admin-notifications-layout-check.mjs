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
const html=await fs.readFile(path.join(root,"admin-dashboard.html"),"utf8");
const markup=html.match(/<div\s+id="adminNotificationBox"[\s\S]*?<div id="adminNoticeRows"[^>]*>.*?<\/div>\s*<\/div>/)?.[0];
if(!markup)throw Error("Missing notification panel");
const css=(await Promise.all(["css/style.css","css/mieza-unified-theme.css","css/admin-workspace.css"].map(f=>fs.readFile(path.join(root,f),"utf8")))).join("\n")+[...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join("\n");
const scripts=await Promise.all(["js/notification-ui.js","js/admin-notifications.js"].map(f=>fs.readFile(path.join(root,f),"utf8")));
const mock=String.raw`
const $=id=>document.getElementById(id),
keys=["order:"+"a".repeat(24),"shop:"+"b".repeat(24),"order:"+"c".repeat(24)];
window.saved=JSON.parse(sessionStorage.getItem("fixtureReceipts")||"[]");
window.newKey="order:"+"d".repeat(24);
window.available=keys.slice();
window.failSave=false;window.confirm=()=>true;
$("adminNotificationBox").style.display="block";$("adminNotificationBox").classList.add("notice-list");
window.ui=MiezaAdminNotifications.create({
 list:$("adminNoticeRows"),count:$("adminNotificationCount"),status:$("adminNoticeStatus"),markAll:$("adminNoticeMarkAll"),
 fetchUnread:async()=>available.filter(k=>!saved.includes(k)),
 saveRead:async ids=>{if(failSave)throw Error("offline");saved.push(...ids);sessionStorage.setItem("fixtureReceipts",JSON.stringify(saved));return ids;},
 toRows:ids=>ids.map(id=>({id,html:"<strong>Fixture alert</strong><span>Order notification with detailed text</span>",open:async()=>{}})),
 renderRow:MiezaNotice.row,confirmRead:()=>true,onClose:()=>{},
});
ui.refresh();
`;
const panel='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style><body class="admin-body"><button>Notifications <span id="adminNotificationCount">0</span></button>'+markup+'<script>'+scripts.join("\n")+'</script><script>'+mock+'</script></body>';
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
 const check=(v,m)=>{if(!v)throw Error(m)},pause=()=>new Promise(r=>setTimeout(r,160)),out=document.getElementById("result");
 async function frame(width){const f=document.createElement("iframe");f.style.cssText="display:block;border:0;width:"+width+"px;height:780px";const loaded=new Promise(r=>f.onload=r);f.src="/panel";document.body.appendChild(f);await loaded;await pause();return f;}
 async function testWidth(width){
   sessionStorage.clear();
   const f=await frame(width),d=f.contentDocument,w=f.contentWindow,$=id=>d.getElementById(id);
   const box=$("adminNotificationBox");
   check(box.scrollWidth<=box.clientWidth+2,"Panel overflow "+width);
   check($("adminNotificationCount").textContent==="3","Initial counter");
   const button=$("adminNoticeMarkAll");
   check(button.getBoundingClientRect().width>0&&!button.disabled,"Read all action unavailable");
   w.failSave=true;button.click();await pause();check($("adminNotificationCount").textContent==="3"&&$("adminNoticeStatus").textContent.includes("could not"),"False success on failed save");
   w.failSave=false;d.querySelector(".notice-dismiss").click();await pause();check($("adminNotificationCount").textContent==="2","Individual read failed");
   button.click();await pause();check($("adminNotificationCount").textContent==="0"&&button.disabled,"Bulk read failed");
   f.remove();
   const g=await frame(width),gd=g.contentDocument,gw=g.contentWindow;
   check(gd.getElementById("adminNotificationCount").textContent==="0","Read receipts lost on new dashboard");
   gw.available.push(gw.newKey);await gw.ui.refresh();await pause();
   check(gd.getElementById("adminNotificationCount").textContent==="1","New notification suppressed");
   g.remove();return width+"px: dismissal, bulk read, error feedback, persistent counter and new alerts OK";
 }
 (async()=>{try{const lines=[];for(const width of [320,390,768,1280])lines.push(await testWidth(width));out.textContent="MIEZA_ADMIN_NOTIFICATIONS_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_ADMIN_NOTIFICATIONS_FAIL\n"+e.message;}})();
 </script>`;
const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(req.url==="/panel"?panel:runner);});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-notices-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(tmp,"profile"),"--window-size=1440,900","--virtual-time-budget=25000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:90000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";console.log(result);if(!result.startsWith("MIEZA_ADMIN_NOTIFICATIONS_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
