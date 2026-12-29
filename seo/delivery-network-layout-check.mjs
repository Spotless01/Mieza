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
const css=(await Promise.all(["admin-delivery-partners","admin-delivery-network"].map(n=>fs.readFile(path.join(ROOT,"css",n+".css"),"utf8")))).join("\n");
const js=await fs.readFile(path.join(ROOT,"js/admin-delivery-network.js"),"utf8");
const fixture=String.raw`
window.MIEZA_ADMIN_ISOLATED=true;
window.verifyAdminAccess=async()=>({role:"owner",mfaEnabled:true});
window.confirm=()=>true;
const route={origin:"Obuasi",destination:"Obuasi",service:"food",feePesewas:800,etaMin:20,etaMax:45};
const providers=[
 {id:"dawurobo",name:"Dawurobo",mode:"dawurobo_sandbox",builtin:true,revision:1,planningEnabled:true,routes:[{...route,feePesewas:700}]},
 {id:"mieza-riders",name:"Mieza Riders",mode:"internal",builtin:true,revision:1,planningEnabled:true,routes:[route]}
];
let trials=[];
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
const cand=p=>({partnerId:p.id,name:p.name,mode:p.mode,profileRevision:p.revision,...p.routes[0]});
window.fetch=async(url,options={})=>{
 if(options.credentials!=="same-origin"||options.headers.Authorization!=="Bearer cookie-session")throw Error("Missing secure transport marker");
 const p=url.replace("/api/admin/delivery-network",""), b=options.body?JSON.parse(options.body):{};
 if(p==="")return response({providers,trials,metrics:[],liveDispatch:false});
 if(p==="/providers"){providers.push({...b,id:"p-"+"1".repeat(32),revision:1,builtin:false});return response({provider:providers.at(-1)},201);}
 if(p.startsWith("/providers/")){const x=providers.find(x=>x.id===p.split("/").at(-1));Object.assign(x,b,{revision:x.revision+1});return response({provider:x});}
 if(p==="/compare")return response({candidates:providers.filter(p=>p.planningEnabled&&p.routes.length).map(cand),incomplete:[],recommended:"dawurobo"});
 if(p==="/trials"){const t={id:"trial-"+b.requestId.replace(/-/g,""),state:"pending",route:b.route,revision:1,attempts:[{...cand(providers[0]),outcome:"pending"}]};trials=[t];return response({trial:t});}
 if(p.endsWith("/action")){const t=trials[0];if(b.action==="fallback"){t.attempts.push({...cand(providers[1]),outcome:"pending"});t.state="pending";}else{t.state=b.action;t.attempts.at(-1).outcome=b.action;}t.revision++;return response({trial:t});}
 throw Error("Unexpected fixture request");
};
`;
const html=(await fs.readFile(path.join(ROOT,"admin-delivery-network.html"),"utf8")).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"").replace("</head>","<style>"+css+"</style></head>").replace("</body>","<script>"+fixture+"</script><script>"+js+"</script></body>");
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const out=document.getElementById("result"), sleep=()=>new Promise(r=>setTimeout(r,120)), check=(v,m)=>{if(!v)throw Error(m)};
async function test(width){
 sessionStorage.clear();const f=document.createElement("iframe");f.style.cssText="display:block;border:0;width:"+width+"px;height:820px";
 const loaded=new Promise(r=>f.onload=r);f.src="/admin-delivery-network.html";document.body.appendChild(f);await loaded;await sleep();
 const d=f.contentDocument,$=id=>d.getElementById(id),overflow=()=>check(d.documentElement.scrollWidth<=width+2,"Overflow at "+width);
 const find=(selector,label)=>[...d.querySelectorAll(selector)].find(x=>x.textContent===label);
 const action=async el=>{check(el&&!el.disabled,"Control unavailable");el.click();await sleep();};
 const submit=async node=>{node.requestSubmit();await sleep();};
 check(!$("networkWorkspace").hidden&&$("partnerCount").textContent==="2","Directory not visible");overflow();
 await action($("addPartner"));check(!$("partnerEditor").hidden&&$("partnerEnabled").disabled,"New partner gate not disabled");$("partnerName").value="Fixture Courier";
 await action($("addCoverage"));const row=$("coverageRows").firstElementChild;for(const [k,v] of Object.entries({origin:"Obuasi",destination:"Obuasi",service:"food",fee:"9",etaMin:"20",etaMax:"55"}))row.querySelector('[data-field="'+k+'"]').value=v;
 overflow();await submit($("partnerEditor"));check($("partnerCount").textContent==="3","New partner not saved");
 const card=[...d.querySelectorAll(".partner-card")].find(c=>c.textContent.includes("Fixture Courier"));await action(card.querySelector("button"));
 check(!$("partnerEnabled").checked&&!$("partnerEnabled").disabled,"Enable step unavailable");$("partnerEnabled").checked=true;await submit($("partnerEditor"));check($("enabledCount").textContent==="3","Enable planning not saved");
 await action(d.querySelector('[data-tab="planner"]'));$("planOrigin").value="Obuasi";$("planDestination").value="Obuasi";await submit($("plannerForm"));
 check(!$("comparison").hidden&&$("candidateList").children.length===3&&$("selectPartner").options.length===4,"Comparison missing");overflow();
 await action($("createTrial"));check(!$("network-results").hidden&&$("trialCount").textContent==="1","Simulation not created");
 await action(find(".trial-card button","Record simulated failure"));check($("trialList").textContent.includes("Simulated failure"),"Failure missing");
 await action(find(".trial-card button","Simulate next eligible fallback"));check($("trialList").textContent.includes("Mieza Riders")&&$("trialList").textContent.includes("Pending simulation"),"Fallback missing");
 await action(find(".trial-card button","Record simulated success"));check($("trialList").textContent.includes("Simulated success")&&!d.querySelector(".trial-card button"),"Completed simulation still actionable");overflow();
 check(d.querySelector(".notice").textContent.includes("Live dispatch locked"),"Live lock missing");
 f.remove();return width+"px: directory, disabled onboarding, coverage, comparison, simulation and fallback OK";
}
(async()=>{try{let lines=[];for(const w of [320,390,768,1280])lines.push(await test(w));out.textContent="MIEZA_DELIVERY_NETWORK_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_DELIVERY_NETWORK_FAIL\n"+e.message;}})();
</script>`;
const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html; charset=utf-8");res.end(req.url.startsWith("/admin-delivery-network")?html:runner);});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-delivery-network-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--no-sandbox","--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=35000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:90000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_DELIVERY_NETWORK_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
