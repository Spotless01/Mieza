const Order=require('../models/Order');
const Shop=require('../models/Shop');
const Rider=require('../models/Rider');
const Admin=require('../models/Admin');
const Notification=require('../models/Notification');
const Subscription=require('../models/PushSubscription');
const sms=require('../config/sms');
const email=require('../config/brevo');
const push=require('web-push');
const minute=60000;
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let running=false;
async function notifyAdmins(o,title,message,report=false,{pushClient=push}={}){
 const admins=await Admin.find({isActive:true,role:{$in:['owner','cofounder','staff']}}).select('phone email sessionVersion');
 if(title!=="New marketplace order" || !await Notification.exists({shopId:null,orderId:o._id,title:"New Marketplace Order"})) await Notification.create({shopId:null,orderId:o._id,title,message});
 const jobs=[];
 if(report) for(const a of admins){if(a.phone)jobs.push(sms(a.phone,message));if(a.email)jobs.push(email(a.email,title,`<p>${esc(message)}</p>`));}
 if(admins.length && process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT){
 pushClient.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);
 for(const s of await Subscription.find({$or:admins.map(a=>({adminId:a._id,adminSessionVersion:Number(a.sessionVersion||0)}))}).select('+adminSessionVersion')) jobs.push(pushClient.sendNotification({endpoint:s.endpoint,keys:s.keys},JSON.stringify({title:'Mieza admin alert',body:'New activity needs your attention. Sign in to review your dashboard.',path:'/admin-dashboard.html'}),{TTL:3600,timeout:10000}).catch(async e=>{if([404,410].includes(e.statusCode))await Subscription.deleteOne({_id:s._id});else throw e;}));
 }
 for(const r of await Promise.allSettled(jobs))if(r.status==='rejected')console.error('Order alert delivery failed:',r.reason?.message);
}
async function claim(o,field,query,repeat=false){const now=new Date();return Order.findOneAndUpdate({_id:o._id,...query,$or:[{[field]:null},...(repeat?[{[field]:{$lte:new Date(+now-5*minute)}}]:[])]},{$set:{[field]:now}},{new:true,timestamps:false});}
async function tick(){if(running)return;running=true;try{
 const now=Date.now(); const recent=new Date(now-24*60*minute);
 const orders=await Order.find({$or:[{createdAt:{$gte:recent},adminNewAlertAt:null},{status:{$in:['pending','awaiting_vendor_confirmation','processing']},createdAt:{$gte:recent}},{status:'ready_for_pickup',acceptedByRider:false}]}).sort({createdAt:1});
 for(const o of orders){try{
 const shop=await Shop.findById(o.shopId).select('shopName phone email');
 const summary=`Order #${String(o._id).slice(-6)}: ${o.customerName} — ${(o.items||[]).map(i=>`${i.quantity} x ${i.name}`).join(', ')}`;
 const vendor=`${shop?.shopName||'Vendor'} (${shop?.phone||'No phone'})`;
 if(await claim(o,'adminNewAlertAt',{createdAt:{$gte:recent}})) await notifyAdmins(o,'New marketplace order',`${vendor}: ${summary}`);
 const waiting={status:{$in:['pending','awaiting_vendor_confirmation',...(o.payOnDelivery?['processing']:[])]}};
 if(waiting.status.$in.includes(o.status)){
 const age=now-new Date(o.createdAt).getTime();
 if(age>=5*minute && await claim(o,'vendorReminderAt',waiting,true)){const message=`Mieza reminder: ${summary}. Please attend to your dashboard.`; const jobs=[]; if(shop?.phone)jobs.push(Promise.resolve().then(()=>sms(shop.phone,message))); if(shop?.email)jobs.push(Promise.resolve().then(()=>email(shop.email,'Mieza: Order awaiting your attention',`<p>${esc(message)}</p><p><a href="https://miezadelivery.com/shop-dashboard.html">Open vendor dashboard</a></p>`))); for(const result of await Promise.allSettled(jobs))if(result.status==='rejected')console.error('Vendor reminder failed:',result.reason?.message);}
 if(age>=10*minute && await claim(o,'vendorEscalatedAt',waiting))await notifyAdmins(o,'Vendor follow-up required',`${vendor} has not advanced ${summary}. Please follow up.`,true);
 }
 if(o.status==='ready_for_pickup'&&!o.acceptedByRider){const q={status:'ready_for_pickup',acceptedByRider:false};
 if(!o.readyForPickupAt){await Order.updateOne({_id:o._id,...q,readyForPickupAt:null},{$set:{readyForPickupAt:o.updatedAt}},{timestamps:false});o.readyForPickupAt=o.updatedAt;}
 if(await claim(o,'adminReadyAlertAt',q))await notifyAdmins(o,'Order ready for pickup',`${vendor}: ${summary}`);
 const age=now-new Date(o.readyForPickupAt).getTime();
 if(age>=5*minute && await claim(o,'riderReminderAt',q,true)){const riders=await Rider.find({isApproved:true,isActive:true,isAvailable:true}).select('phone');await Promise.allSettled(riders.filter(r=>r.phone).map(r=>sms(r.phone,`Mieza delivery available: pickup ${vendor}. Open your rider dashboard.`)));}
 if(age>=10*minute && await claim(o,'riderEscalatedAt',q))await notifyAdmins(o,'Rider follow-up required',`No rider accepted ${summary}. Pickup: ${vendor}.`,true);
 }
 }catch(e){console.error('Order alert error:',e.message);}}
 }finally{running=false;}}
module.exports={tick,notifyAdmins};