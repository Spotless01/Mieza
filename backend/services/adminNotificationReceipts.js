const Receipt=require("../models/AdminNotificationReceipt");
const Notification=require("../models/Notification");
const Shop=require("../models/Shop");
const Rider=require("../models/Rider");
const Ride=require("../models/Ride");
const {isId}=require("../utils/security");

const MAX_BATCH=100;
const keyPattern=/^(order|shop|rider|ride):[a-f0-9]{24}$/;
const details={
  order:{Model:Notification,scope:{shopId:null,orderId:{$ne:null}}},
  shop:{Model:Shop,scope:{isApproved:false}},
  rider:{Model:Rider,scope:{isApproved:false}},
  ride:{Model:Ride,scope:{status:"searching",driverId:null}}
};
function parseKeys(input){
  if(!Array.isArray(input)||!input.length||input.length>MAX_BATCH||
    input.some(k=>typeof k!=="string"||!keyPattern.test(k)))return null;
  return [...new Set(input)];
}
function key(kind,id){return kind+":"+String(id);}
function receiptId(adminId,k){return adminId+":"+k;}
function requireAdminId(adminId){if(!isId(adminId))throw Error("Missing admin identity");}
async function unread(adminId,groups){
  requireAdminId(adminId);
  const keys=Object.entries(groups).flatMap(([kind,rows])=>rows.map(row=>key(kind,row._id??row.id)));
  if(!keys.length)return groups;
  // Query only keys that could be returned in this response, not all historical receipts.
  const dismissed=new Set();
  for(let i=0;i<keys.length;i+=500){
    const batch=keys.slice(i,i+500);
    const found=await Receipt.find({adminId,key:{$in:batch}}).select("key").lean();
    for(const r of found)dismissed.add(r.key);
  }
  return Object.fromEntries(Object.entries(groups).map(([kind,rows])=>[kind,rows.filter(row=>!dismissed.has(key(kind,row._id??row.id)))]));
}
async function dismiss(adminId,keys){
  requireAdminId(adminId);
  const validated=parseKeys(keys);
  if(!validated)throw Error("Invalid notification list");
  // Reject arbitrary IDs, cross-type IDs, vendor-only notifications and
  // nonpending approvals. A row already resolved is gone on the next refresh.
  const valid=[];
  await Promise.all(Object.entries(details).map(async([kind,{Model,scope}])=>{
    const ids=validated.filter(k=>k.startsWith(kind+":")).map(k=>k.slice(kind.length+1));
    if(!ids.length)return;
    const found=await Model.find({_id:{$in:ids},...scope}).select("_id").lean();
    for(const row of found)valid.push(key(kind,row._id));
  }));
  if(valid.length){
    const now=new Date();
    await Receipt.bulkWrite(valid.map(k=>({updateOne:{
      filter:{_id:receiptId(adminId,k)},
      update:{$setOnInsert:{adminId,key:k,dismissedAt:now}},
      upsert:true
    }})),{ordered:false});
  }
  return validated.filter(k=>valid.includes(k));
}
module.exports={MAX_BATCH,parseKeys,unread,dismiss};
