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
const css=await fs.readFile(path.join(ROOT,"css/admin-security.css"),"utf8");
const mock=String.raw`
 window.MIEZA_ADMIN_ISOLATED=true;
 const fixtureProfile={id:"aaaaaaaaaaaaaaaaaaaaaaaa",name:"Fixture",role:"owner",mfaEnabled:true};
 window.verifyAdminAccess=async()=>fixtureProfile;
 window.logoutAdmin=()=>{};
 window.fixtureCalls=[];
 let enabled=false;
 const response=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{"Content-Type":"application/json"}});
 window.fetch=async(url,options={})=>{
   const body=options.body?JSON.parse(options.body):{};
   fixtureCalls.push({url,body,headers:options.headers});
   if(url.endsWith("/login"))return response({mfaRequired:true,challenge:"c".repeat(64),expiresInSeconds:300});
   if(url.endsWith("/login/mfa"))return body.code==="123456"?response({cookieSession:true,admin:fixtureProfile}):response({message:"Invalid or already used code"},401);
   if(url.endsWith("/mfa/status"))return response({enabled,configured:true,required:enabled,cookieSession:true,recoveryRemaining:8,absoluteMinutes:240,idleMinutes:30});
   if(url.endsWith("/mfa/setup"))return response({secret:"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",account:"fixture@example.invalid",uri:"otpauth://totp/Mieza:fixture?secret=ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"});
   if(url.endsWith("/mfa/confirm")){enabled=true;return response({cookieSession:true,admin:fixtureProfile,recoveryCodes:Array.from({length:8},(_,n)=>"AAAA-BBBB-CCCC-DDDD-EEE"+n)});}
   throw Error("Unexpected fixture request "+url);
 };
`;
async function page(name){
 const html=await fs.readFile(path.join(ROOT,name+".html"),"utf8"),js=await fs.readFile(path.join(ROOT,"js",name+".js"),"utf8");
 return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"")
 .replace("</head>","<style>"+css+"</style></head>")
 .replace("</body>","<script>"+mock+"</script><script>"+js+"</script></body>");
}
const login=await page("admin-login"),security=await page("admin-security");
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
 const out=document.getElementById("result");
 const check=(v,m)=>{if(!v)throw Error(m)},pause=()=>new Promise(r=>setTimeout(r,160));
 async function frame(url,width){
   const f=document.createElement("iframe");f.style.cssText="display:block;border:0;width:"+width+"px;height:820px";
   const loaded=new Promise(r=>f.onload=r);f.src=url;document.body.appendChild(f);await loaded;await pause();return f;
 }
 function noOverflow(d,width){check(d.documentElement.scrollWidth<=width+2,"Horizontal overflow at "+width);}
 async function testWidth(width){
   sessionStorage.clear();localStorage.clear();
   const f=await frame("/admin-login.html",width),d=f.contentDocument,$=id=>d.getElementById(id);
   noOverflow(d,width);check($("factorForm").hidden,"Factor visible before password");
   $("email").value="fixture@example.invalid";$("password").value="fixture-password-long";$("adminLoginBtn").click();await pause();
   check(!$("factorForm").hidden&&$("passwordForm").hidden,"Factor prompt missing");
   check($("password").value===""&&!sessionStorage.getItem("adminToken"),"Password or premature session retained");noOverflow(d,width);
   $("factorCode").value="000000";$("factorSubmit").click();await pause();
   check($("loginStatus").textContent.includes("Invalid"),"Error not displayed");check(!sessionStorage.getItem("adminToken"),"Invalid factor authenticated");
   $("factorCode").value="123456";const navigated=new Promise(r=>f.onload=r);$("factorSubmit").click();await navigated;await pause();
   check(f.contentWindow.location.pathname==="/admin-dashboard.html","Did not navigate to dashboard");
   check(sessionStorage.getItem("adminToken")==="cookie-session","Missing cookie marker");
   f.remove();
   const s=await frame("/admin-security.html",width),sd=s.contentDocument,el=id=>sd.getElementById(id);
   noOverflow(sd,width);check(el("mfaState").textContent==="Not enabled","Wrong initial state");
   el("setupPassword").value="fixture-password-long";el("setupButton").click();await pause();
   check(!el("setupInstructions").hidden&&el("setupKey").textContent.length===32,"Setup instructions missing");
   check(el("setupPassword").value==="","Password retained");noOverflow(sd,width);
   el("setupCode").value="123456";el("confirmForm").querySelector("button").click();await pause();await pause();
   check(el("mfaState").textContent==="Enabled","Enabled state missing");
   check(el("setupKey").textContent===""&&el("setupInstructions").hidden,"Setup key still visible");
   check(el("recoveryCodes").children.length===8&&!el("newRecovery").hidden,"Recovery codes missing");
   check(el("disableMfa").hidden,"Mandatory MFA disable button visible");noOverflow(sd,width);
   el("dismissRecovery").click();check(el("newRecovery").hidden&&el("recoveryCodes").children.length===0,"Recovery codes retained");
   check(!JSON.stringify(sessionStorage).includes("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567")&&!JSON.stringify(localStorage).includes("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"),"Setup key stored in browser storage");
   s.remove();return width+"px: sign-in, second factor, setup, recovery codes and cookie marker OK";
 }
 (async()=>{try{let lines=[];for(const width of [320,390,768,1280])lines.push(await testWidth(width));out.textContent="MIEZA_ADMIN_SECURITY_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_ADMIN_SECURITY_FAIL\n"+e.message;}})();
 </script>`;
const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(req.url.startsWith("/admin-login")?login:req.url.startsWith("/admin-security")?security:req.url.startsWith("/admin-dashboard")?"<!doctype html><title>Fixture dashboard</title>":runner);});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-admin-security-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=30000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:90000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_ADMIN_SECURITY_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
