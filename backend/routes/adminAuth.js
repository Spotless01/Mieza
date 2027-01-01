const express=require("express");
const bcrypt=require("bcryptjs");
const crypto=require("node:crypto");
const Admin=require("../models/Admin");
const Challenge=require("../models/AdminLoginChallenge");
const AdminSession=require("../models/AdminSession");
const session=require("../utils/adminSession");
const mfa=require("../utils/adminMfa");
const {loginIp,loginAccount,rateLimit}=require("../utils/security");
const adminMiddleware=require("../middleware/adminMiddleware");
const router=express.Router();
const mfaFields="+mfaSecret +mfaLastStep +mfaRecoveryHashes +mfaPendingSecret +mfaPendingExpiresAt +mfaPendingVersion +mfaPendingAttempts";
const accountBudget=()=>rateLimit({windowMs:15*60000,max:12,key:req=>req.admin?.id||req.ip});
const fail=(res,code,message)=>res.status(code).json({message});
const validPassword=v=>typeof v==="string"&&v.length>0&&v.length<=1024;
const validCode=v=>typeof v==="string"&&v.length<=40;
const checkVersion=(a,version)=>a?.isActive&&Number(a.sessionVersion||0)===version;
const handle=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){console.error("Admin security request failed:",e.name||"Error");fail(res,e.status===503?503:500,e.status===503?"Authenticator configuration is unavailable. Contact the owner.":"Unable to complete the security request.");}};
async function ensureOwnerAccount(email){
  const ownerEmail=process.env.ADMIN_EMAIL?.trim().toLowerCase(),ownerPhone=String(process.env.ADMIN_PHONE||"").trim(),ownerPassword=process.env.ADMIN_PASSWORD;
  if(!ownerEmail||email!==ownerEmail||!ownerPhone||!ownerPassword)return;
  if(await Admin.exists({email:ownerEmail}))return;
  try{await Admin.create({name:process.env.ADMIN_NAME||"Mieza Owner",email:ownerEmail,phone:ownerPhone,password:await bcrypt.hash(ownerPassword,12),role:"owner",isActive:true,mustChangePassword:false});}
  catch(err){if(err.code!==11000)throw err;}
  // Never silently reactivate, promote or reset a pre-existing owner.
}
async function authenticatedAdmin(req,{password=false}={}){
  const admin=await Admin.findById(req.admin.id).select(mfaFields+(password?" +password":""));
  return checkVersion(admin,req.admin.sessionVersion)?admin:null;
}
async function correctPassword(admin,value){
  return validPassword(value)&&await bcrypt.compare(value,admin.password);
}
async function finishLogin(res,admin,transport,verified){
  await Admin.updateOne(mfa.versionQuery(admin),{$set:{lastLoginAt:new Date()}});
  return session.respond(res,admin,{transport,mfa:verified});
}
router.post("/login",loginIp(),loginAccount(),handle(async(req,res)=>{
  const transport=session.transportForLogin(req);
  if(!transport)return res.status(403).json({message:"Sign in using the isolated administrator portal.",portal:session.adminOrigin+"/admin-login.html"});
  const email=typeof req.body?.email==="string"?req.body.email.trim().toLowerCase():"",password=req.body?.password;
  if(!email||email.length>254||!validPassword(password))return fail(res,400,"Email and password are required.");
  await ensureOwnerAccount(email);
  const admin=await Admin.findOne({email}).select("+password");
  if(!admin||!admin.isActive||!await bcrypt.compare(password,admin.password))return fail(res,401,"Invalid credentials.");
  if(admin.role==="support" && transport!=="cookie")return fail(res,403,"Use the secure support portal.");
  if(admin.mfaEnabled){
    if(!mfa.configured())return fail(res,503,"Authenticator configuration is unavailable. Contact the owner.");
    const challenge=crypto.randomBytes(32).toString("hex");
    await Challenge.create({_id:session.hash(challenge),adminId:admin._id,sessionVersion:Number(admin.sessionVersion||0),transport,attempts:0,expiresAt:new Date(Date.now()+5*60000)});
    return res.json({mfaRequired:true,challenge,expiresInSeconds:300});
  }
  return finishLogin(res,admin,transport,false);
}));
router.post("/login/mfa",rateLimit({windowMs:15*60000,max:50}),handle(async(req,res)=>{
  const {challenge,code}=req.body||{}, transport=session.transportForLogin(req);
  if(!transport||typeof challenge!=="string"||!/^[a-f0-9]{64}$/.test(challenge)||!validCode(code))return fail(res,400,"Invalid verification request.");
  const id=session.hash(challenge);
  const attempt=await Challenge.findOneAndUpdate({_id:id,transport,expiresAt:{$gt:new Date()},attempts:{$lt:5}},{$inc:{attempts:1}},{new:true});
  if(!attempt)return fail(res,401,"Verification expired or too many attempts. Sign in again.");
  const admin=await Admin.findById(attempt.adminId).select(mfaFields);
  if(!checkVersion(admin,attempt.sessionVersion)||!admin.mfaEnabled)return fail(res,401,"Verification expired. Sign in again.");
  if(!await mfa.consumeFactor(Admin,admin,code))return fail(res,401,"Invalid or already used code. Wait for the next code or use a recovery code.");
  // Only one request can exchange a challenge for a session.
  const claimed=await Challenge.deleteOne({_id:id,transport,expiresAt:{$gt:new Date()}});
  if(claimed.deletedCount!==1)return fail(res,401,"Verification expired. Sign in again.");
  return finishLogin(res,admin,transport,true);
}));

