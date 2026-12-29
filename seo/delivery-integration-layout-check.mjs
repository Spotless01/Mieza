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
const css=(await Promise.all(["admin-delivery-partners","admin-delivery-network","admin-delivery-integration"].map(n=>fs.readFile(path.join(ROOT,"css",n+".css"),"utf8")))).join("\n");
const js=await fs.readFile(path.join(ROOT,"js/admin-delivery-integration.js"),"utf8");
const fixture=String.raw`
window.MIEZA_ADMIN_ISOLATED=true;window.verifyAdminAccess=async()=>({role:"owner",mfaEnabled:true});window.confirm=()=>true;
const checks={coverage:false,commercialTerms:false,dataProtection:false,exceptions:false,settlement:false,providerSandbox:false};
const vault={source:"encrypted_vault",vaultEnabled:true,keyReady:true,recordExists:false,revision:0,requestedEnabled:false,configured:false,webhookConfigured:false,sandboxEnabled:false,serverGate:true,replacementAllowed:true,liveDispatch:false};
const evidence={health:null,webhook:null,confirmed:0,read:0,cancelConfirmed:0,unconfirmed:0,total:3};
const partners=[{id:"dawurobo",name:"Dawurobo",mode:"dawurobo_sandbox",routeCount:0,review:{revision:0,checks,completed:0,total:6}},{id:"p-"+"a".repeat(32),name:"Fixture Courier",mode:"manual",routeCount:0,review:{revision:0,checks:{...checks},completed:0,total:6}}];
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
window.fixtureCalls=[];
window.fetch=async(url,op={})=>{
 if(op.credentials!=="same-origin"||op.headers.Authorization!=="Bearer cookie-session")throw Error("Missing secure request marker");
 const p=url.replace("/api/admin/delivery-integration",""),b=op.body?JSON.parse(op.body):{};
 fixtureCalls.push({path:p,method:op.method,cleared:[...document.querySelectorAll("#credentialForm input[type=password],#enableForm input[type=password]")].every(x=>x.value==="")});
 if(p==="")return response({vault,evidence,partners,liveDispatch:false});
 if(p==="/dawurobo/credentials"){
  if(b.credentials?.apiKey!=="pk_staging_fixture_only"||b.password!=="fixture-password"||b.code!=="123456")return response({message:"Fixture invalid"},400);
  Object.assign(vault,{recordExists:true,revision:1,configured:true,webhookConfigured:true,requestedEnabled:false,sandboxEnabled:false});return response({vault});
 }
 if(p==="/dawurobo/enable"){
  if(b.code!=="123457")return response({message:"Fresh code needed"},401);
  Object.assign(vault,{revision:2,requestedEnabled:true,sandboxEnabled:true,replacementAllowed:false});return response({vault});
 }
 if(p==="/dawurobo/pause"){Object.assign(vault,{revision:3,requestedEnabled:false,sandboxEnabled:false,replacementAllowed:false});return response({vault});}
 if(url==="/api/admin/delivery-partners/health"){evidence.health={ok:true,checkedAt:new Date().toISOString()};return response({ok:true});}
 if(p.includes("/checklist")){const partner=partners.find(x=>p.includes(x.id));partner.review={checks:b.checks,revision:1,total:6,completed:Object.values(b.checks).filter(Boolean).length};return response({review:partner.review});}
 throw Error("Unexpected fixture request");
};
`;
const html=(await fs.readFile(path.join(ROOT,"admin-delivery-integration.html"),"utf8")).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"").replace("</head>","<style>"+css+"</style></head>").replace("</body>","<script>"+fixture+"</script><script>"+js+"</script></body>");
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const out=document.getElementById("result"), sleep=()=>new Promise(r=>setTimeout(r,140)), check=(v,m)=>{if(!v)throw Error(m)};
async function test(width){
 sessionStorage.clear();localStorage.clear();
 const f=document.createElement("iframe");f.style.cssText="display:block;border:0;width:"+width+"px;height:820px";
 const loaded=new Promise(r=>f.onload=r);f.src="/admin-delivery-integration.html";document.body.appendChild(f);await loaded;await sleep();
 const d=f.contentDocument,$=id=>d.getElementById(id),overflow=()=>check(d.documentElement.scrollWidth<=width+2,"Overflow at "+width);
 const click=async el=>{check(el&&!el.disabled,"Control unavailable: "+el?.id);el.click();await sleep();};
 const submit=async form=>{form.requestSubmit();await sleep();};
 check(!$("integrationWorkspace").hidden&&$("openEnable").disabled&&$("testHealth").disabled,"Initial disabled staging gate missing");overflow();
 await click($("openCredentials"));check(!$("credentialForm").hidden&&$("stagingKey").type==="password","Write-only form missing");
 for(const [id,val] of Object.entries({stagingKey:"pk_staging_fixture_only",signingSecret:"sk_fixture_signing_secret",webhookSecret:"fixture-webhook-secret-only",credentialPassword:"fixture-password",credentialCode:"123456"}))$(id).value=val;
 overflow();await submit($("credentialForm"));
 check($("credentialForm").hidden&&$("credentialState").textContent.includes("Configured")&&$("testHealth").disabled,"Save did not leave sandbox paused");
 check(f.contentWindow.fixtureCalls.find(x=>x.path==="/dawurobo/credentials").cleared,"Secrets retained during submit");
 await click($("openEnable"));$("enablePassword").value="fixture-password";$("enableCode").value="123457";await submit($("enableForm"));
 check(!$("testHealth").disabled&&!$("pauseSandbox").disabled&&$("openCredentials").disabled,"Enable staging state missing");
 await click($("testHealth"));check($("healthState").textContent.includes("Successful"),"Connection evidence missing");
 await click($("pauseSandbox"));check($("testHealth").disabled&&$("pauseSandbox").disabled,"Pause gate not enforced");
 $("reviewPartner").value="p-"+"a".repeat(32);$("reviewPartner").dispatchEvent(new Event("change"));
 check($("futureAdapter").textContent.includes("No reviewed API adapter"),"Future partner gate missing");
 $("reviewChecks").querySelector("input").checked=true;await submit($("reviewForm"));
 check($("reviewSummary").textContent.includes("1 / 6"),"Review not saved");overflow();
 check(![...d.querySelectorAll("input[type=password]")].some(x=>x.value),"Secret fields not cleared");
 check(!JSON.stringify(sessionStorage).includes("fixture-password")&&!JSON.stringify(localStorage).includes("fixture-only"),"Secrets persisted");
 check(d.querySelector(".notice").textContent.includes("Live dispatch locked"),"Live lock missing");
 f.remove();return width+"px: write-only credentials, enable/pause, connection status and onboarding review OK";
}
(async()=>{try{let lines=[];for(const w of [320,390,768,1280])lines.push(await test(w));out.textContent="MIEZA_DELIVERY_INTEGRATION_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_DELIVERY_INTEGRATION_FAIL\n"+e.message;}})();
</script>`;
const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(req.url.startsWith("/admin-delivery-integration")?html:runner);});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-delivery-integration-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=35000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:90000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_DELIVERY_INTEGRATION_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
