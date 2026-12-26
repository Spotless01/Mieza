/* Read-only report and phone history calculations for the authenticated admin dashboard.
   Restriction enforcement and lifting remain on the existing backend. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.MiezaDeliveryReports=api;
})(typeof window!=="undefined"?window:globalThis,function(){
  "use strict";
  const failed=new Set(["returning_to_vendor","returned_to_vendor","delivery_failed"]);
  function normalizePhone(value){
    const number=String(value||"").trim().replace(/[\s()-]/g,"").replace(/^(?:\+233|233|00233|0)/,"");
    return /^[235]\d{8}$/.test(number)?"+233"+number:null;
  }
  const timestamp=value=>{if(!value)return null;const n=new Date(value).getTime();return Number.isFinite(n)?n:null;};
  const isReport=o=>failed.has(o.status)||!!o.failedDelivery?.reason||!!o.failedDelivery?.reportedAt||!!o.failureReview?.decision||o.failureReview?.restricted===true;
  const active=o=>o.failureReview?.restricted===true;
  const reviewed=o=>!!o.failureReview?.decision;
  const lifted=o=>!active(o)&&!!o.failureReview?.restrictionLiftedAt;
  const reportTime=o=>timestamp(o.failedDelivery?.reportedAt)??timestamp(o.createdAt)??0;
  const newest=(a,b)=>reportTime(b)-reportTime(a);
  function matchesSearch(o,query){
    const s=String(query||"").trim().toLowerCase();
    if(!s)return true;
    const normalized=normalizePhone(s);
    if(normalized)return [o.customerPhone,o.vendorPhone].some(p=>normalizePhone(p)===normalized);
    return [o._id,o.customerName,o.customerPhone,o.vendorName,o.vendorPhone].some(v=>String(v||"").toLowerCase().includes(s));
  }
  function matchesStatus(o,status){
    if(status==="all")return true;
    if(status==="reported")return isReport(o);
    return o.status===status;
  }
  function summarize(orders){
    const reports=orders.filter(isReport).sort(newest);
    const groups=new Map();
    let invalidRestrictions=0;
    for(const order of reports.filter(active)){
      const phone=normalizePhone(order.customerPhone);
      if(!phone){invalidRestrictions++;continue;}
      if(!groups.has(phone))groups.set(phone,{phone,activeCases:[],orders:[]});
      groups.get(phone).activeCases.push(order);
    }
    for(const order of orders){
      const group=groups.get(normalizePhone(order.customerPhone));
      if(group)group.orders.push(order);
    }
    const customers=[...groups.values()].map(g=>{
      g.activeCases.sort((a,b)=>(timestamp(b.failureReview?.reviewedAt)??0)-(timestamp(a.failureReview?.reviewedAt)??0));
      const known=g.activeCases.map(o=>timestamp(o.failureReview?.reviewedAt));
      const since=known.every(n=>n!==null)?Math.max(...known):null;
      const paid=g.orders.filter(o=>o.status==="delivered"&&o.paymentStatus==="confirmed"&&o.payOnDelivery===false&&!!timestamp(o.customerPhoneVerifiedAt));
      const subsequent=since===null?[]:paid.filter(o=>{
        const created=timestamp(o.createdAt),delivered=timestamp(o.deliveredAt);
        return created!==null&&delivered!==null&&created>since&&delivered>=created;
      }).sort((a,b)=>timestamp(b.deliveredAt)-timestamp(a.deliveredAt));
      return {...g,name:g.activeCases[0].customerName||"Customer",since,paid,subsequent,reportCount:g.orders.filter(isReport).length};
    }).sort((a,b)=>(b.since??0)-(a.since??0));
    return {reports,customers,invalidRestrictions,pending:reports.filter(o=>!reviewed(o)).length,returned:reports.filter(o=>o.status==="returned_to_vendor").length};
  }
  function filterReports(reports,{search="",status="all",review="all",restriction="all"}={}){
    return reports.filter(o=>matchesSearch(o,search)&&matchesStatus(o,status)
      &&(review==="all"||(review==="pending"?!reviewed(o):o.failureReview?.decision===review))
      &&(restriction==="all"||(restriction==="active"?active(o):restriction==="lifted"?lifted(o):!active(o)&&!lifted(o))));
  }
  function customerMatches(g,query){
    const s=String(query||"").trim();
    if(!s)return true;
    const number=normalizePhone(s);
    if(number)return number===g.phone;
    return g.phone.includes(s)||g.orders.some(o=>matchesSearch(o,s));
  }
  return {failed,normalizePhone,isReport,active,reviewed,lifted,matchesSearch,matchesStatus,summarize,filterReports,customerMatches};
});
