const router=require("express").Router();
const Subscription=require("../models/PushSubscription");
const admin=require("../middleware/adminMiddleware");
const role=require("../middleware/requireAdminRole");
const {proof,matching,endpointAllowed}=require("../utils/pushSubscription");
const {rateLimit}=require("../utils/security");
const registrationLimit=rateLimit({windowMs:60000,max:30});
const enabled=()=>Boolean(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_SUBJECT);
router.get("/key",(req,res)=>res.json({key:enabled()?process.env.VAPID_PUBLIC_KEY:null}));

router.post("/admin-subscribe",registrationLimit,admin,(req,res,next)=>{req.adminSubscription=true;next();},subscribe);
router.post("/subscribe",registrationLimit,subscribe);
async function subscribe(req, res) {
  const subscription=proof(req.body);
  if(!subscription)return res.sendStatus(400);
  const {keys}=subscription;
  if(req.adminSubscription && (req.body.accountId!==req.admin.id||!Number.isInteger(req.admin.sessionVersion)))return res.sendStatus(403);

  try {
    if (Subscription.db.readyState !== 1) {
      return res.status(503).json({
        message: "Notification service temporarily unavailable."
      });
    }

    await Subscription.updateOne(
      req.adminSubscription?matching(subscription):{...matching(subscription),adminId:null},
      {
        ...(req.adminSubscription ? {$unset:{supportChatId:1,supportExpiresAt:1,supportLastPushAt:1}} : {}),
        $set: {
          ...(req.adminSubscription ? {adminId:req.admin.id,adminSessionVersion:req.admin.sessionVersion,customer:false} : {customer:true}),
          keys: {
            p256dh: keys.p256dh,
            auth: keys.auth
          }
        }
      },
      { upsert: true, maxTimeMS: 10000, setDefaultsOnInsert:false }
    );

    return res.sendStatus(204);

  } catch (error) {
    // An endpoint is unique: never replace keys for an existing browser without proof.
    if(error?.code===11000)return res.status(409).json({message:"Notification subscription changed. Turn notifications off and on again."});
    console.error("Push subscription failed:", error.name);

    return res.status(503).json({
      message: "Unable to enable notifications. Please try again."
    });
  }
}

router.post("/admin-unsubscribe",registrationLimit,admin,async(req,res)=>{
  const subscription=proof(req.body);
  if(!subscription)return res.sendStatus(400);
  if(req.body.accountId!==req.admin.id)return res.sendStatus(403);
  try{
    await Subscription.updateOne({...matching(subscription),adminId:req.admin.id,adminSessionVersion:req.admin.sessionVersion},{$unset:{adminId:1,adminSessionVersion:1}},{maxTimeMS:10000});
    res.sendStatus(204);
  }catch(e){console.error("Admin push unsubscribe failed:",e?.name||"Error");res.sendStatus(503);}
});
router.post("/unsubscribe", registrationLimit, async (req, res) => {
  const { endpoint, auth } = req.body || {};

  if (
    !endpointAllowed(endpoint) ||
    typeof auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(auth)
  ) {
    return res.sendStatus(400);
  }

  try {
    if (Subscription.db.readyState !== 1) {
      return res.status(503).json({
        message: "Notification service temporarily unavailable."
      });
    }

    await Subscription.deleteOne(
      { endpoint, "keys.auth": auth },
      { maxTimeMS: 10000 }
    );

    return res.sendStatus(204);

  } catch (error) {
    console.error("Push unsubscribe failed:", error.name);

    return res.status(503).json({
      message: "Unable to update notifications. Please try again."
    });
  }
});

router.post('/image',admin,role('owner','cofounder'),(req,res)=>{
  require('../middleware/upload').single('image')(req,res,err=>{
    if(err || !req.file) return res.status(400).json({message:'Image upload failed. Use JPG, PNG or WebP under 10 MB.'});
    res.json({image:req.file.path});
  });
});
// Keep customer broadcasts separate from operational admin notifications.
const {normalizeDestination}=require("../utils/pushDestination");
function createCustomerPushHandler({getPush=()=>require("web-push")}={}){return async(req,res)=>{
  if(!enabled()) return res.status(503).json({message:"Push service is not configured. Check the backend VAPID settings."});
  const {title,body,path:rawPath,image=""}=req.body || {};
  if(typeof title!=="string" || !title.trim() || title.length>100 ||
     typeof body!=="string" || !body.trim() || body.length>300)
    return res.status(400).json({message:"Enter a title (up to 100 characters) and message (up to 300 characters)."});
  const path=normalizeDestination(rawPath);
  if(!path) return res.status(400).json({message:"Use a valid public Mieza link, such as /index.html, a product or shop link, or a published /catalog/ listing."});
  if(typeof image!=="string" || image.length>1800) return res.status(400).json({message:"Invalid image URL."});
  if(image){
    try{const u=new URL(image);if(u.protocol!=="https:"||u.username||u.password)throw Error();}
    catch{return res.status(400).json({message:"Use a public HTTPS image URL."});}
  }
  const payload=JSON.stringify({title:title.trim(),body:body.trim(),path,image});
  if(Buffer.byteLength(payload)>3500) return res.status(400).json({message:"Notification is too large. Shorten the message or image URL."});
  if(Subscription.db.readyState!==1) return res.status(503).json({message:"The notification database is temporarily unavailable. No notifications were sent."});
  let push;
  try{push=getPush();push.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);}
  catch(e){console.error("Push configuration invalid:",e.name);return res.status(503).json({message:"Push service configuration is invalid. Check the backend VAPID settings."});}
  let sent=0,failed=0;
  const failures={expired:0,providerRejected:0,unconfirmed:0};
  try{
    for await(const sub of Subscription.find({customer:{$ne:false},adminId:null}).cursor()){
      try{
        await push.sendNotification({endpoint:sub.endpoint,keys:sub.keys},payload,{TTL:86400,timeout:10000});
        sent++;
      }catch(e){
        failed++;
        if([404,410].includes(e.statusCode)){
          failures.expired++;
          // A stale device should not prevent processing other subscriptions.
          try{await Subscription.deleteOne({_id:sub._id});}
          catch(cleanup){console.error("Expired push cleanup failed:",cleanup.name);}
        }else if(Number.isInteger(e.statusCode)) failures.providerRejected++;
        else failures.unconfirmed++;
      }
    }
    res.json({sent,failed,failures});
  }catch(e){
    console.error("Push broadcast interrupted:",e.name);
    return res.status(503).json({message:"Broadcast was interrupted. Some notifications may have been submitted. Check the counts and provider logs before retrying.",sent,failed,failures});
  }
};}
router.post("/send",admin,role("owner","cofounder"),createCustomerPushHandler());
module.exports=router;
module.exports.createCustomerPushHandler=createCustomerPushHandler;