router.get("/me",adminMiddleware,handle(async(req,res)=>{
  const admin=await Admin.findById(req.admin.id).select("_id name email role isActive sessionVersion mustChangePassword mfaEnabled");
  if(!checkVersion(admin,req.admin.sessionVersion))return fail(res,401,"Session expired.");
  res.json({admin:session.profile(admin),cookieSession:req.admin.transport==="cookie"});
}));
router.put("/change-password",adminMiddleware,accountBudget(),handle(async(req,res)=>{
  const {currentPassword,newPassword,confirmPassword}=req.body||{};
  if(!validPassword(currentPassword)||typeof newPassword!=="string"||newPassword!==confirmPassword||newPassword.length<12||Buffer.byteLength(newPassword,"utf8")>72||currentPassword===newPassword)return fail(res,400,"Choose a different password of at least 12 characters and at most 72 UTF-8 bytes.");
  const admin=await authenticatedAdmin(req,{password:true});
  if(!admin||!await correctPassword(admin,currentPassword))return fail(res,401,"Current password is incorrect.");
  const updated=await Admin.findOneAndUpdate({...mfa.versionQuery(admin),password:admin.password},{$set:{password:await bcrypt.hash(newPassword,12),mustChangePassword:false},$inc:{sessionVersion:1},$unset:{mfaPendingSecret:1,mfaPendingExpiresAt:1,mfaPendingVersion:1,mfaPendingAttempts:1}},{new:true});
  if(!updated)return fail(res,409,"Account changed. Sign in again.");
  return session.respond(res,updated,{transport:req.admin.transport,mfa:req.admin.mfa,extra:{message:"Password changed successfully."}});
}));
router.get("/mfa/status",adminMiddleware,handle(async(req,res)=>{
  const admin=await authenticatedAdmin(req);
  if(!admin)return fail(res,401,"Session expired.");
  res.json({enabled:admin.mfaEnabled===true,recoveryRemaining:admin.mfaEnabled?(admin.mfaRecoveryHashes||[]).length:0,configured:mfa.configured(),required:session.requireMfa()||admin.role==="support",cookieSession:req.admin.transport==="cookie",absoluteMinutes:session.ttl/60,idleMinutes:session.idleMs/60000});
}));
router.post("/mfa/setup",adminMiddleware,accountBudget(),handle(async(req,res)=>{
  if(!mfa.configured())return fail(res,503,"Authenticator security configuration is not installed.");
  const admin=await authenticatedAdmin(req,{password:true});
  if(!admin||!await correctPassword(admin,req.body?.password))return fail(res,401,"Current password is incorrect.");
  if(admin.mfaEnabled)return fail(res,409,"Two-factor authentication is already enabled.");
  const secret=mfa.newSecret(), expires=new Date(Date.now()+10*60000);
  const result=await Admin.updateOne({...mfa.versionQuery(admin),mfaEnabled:{$ne:true}},{$set:{mfaPendingSecret:mfa.encrypt(secret,admin._id),mfaPendingExpiresAt:expires,mfaPendingVersion:req.admin.sessionVersion,mfaPendingAttempts:0}});
  if(result.matchedCount!==1)return fail(res,409,"Account changed. Sign in again.");
  const uri="otpauth://totp/"+encodeURIComponent("Mieza:"+admin.email)+"?secret="+secret+"&issuer=Mieza&algorithm=SHA1&digits=6&period=30";
  res.json({secret,account:admin.email,uri,expiresInSeconds:600});
}));
router.post("/mfa/confirm",adminMiddleware,accountBudget(),handle(async(req,res)=>{
  const code=req.body?.code;
  if(typeof code!=="string"||!/^\d{6}$/.test(code))return fail(res,400,"Enter a six-digit authenticator code.");
  const pending=await Admin.findOneAndUpdate({_id:req.admin.id,isActive:true,sessionVersion:req.admin.sessionVersion===0?{$in:[0,null]}:req.admin.sessionVersion,mfaEnabled:{$ne:true},mfaPendingVersion:req.admin.sessionVersion,mfaPendingExpiresAt:{$gt:new Date()},mfaPendingAttempts:{$lt:5}},{$inc:{mfaPendingAttempts:1}},{new:true}).select(mfaFields);
  if(!pending)return fail(res,409,"Setup expired or too many attempts. Start again.");
  const step=mfa.findStep(mfa.decrypt(pending.mfaPendingSecret,pending._id),code);
  if(step===null)return fail(res,401,"Incorrect authenticator code. Check the time on your device.");
  const recovery=mfa.recoveryCodes(pending._id);
  const updated=await Admin.findOneAndUpdate({...mfa.versionQuery(pending),mfaEnabled:{$ne:true},mfaPendingSecret:pending.mfaPendingSecret,mfaPendingExpiresAt:{$gt:new Date()}},{$set:{mfaEnabled:true,mfaSecret:pending.mfaPendingSecret,mfaLastStep:step,mfaRecoveryHashes:recovery.hashes},$inc:{sessionVersion:1},$unset:{mfaPendingSecret:1,mfaPendingExpiresAt:1,mfaPendingVersion:1,mfaPendingAttempts:1}},{new:true});
  if(!updated)return fail(res,409,"Setup changed. Sign in again.");
  return session.respond(res,updated,{transport:req.admin.transport,mfa:true,extra:{recoveryCodes:recovery.codes,message:"Two-factor authentication enabled."}});
}));
async function manageFactor(req,res,disable){
  if(disable&&(session.requireMfa()||req.admin.role==="support"))return fail(res,403,"Two-factor authentication is required by Mieza's security policy.");
  const admin=await authenticatedAdmin(req,{password:true});
  if(!admin||!admin.mfaEnabled||!await correctPassword(admin,req.body?.password)||!validCode(req.body?.code))return fail(res,401,"Current password and a fresh authenticator or recovery code are required.");
  if(!await mfa.consumeFactor(Admin,admin,req.body.code))return fail(res,401,"Invalid or already used code.");
  const recovery=disable?null:mfa.recoveryCodes(admin._id);
  const update={$inc:{sessionVersion:1}};
  if(disable){update.$set={mfaEnabled:false};update.$unset={mfaSecret:1,mfaLastStep:1,mfaRecoveryHashes:1};}
  else update.$set={mfaRecoveryHashes:recovery.hashes};
  const updated=await Admin.findOneAndUpdate({...mfa.versionQuery(admin),mfaEnabled:true,mfaSecret:admin.mfaSecret},update,{new:true});
  if(!updated)return fail(res,409,"Account changed. Sign in again.");
  return session.respond(res,updated,{transport:req.admin.transport,mfa:!disable,extra:disable?{message:"Two-factor authentication disabled."}:{message:"Recovery codes replaced.",recoveryCodes:recovery.codes}});
}
router.post("/mfa/recovery",adminMiddleware,accountBudget(),handle((req,res)=>manageFactor(req,res,false)));
router.post("/mfa/disable",adminMiddleware,accountBudget(),handle((req,res)=>manageFactor(req,res,true)));
router.post("/logout",adminMiddleware,handle(async(req,res)=>{
  const result=await Admin.updateOne({_id:req.admin.id,sessionVersion:req.admin.sessionVersion===0?{$in:[0,null]}:req.admin.sessionVersion},{$inc:{sessionVersion:1}});
  if(result.matchedCount===1){
    await AdminSession.deleteMany({adminId:req.admin.id,sessionVersion:{$lte:req.admin.sessionVersion}});
    await require("../models/PushSubscription").updateMany({adminId:req.admin.id,$or:[{adminSessionVersion:{$lte:req.admin.sessionVersion}},{adminSessionVersion:{$exists:false}}]},{$unset:{adminId:1,adminSessionVersion:1}}).catch(()=>{console.warn("Admin alert cleanup failed; revoked session version is not eligible.");});
  }
  if(req.admin.transport==="cookie")res.clearCookie(session.cookieName,session.cookieOptions);
  res.json({message:"Signed out of all administrator sessions."});
}));
module.exports=router;
