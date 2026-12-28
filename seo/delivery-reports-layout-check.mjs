// Real dashboard HTML and styles, with entirely simulated orders and API calls.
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
const scripts=await Promise.all(["admin-delivery-reports","admin-dashboard","admin-workspace"].map(n=>fs.readFile(path.join(ROOT,"js",n+".js"),"utf8")));
scripts[1]=scripts[1].replace("initializeAdminDashboard();","isOwner=true;window.reportReady=loadOrders();");
const bootstrap=String.raw`
 sessionStorage.setItem("adminToken","fixture-token");
 document.getElementById("adminBusinessStats").style.visibility="visible";
 window.alert=()=>{};
 window.confirm=()=>true;
 const base={customerName:"Fixture customer",customerPhone:"0241234567",vendorName:"Fixture shop",totalAmount:50,items:[],paymentStatus:"confirmed",customerPhoneVerifiedAt:"2026-10-01",createdAt:"2026-10-01",payOnDelivery:false};
 let sample=[
  {...base,_id:"case1",status:"returned_to_vendor",payOnDelivery:true,failedDelivery:{reason:"customer_unavailable",reportedAt:"2026-10-02",note:"Fixture report"},failureReview:{decision:"customer_fault",restricted:true,reviewedAt:"2026-10-03",note:"Fixture reviewed"}},
  {...base,_id:"case2",status:"delivery_failed",payOnDelivery:false,failedDelivery:{reason:"other",reportedAt:"2026-10-02"}},
  {...base,_id:"good",status:"delivered",customerPhone:"+233241234567",createdAt:"2026-10-04",deliveredAt:"2026-10-05"},
  {...base,_id:"other",status:"delivered",customerPhone:"+233551111111",vendorPhone:"+233241234567",createdAt:"2026-10-04",deliveredAt:"2026-10-05"}
 ];
 window.mockCalls=[];
 window.fetch=async(url,options={})=>{
  mockCalls.push(url);
  if(url.endsWith("/api/admin/orders"))return new Response(JSON.stringify(sample));
  if(url.endsWith("/lift-restriction/case1")){sample[0].failureReview.restricted=false;sample[0].failureReview.restrictionLiftedAt="2026-10-06";return new Response(JSON.stringify({message:"Lifted"}));}
  throw Error("Unexpected fixture request");
 };
`;
html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link\b[^>]*>/gi,"")
 .replace("</head>",'<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'"><style>'+css.join("\n")+'</style></head>')
 .replace("</body>","<script>"+bootstrap+"</script>"+scripts.map(s=>"<script>"+s+"</script>").join("")+"</body>");
const runner=String.raw`<!doctype html><meta charset="utf-8"><pre id="result">PENDING</pre><script>
const out=document.getElementById("result"),check=(v,m)=>{if(!v)throw Error(m);};
const pause=()=>new Promise(r=>setTimeout(r,160));
async function testWidth(width){
 const f=document.createElement("iframe");f.style.cssText="display:block;border:0;width:"+width+"px;height:720px";
 const loaded=new Promise(r=>f.onload=r);f.src="/fixture";document.body.append(f);await loaded;
 const w=f.contentWindow,d=f.contentDocument,$=id=>d.getElementById(id),nav=name=>d.querySelector('[data-admin-section="'+name+'"]');
 await w.reportReady;
 const hostile='<b data-fixture-injection="yes">Fixture markup</b>';
 w.renderShops([{_id:"aaaaaaaaaaaaaaaaaaaaaaaa",shopName:hostile,ownerName:hostile,isApproved:false,isActive:true}]);
 const shops=$( "shopsTable" );
 check(!shops.querySelector("[data-fixture-injection]") && shops.textContent.includes(hostile),"Vendor text was interpreted as markup");
 nav("reports").click();await pause();
 const section=$("deliveryReportsSection"),list=$("deliveryReportList");
 check(w.getComputedStyle(section).display!=="none","Reports workspace hidden");
 check(list.querySelectorAll(".report-card").length===2,"All-time reports missing");
 check(section.getBoundingClientRect().right<=d.documentElement.clientWidth+1,"Reports overflow viewport");
 check(section.scrollWidth<=section.clientWidth+2,"Report content overflow");
 $("reportStatusFilter").value="returned_to_vendor";$("reportStatusFilter").dispatchEvent(new w.Event("change"));
 check(list.querySelectorAll(".report-card").length===1,"Returned filter failed");
 $("reportCustomersTab").click();await pause();
 check(list.querySelectorAll(".report-card").length===1,"Restricted customer grouping");
 check(list.textContent.includes("Pay Now successes since restriction"),"Missing recovery history");
 check(list.querySelector('[data-report-value="good"]'),"Successful order missing");
 check(!list.querySelector('[data-report-value="other"]'),"Other customer's order included");
 check(section.scrollWidth<=section.clientWidth+2,"Restricted customer content overflow");
 list.querySelector('[data-report-action="phone"]').click();await pause();
 check(nav("orders").getAttribute("aria-pressed")==="true","Customer history did not navigate to orders");
 check($("orderDateFilter").value==="all","Customer history not all-time");
 check($("admin-order-good")&&!$("admin-order-other"),"Exact customer history not isolated");
 $("orderStatusFilter").value="returned_to_vendor";$("orderStatusFilter").dispatchEvent(new w.Event("change"));
 check($("admin-order-case1")&&!$("admin-order-good"),"Returned Orders filter failed");
 nav("reports").click();await pause();
 list.querySelector('[data-report-action="lift"]').click();await pause();
 check(w.mockCalls.some(u=>u.endsWith("/lift-restriction/case1")),"Lift action not issued");
 check(list.textContent.includes("No active restricted"),"Active group remained after lift");
 $("reportCasesTab").click();$("reportStatusFilter").value="all";$("reportRestrictionFilter").value="lifted";$("reportRestrictionFilter").dispatchEvent(new w.Event("change"));
 check(list.querySelectorAll(".report-card").length===1&&list.textContent.includes("Restriction lifted"),"Lifted report history disappeared");
 f.remove();return width+"px: reports, filters, recovery history, navigation and mocked lift OK";
}
(async()=>{try{const lines=[];for(const width of [320,390,768,1280])lines.push(await testWidth(width));out.textContent="MIEZA_DELIVERY_REPORTS_PASS\n"+lines.join("\n");}catch(e){out.textContent="MIEZA_DELIVERY_REPORTS_FAIL\n"+e.message;}})();
</script>`;
const server=http.createServer((req,res)=>{res.setHeader("Content-Type","text/html;charset=utf-8");if(req.url==="/fixture")res.end(html);else if(req.url==="/")res.end(runner);else{res.statusCode=404;res.end();}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-delivery-reports-"));
try{
 const {stdout}=await promisify(execFile)(browser,["--headless=new","--disable-gpu","--disable-background-networking","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=24000","--dump-dom","http://127.0.0.1:"+server.address().port+"/"],{timeout:60000,maxBuffer:4*1024*1024});
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);if(!result.startsWith("MIEZA_DELIVERY_REPORTS_PASS"))process.exitCode=1;
}finally{server.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
