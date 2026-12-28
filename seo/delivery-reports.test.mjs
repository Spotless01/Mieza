import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import R from "../js/admin-delivery-reports.js";

const day=n=>`2026-11-${String(n).padStart(2,"0")}T10:00:00.000Z`;
const base={customerName:"Test customer",customerPhone:"0241234567",vendorName:"Test shop",totalAmount:30,payOnDelivery:false,paymentStatus:"confirmed",customerPhoneVerifiedAt:day(1),createdAt:day(1),items:[]};
const caseOrder=(id,opts={})=>({...base,_id:id,status:"returned_to_vendor",payOnDelivery:true,failedDelivery:{reason:"customer_unavailable",reportedAt:day(1)},failureReview:{decision:"customer_fault",restricted:true,reviewedAt:day(3),note:"Reviewed evidence"},...opts});
const old=caseOrder("case1");
const second=caseOrder("case2",{customerPhone:"233241234567",failureReview:{decision:"customer_fault",restricted:true,reviewedAt:day(5)}});
const prepaid=caseOrder("prepaid",{payOnDelivery:false,customerPhone:"0550000000",failureReview:{decision:"customer_fault",restricted:false,reviewedAt:day(3)}});
const pending=caseOrder("pending",{status:"returning_to_vendor",failureReview:{}});
const lifted=caseOrder("lifted",{customerPhone:"0551111111",failureReview:{decision:"customer_fault",restricted:false,reviewedAt:day(2),restrictionLiftedAt:day(4)}});
const completed=(id,opts={})=>({...base,_id:id,status:"delivered",customerPhone:"+233241234567",createdAt:day(6),deliveredAt:day(7),...opts});
const good=completed("good");
const before=completed("before",{createdAt:day(4),deliveredAt:day(7)});
const notVerified=completed("unverified",{customerPhoneVerifiedAt:null});
const notDelivered=completed("notDelivered",{status:"cancelled"});
const notPaid=completed("notPaid",{paymentStatus:"awaiting_customer_payment"});
const pod=completed("pod",{payOnDelivery:true});
const wrong=completed("wrong",{customerPhone:"+233551111111",vendorPhone:"+233241234567"});
const noDate=completed("noDate",{deliveredAt:null});
const orders=[old,second,prepaid,pending,lifted,good,before,notVerified,notDelivered,notPaid,pod,wrong,noDate];

test("all-time reports include returned, returning, failed and reviewed records; filters do not lose lifted history",()=>{
 const s=R.summarize([...orders,{...base,_id:"legacy",status:"delivery_failed"}]);
 assert.equal(s.reports.length,6);assert.equal(s.returned,4);assert.equal(s.pending,2);
 assert.deepEqual(R.filterReports(s.reports,{status:"returning_to_vendor"}).map(x=>x._id),["pending"]);
 assert.deepEqual(R.filterReports(s.reports,{restriction:"lifted"}).map(x=>x._id),["lifted"]);
 assert.deepEqual(R.filterReports(s.reports,{review:"customer_fault",restriction:"none"}).map(x=>x._id),["prepaid"]);
 assert.equal(R.filterReports(s.reports,{search:"00233241234567",restriction:"active"}).length,2);
 assert.ok(R.matchesStatus({status:"delivery_failed"},"reported"));
});
test("restrictions group by normalized phone and only verified confirmed delivered Pay Now orders placed after latest review count",()=>{
 const s=R.summarize(orders);assert.equal(s.customers.length,1);
 const g=s.customers[0];
 assert.equal(g.phone,"+233241234567");assert.equal(g.activeCases.length,2);assert.equal(g.since,Date.parse(day(5)));
 assert.deepEqual(g.subsequent.map(x=>x._id),["good"]);
 assert.ok(R.customerMatches(g,"024 123 4567"));assert.equal(R.customerMatches(g,"0551111111"),false);
 assert.ok(!g.orders.some(o=>o._id==="wrong"));
 assert.equal(R.summarize([caseOrder("bad",{customerPhone:"invalid"})]).invalidRestrictions,1);
 assert.equal(R.summarize([caseOrder("undated",{failureReview:{restricted:true}}),good]).customers[0].since,null);
});
test("lifted cases retain reports but disappear from active customer list",()=>{
 const updated=orders.map(o=>R.active(o)?{...o,failureReview:{...o.failureReview,restricted:false,restrictionLiftedAt:day(8)}}:o);
 const s=R.summarize(updated);assert.equal(s.customers.length,0);assert.equal(s.reports.length,5);
 assert.equal(R.filterReports(s.reports,{restriction:"lifted"}).length,3);
});

