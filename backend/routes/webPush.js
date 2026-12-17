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
router.post("/send",admin,role("owner","cofounder"),async(req,res)=>{if(!enabled())return res.status(503).json({message:"Configure VAPID first."});const {title,body,path,image=""}=req.body; if(typeof image!=="string" || image.length>1800) return res.status(400).json({message:"Invalid image URL"}); if(image){try{const u=new URL(image);if(u.protocol!=="https:"||u.username||u.password)throw Error();}catch{return res.status(400).json({message:"Use a public HTTPS image URL"});}} if(Buffer.byteLength(JSON.stringify({title,body,path,image}))>3500)return res.status(400).json({message:"Notification is too large"});if(typeof title!=="string"||!title.trim()||title.length>100||typeof body!=="string"||body.length>300||typeof path!=="string"||!/^\/(?:index\.html|product\.html(?:\?[^#]*)?)?$/.test(path))return res.sendStatus(400);const push=require("web-push");push.setVapidDetails(process.env.VAPID_SUBJECT,process.env.VAPID_PUBLIC_KEY,process.env.VAPID_PRIVATE_KEY);let sent=0,failed=0;for await(const sub of Subscription.find({customer:{$ne:false},$or:[{customer:true},{adminId:null}]}).cursor()){try{await push.sendNotification({endpoint:sub.endpoint,keys:sub.keys},JSON.stringify({title,body,path,image}),{TTL:86400,timeout:10000});sent++}catch(e){failed++;if([404,410].includes(e.statusCode))await Subscription.deleteOne({_id:sub._id})}}res.json({sent,failed})});
module.exports=router;
