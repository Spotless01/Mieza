const router=require("express").Router();
const Subscription=require("../models/PushSubscription");
const admin=require("../middleware/adminMiddleware");
const role=require("../middleware/requireAdminRole");
const enabled=()=>Boolean(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_SUBJECT);
router.get("/key",(req,res)=>res.json({key:enabled()?process.env.VAPID_PUBLIC_KEY:null}));

router.post("/admin-subscribe",admin,(req,res,next)=>{req.adminSubscription=true;next();},subscribe);
router.post("/subscribe",subscribe);
async function subscribe(req, res) {
  const { endpoint, keys } = req.body || {};

  let u;

  try {
    u = new URL(endpoint);
  } catch {
    return res.sendStatus(400);
  }

  if (
    u.protocol !== "https:" ||
    !(
      ["fcm.googleapis.com",
       "updates.push.services.mozilla.com",
       "web.push.apple.com"].includes(u.hostname) ||
      u.hostname.endsWith(".notify.windows.com") ||
      u.hostname.endsWith(".push.apple.com")
    ) ||
    !keys ||
    !/^[A-Za-z0-9_-]{87}$/.test(keys.p256dh) ||
    !/^[A-Za-z0-9_-]{22}$/.test(keys.auth)
  ) {
    return res.sendStatus(400);
  }

  try {
    if (Subscription.db.readyState !== 1) {
      return res.status(503).json({
        message: "Notification service temporarily unavailable."
      });
    }

    await Subscription.updateOne(
      { endpoint },
      {
        ...(req.adminSubscription ? {$setOnInsert:{customer:false}} : {}),
        $set: {
          ...(req.adminSubscription ? {adminId:req.admin.id} : {customer:true}),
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
    console.error("Push subscription failed:", error.name);

    return res.status(503).json({
      message: "Unable to enable notifications. Please try again."
    });
  }
}

router.post("/admin-unsubscribe",admin,async(req,res)=>{await Subscription.updateOne({endpoint:req.body.endpoint,adminId:req.admin.id},{$unset:{adminId:1}});res.sendStatus(204);});
router.post("/unsubscribe", async (req, res) => {
  const { endpoint, auth } = req.body || {};

  if (
    typeof endpoint !== "string" ||
    typeof auth !== "string"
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
    for await(const sub of Subscription.find({customer:{$ne:false},$or:[{customer:true},{adminId:null}]}).cursor()){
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