const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
function fixture(role="owner"){
 const nodes=new Map();
 function node(id){
  if(!nodes.has(id))nodes.set(id,{id,value:id.endsWith("Filter")?"all":"",innerHTML:"",textContent:"",hidden:false,disabled:false,childElementCount:0,attrs:{},setAttribute(k,v){this.attrs[k]=v;},replaceChildren(){this.innerHTML="";},querySelectorAll(){return[];},scrollIntoView(){this.scrolled=true;}});
  return nodes.get(id);
 }
 const calls=[];let supplied=structuredClone(orders);
 const ctx={window:{MiezaDeliveryReports:R,showAdminSectionFor:x=>calls.push(["navigation",x.id])},document:{getElementById:node,addEventListener(){},querySelectorAll(){return[];}},sessionStorage:{getItem:()=>"test"},localStorage:{getItem:()=>"test"},console,alert:msg=>calls.push(["alert",msg]),confirm:msg=>{calls.push(["confirm",msg]);return true;},fetch:async(url,options)=>{
   calls.push(["fetch",url,options]);
   if(url.endsWith("/api/admin/orders"))return {ok:true,json:async()=>structuredClone(supplied)};
   if(url.includes("/lift-restriction/")){supplied=supplied.map(o=>R.active(o)?{...o,failureReview:{...o.failureReview,restricted:false,restrictionLiftedAt:day(8)}}:o);return {ok:true,json:async()=>({message:"Restriction lifted"})};}
   throw Error("Unexpected request");
 }};
 vm.createContext(ctx);
 vm.runInContext(read("js/admin-dashboard.js").replace("initializeAdminDashboard();",""),ctx);
 vm.runInContext(`isOwner=${role==="owner"};isCofounder=${role==="cofounder"};isStaff=${role==="staff"};`,ctx);
 return {node,calls,run:s=>vm.runInContext(s,ctx)};
}
test("dashboard refreshes report lists, preserves order filters, searches exact customer identity and rechecks after manual lift",async()=>{
 const f=fixture();
 f.node("orderStatusFilter").value="returned_to_vendor";
 await f.run("loadOrders()");
 assert.match(f.node("ordersTable").innerHTML,/admin-order-case1/);
 assert.doesNotMatch(f.node("ordersTable").innerHTML,/admin-order-good/);
 assert.match(f.node("deliveryReportList").innerHTML,/prepaid/);
 assert.match(f.node("deliveryReportList").innerHTML,/Restriction lifted/);
 assert.match(f.node("deliveryReportList").innerHTML,/Pay Now orders do not trigger/);
 f.run("setDeliveryReportView('customers')");
 assert.match(f.node("deliveryReportList").innerHTML,/Lift restrictions/);
 assert.match(f.node("deliveryReportList").innerHTML,/data-report-value="good"/);
 assert.doesNotMatch(f.node("deliveryReportList").innerHTML,/data-report-value="before"/);
 f.run("showCustomerOrderHistory('0241234567')");
 assert.equal(f.node("orderStatusFilter").value,"all");assert.equal(f.node("orderDateFilter").value,"all");
 assert.match(f.node("ordersTable").innerHTML,/admin-order-good/);
 assert.doesNotMatch(f.node("ordersTable").innerHTML,/admin-order-wrong/);
 await f.run("liftPodRestriction('case2')");
 assert.ok(f.calls.some(c=>c[0]==="fetch"&&c[1].endsWith("/lift-restriction/case2")&&c[2].method==="PUT"));
 assert.match(f.node("deliveryReportList").innerHTML,/No active restricted/);
 f.run("setDeliveryReportView('cases')");
 assert.match(f.node("deliveryReportList").innerHTML,/Restriction lifted/);
 assert.match(f.node("deliveryReportList").innerHTML,/Reviewed evidence/);
});
test("staff can see reports but cannot review or lift; unsafe values are escaped",async()=>{
 const f=fixture("staff");await f.run("loadOrders()");
 assert.doesNotMatch(f.node("deliveryReportList").innerHTML,/Save incident review|Lift Pay on Delivery restrictions/);
 f.run("setDeliveryReportView('customers')");
 assert.doesNotMatch(f.node("deliveryReportList").innerHTML,/Lift restrictions/);
 await f.run("liftPodRestriction('case2')");
 assert.ok(!f.calls.some(c=>c[0]==="fetch"&&c[1].includes("/lift-restriction/")));
 const markup=f.run('renderIncident({status:"delivery_failed",failedDelivery:{reason:"<img src=x onerror=alert(1)>",note:"<script>bad</script>"}})');
 assert.doesNotMatch(markup,/<img|<script>/);
});
test("markup makes reports a real workspace and supports every returned/failed status in Orders",()=>{
 const html=read("admin-dashboard.html"),workspace=read("js/admin-workspace.js");
 assert.match(html,/data-admin-section="reports"/);assert.match(workspace,/reports:\['#deliveryReportsSection'\]/);
 const status=html.match(/<select id="orderStatusFilter"[\s\S]*?<\/select>/)[0];
 for(const value of ["reported","returning_to_vendor","returned_to_vendor","delivery_failed"])assert.ok(status.includes('value="'+value+'"'));
 assert.ok(html.indexOf('src="js/admin-delivery-reports.js')<html.indexOf('src="js/admin-dashboard.js'));
});
