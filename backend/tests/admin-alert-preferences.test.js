"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const Admin=require("../models/Admin"),Subscription=require("../models/PushSubscription"),Sessions=require("../models/AdminSession"),Notification=require("../models/Notification");
const router=require("../routes/adminAuth"),{notifyAdmins}=require("../services/orderAlertService");
function stub(t,obj,key,fn){const prev=obj[key];obj[key]=fn;t.after(()=>{if(prev===undefined)delete obj[key];else obj[key]=prev;});}
const id="a".repeat(24);
test("logout revokes the authenticated session version and cannot detach a newer admin subscription",async t=>{
 let cleanup,deleted;
 stub(t,Admin,"updateOne",async(q,u)=>{assert.deepEqual(q,{_id:id,sessionVersion:4});assert.deepEqual(u,{$inc:{sessionVersion:1}});return {matchedCount:1};});
 stub(t,Sessions,"deleteMany",async q=>{deleted=q;});
 stub(t,Subscription,"updateMany",async(q,u)=>{cleanup={q,u};});
 const handler=router.stack.find(l=>l.route?.path==="/logout").route.stack.at(-1).handle;
 let answer,cleared=false;
 await handler({admin:{id,sessionVersion:4,transport:"cookie"}},{clearCookie(){cleared=true;},json(v){answer=v;},status(n){throw Error("unexpected "+n);}});
 assert.deepEqual(deleted,{adminId:id,sessionVersion:{$lte:4}});
 assert.deepEqual(cleanup.q,{adminId:id,$or:[{adminSessionVersion:{$lte:4}},{adminSessionVersion:{$exists:false}}]});
 assert.deepEqual(cleanup.u.$unset,{adminId:1,adminSessionVersion:1});
 assert.equal(cleared,true);assert.match(answer.message,/Signed out/);
});
test("operational push targets only current session versions and includes no private order details",async t=>{
 for(const k of ["VAPID_PUBLIC_KEY","VAPID_PRIVATE_KEY","VAPID_SUBJECT"])stub(t,process.env,k,"fixture");
 stub(t,Admin,"find",q=>{assert.deepEqual(q,{isActive:true,role:{$in:["owner","cofounder","staff"]}});return {select:async()=>[{_id:id,sessionVersion:5}]};});
 stub(t,Notification,"exists",async()=>true);
 stub(t,Subscription,"find",q=>{assert.deepEqual(q,{$or:[{adminId:id,adminSessionVersion:5}]});return {select:async()=>[{endpoint:"fixture",keys:{}}]};});
 const payloads=[],pushClient={setVapidDetails(){},async sendNotification(s,p){payloads.push(JSON.parse(p));}};
 await notifyAdmins({_id:"fixture"},"New marketplace order","Private customer name and phone",false,{pushClient});
 assert.equal(payloads.length,1);assert.equal(payloads[0].path,"/admin-dashboard.html");
 assert.doesNotMatch(JSON.stringify(payloads),/Private customer name and phone/);
});
