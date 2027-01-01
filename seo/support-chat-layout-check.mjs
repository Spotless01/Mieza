import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {fileURLToPath} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const paths=[process.env.MIEZA_BROWSER,...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome","/usr/bin/google-chrome","/usr/bin/chromium"].filter(Boolean);
let browser;for(const p of paths){try{await fs.access(p);if(process.platform==="linux")await promisify(execFile)(p,["--version"],{timeout:5000});browser=p;break}catch{}}
if(!browser)throw Error("Set MIEZA_BROWSER to a working Chrome or Edge executable.");
const read=n=>fs.readFile(path.join(ROOT,n),"utf8");
const publicCss=(await Promise.all(["style","mieza-unified-theme","marketplace","shop-storefront","customer-support"].map(n=>read("css/"+n+".css")))).join("\n");
const fixturePublic=String.raw`
let chat=parent.fixtureSavedChat||null, failOnce=!chat;
Object.defineProperty(window,"Notification",{configurable:true,value:{permission:"granted"}});
Object.defineProperty(window,"PushManager",{configurable:true,value:function(){}});
Object.defineProperty(navigator,"serviceWorker",{configurable:true,value:{getRegistration:async()=>({pushManager:{getSubscription:async()=>({toJSON:()=>({endpoint:"https://fcm.googleapis.com/fcm/send/fixture",keys:{p256dh:"fixture-public",auth:"fixture-auth"}})})}})}});

window.fixtureCalls=[];window.confirm=()=>true;
window.fetch=async(url,op={})=>{
 const p=url.replace("https://mieza.onrender.com/api/support",""),body=op.body?JSON.parse(op.body):null;
 if(op.credentials!=="omit"||op.cache!=="no-store")throw Error("unsafe customer request");
 fixtureCalls.push({p,method:op.method,authorization:op.headers.Authorization,body});
 const response=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{"Content-Type":"application/json"}});
 if(p==="/contact")return response({phones:["+233501234567","+233551836194"]});
 if(!/^Support [a-f0-9]{64}$/.test(op.headers.Authorization))throw Error("missing scoped capability");
 if(p==="/chat"&&op.method==="POST"){chat=chat||{state:"waiting",count:1,messages:[{id:body.id,text:body.text,sender:"customer",at:new Date().toISOString()}]};parent.fixtureSavedChat=chat;if(failOnce){failOnce=false;throw Error("uncertain response");}return response({...chat,pushLinked:!!body.push});}
 if(p==="/chat/push")return response({linked:true});
 if(p==="/chat/push/unlink")return response({linked:false});
 if(p==="/chat")return response(chat||{message:"missing"},chat?200:404);
 if(p==="/chat/message"){chat.state="assigned";chat.messages.push({...body,sender:"customer",at:new Date().toISOString()});chat.count++;return response(chat);}
 throw Error("unexpected fixture request");
};
window.fixtureReply=()=>{chat.state="awaiting_customer";chat.messages.push({id:"a".repeat(32),sender:"support",text:"We can help!",at:new Date().toISOString()});chat.count++;document.dispatchEvent(new Event("visibilitychange"));};
`;
const customer= '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+publicCss+'</style></head><body class="mieza-storefront mieza-shop-storefront"><main><h1>Fixture storefront</h1><div style="height:1200px"></div></main><a href="#" id="floatingCart" class="floating-cart show">View order</a><script>'+fixturePublic+'</script><script>'+await read("js/customer-support.js")+'</script></body></html>';
const adminFixture=String.raw`
window.MIEZA_ADMIN_ISOLATED=true;window.verifyAdminAccess=async()=>({role:"support",mfaEnabled:true});window.logoutAdmin=()=>{};window.confirm=()=>true;
const id="a".repeat(64);
let chat={id,state:"waiting",count:1,assignedToMe:false,revision:0,alert:"disabled",createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),messages:[{id:"b".repeat(32),sender:"customer",text:"<img src=x onerror=alert(1)> Help",at:new Date().toISOString()}]};
window.fixtureSlow=false;window.fixtureRelease=null;
window.fetch=async(url,op={})=>{
 if(op.credentials!=="same-origin"||op.headers.Authorization!=="Bearer cookie-session")throw Error("Missing secure marker");
 const p=url.replace("/api/admin/support",""),body=op.body?JSON.parse(op.body):null,response=d=>new Response(JSON.stringify(d),{headers:{"Content-Type":"application/json"}});
 if(p.startsWith("?view=")){let {messages,...summary}=chat;const result=response({chats:p.slice(6)===chat.state?[summary]:[],smsEnabled:false,lineCount:2,alertLimit:30,owner:false});if(window.fixtureSlow){window.fixtureSlow=false;await new Promise(r=>window.fixtureRelease=r);}return result;}
 if(p.endsWith("/claim")){chat.state="assigned";chat.assignedToMe=true;chat.revision++;}
 else if(p.endsWith("/message")){chat.state="awaiting_customer";chat.messages.push({...body,sender:"support",at:new Date().toISOString()});chat.count++;chat.revision++;}
 else if(p.endsWith("/resolve")){chat.state="resolved";chat.revision++;}
 else if(p.endsWith("/close_no_reply")){chat.state="closed_no_reply";chat.revision++;}
 return response(chat);
};
`;
const admin=(await read("admin-support.html")).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"").replace("</head>","<style>"+await read("css/admin-support.css")+"</style></head>").replace("</body>","<script>"+adminFixture+"</script><script>"+await read("js/admin-support.js")+"</script></body>");
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const out=document.getElementById("result"),sleep=()=>new Promise(r=>setTimeout(r,130)),check=(v,m)=>{if(!v)throw Error(m)};
async function frame(width,path){const f=document.createElement("iframe");f.style.cssText="display:block;border:0;width:"+width+"px;height:790px";const loaded=new Promise(r=>f.onload=r);f.src=path;document.body.append(f);await loaded;await sleep();return f;}
async function test(w){
 sessionStorage.clear();localStorage.clear();localStorage.setItem("mieza_notification_preference","enabled");window.fixtureSavedChat=null;
 let f=await frame(w,"/customer"),d=f.contentDocument,$=id=>d.getElementById(id);
 const launch=$("miezaHelpButton"),cart=$("floatingCart");check(launch.textContent.includes("Need Help?"),"Missing help button");
 check(launch.getBoundingClientRect().bottom<cart.getBoundingClientRect().top,"Help overlaps floating cart");
 launch.click();await sleep();check($("miezaHelpDialog").open,"Chat did not open");
 const r=$("miezaHelpDialog").getBoundingClientRect();check(r.left>=0&&r.right<=w&&r.top>=0,"Chat overflow "+w);
 check($("miezaHelpContacts").querySelector("a").href==="tel:+233501234567","Dynamic phone absent");
 check($("miezaHelpMessages").textContent.includes("Welcome to Mieza"),"Missing welcome");
 $("miezaHelpText").value="<img src=x onerror=alert(1)> hello";$("miezaHelpForm").requestSubmit();await sleep();check($("miezaHelpNotice").textContent.includes("not confirmed"),"Uncertain response falsely confirmed");
 $("miezaHelpForm").requestSubmit();await sleep();check($("miezaHelpState").textContent==="Waiting for support","Waiting state missing");
 const calls=f.contentWindow.fixtureCalls.filter(x=>x.method==="POST");check(calls.length===2&&calls[0].body.id===calls[1].body.id&&calls[0].authorization===calls[1].authorization,"Retry identity changed");check(calls[0].body.push?.keys.auth==="fixture-auth"&&$("miezaHelpPush").textContent.includes("enabled for this chat"),"Opted-in subscription not linked");
 check(!$("miezaHelpMessages").querySelector("img")&&$("miezaHelpMessages").textContent.includes("<img"),"Unsafe chat display");
 const saved=JSON.parse(localStorage.getItem("miezaSupportChat:v2"));check(/^[a-f0-9]{64}$/.test(saved.token)&&!JSON.stringify(saved).includes("hello")&&Object.keys(saved).length===3,"Unsafe remembered chat");
 // Customer closes/navigates away. The fixture retains the server-side chat.
 $("miezaHelpClose").click();f.remove();sessionStorage.clear();
 window.fixtureSavedChat.state="awaiting_customer";window.fixtureSavedChat.messages.push({id:"a".repeat(32),sender:"support",text:"We can help!",at:new Date().toISOString()});window.fixtureSavedChat.count++;
 f=await frame(w,"/customer");d=f.contentDocument;
 check($("miezaHelpButton").textContent.includes("New reply"),"Unread reply on return missing");
 $("miezaHelpButton").click();await sleep();
 check($("miezaHelpMessages").textContent.includes("We can help!")&&$("miezaHelpState").textContent==="Awaiting your reply","Remembered chat missing");
 check(!$("miezaHelpSend").disabled,"Customer cannot reply");
 // Notification click uses only the fixed URL fragment and remembered capability.
 $("miezaHelpClose").click();f.remove();sessionStorage.clear();
 f=await frame(w,"/customer#support-chat");d=f.contentDocument;
 check($("miezaHelpDialog").open&&$("miezaHelpMessages").textContent.includes("We can help!"),"Push deep link did not open the saved conversation");
 $("miezaHelpRemember").click();check(!localStorage.getItem("miezaSupportChat:v2"),"Shared-device preference ignored");await sleep();check(f.contentWindow.fixtureCalls.some(x=>x.p==="/chat/push/unlink"),"Shared-device opt-out did not unlink");

 $("miezaHelpClose").click();await sleep();check(!$("miezaHelpDialog").open,"Chat did not close");f.remove();
 f=await frame(w,"/admin");d=f.contentDocument;$=id=>d.getElementById(id);
 check(!$("supportWorkspace").hidden&&$("supportBack").hidden,"Support-only inbox unavailable");
 check(d.documentElement.scrollWidth<=w+2,"Admin overflow");
 $("supportList").querySelector("button").click();await sleep();check(!$("supportReply").hidden&&$("supportMessages").textContent.includes("Help"),"Claim failed");check(!$("supportMessages").querySelector("img"),"Unsafe admin message");
 const button=$("supportList").querySelector("button");f.contentWindow.fixtureSlow=true;d.dispatchEvent(new Event("visibilitychange"));await sleep();check(f.contentWindow.fixtureRelease&&!button.disabled&&!$("supportReplySend").disabled,"Background refresh locked controls");check($("supportList").querySelector("button")===button,"Poll replaced unchanged button");
 $("supportReplyText").value="We can help";$("supportReply").requestSubmit();await sleep();check($("supportMessages").textContent.includes("We can help")&&$("supportThreadState").textContent==="Awaiting customer","Reply failed while polling");f.contentWindow.fixtureRelease();await sleep();check($("supportThreadState").textContent==="Awaiting customer","Stale poll rolled back reply");
 $("supportCloseNoReply").click();await sleep();check($("supportList").textContent.includes("Open conversation")&&d.querySelector('[data-view="closed_no_reply"]').getAttribute("aria-pressed")==="true","No-response queue missing");
 f.remove();return w+"px: launcher, cart clearance, chat, recovery, push linking, deep link, opt-out, slow poll and closure OK";
}
(async()=>{try{const lines=[];for(const w of [320,390,768,1280])lines.push(await test(w));out.textContent="MIEZA_SUPPORT_CHAT_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_SUPPORT_CHAT_FAIL\n"+e.message;}})();
</script>`;
const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(req.url==="/customer"?customer:req.url==="/admin"?admin:runner);});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-support-layout-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=35000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:90000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_SUPPORT_CHAT_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
