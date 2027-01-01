const jwt=require("jsonwebtoken");
const crypto=require("node:crypto");
const secret=()=>crypto.createHmac("sha256",process.env.JWT_SECRET).update("mieza:admin-session:v2").digest("hex");
const ttl=4*60*60, idleMs=30*60*1000;
const hash=value=>crypto.createHash("sha256").update(value).digest("hex");
const cookieName="__Host-mieza-admin";
const cookieOptions={httpOnly:true,secure:true,sameSite:"strict",path:"/"};
const adminOrigin="https://mieza.onrender.com";
const cookieOnly=()=>process.env.MIEZA_ADMIN_COOKIE_ONLY==="true";
const requireMfa=()=>process.env.MIEZA_ADMIN_REQUIRE_MFA==="true";
const header=(req,name)=>req.headers?.[name.toLowerCase()];
function trustedPortal(req){
  // Do not infer a trusted origin from proxy or attacker-controlled Host headers.
  return header(req,"host")===new URL(adminOrigin).host &&
    header(req,"origin")===adminOrigin &&
    (!header(req,"sec-fetch-site") || header(req,"sec-fetch-site")==="same-origin");
}
function transportForLogin(req){
  if(trustedPortal(req))return "cookie";
  return cookieOnly()?null:"bearer";
}
function cookieToken(req){
  const value=String(header(req,"cookie")||"").split(";").map(x=>x.trim()).filter(x=>x.startsWith(cookieName+"="));
  return value.length===1?value[0].slice(cookieName.length+1):null;
}
function readCredential(req){
  const auth=header(req,"authorization");
  // The isolated UI sends a non-secret explicit request marker in the Authorization
  // header. Cookie authentication is never accepted on a cross-origin request.
  if(auth==="Bearer cookie-session"){
    if(header(req,"host")!==new URL(adminOrigin).host)return null;
    const origin=header(req,"origin"), site=header(req,"sec-fetch-site");
    if(origin && origin!==adminOrigin)return null;
    if(site && site!=="same-origin")return null;
    if(!["GET","HEAD"].includes(req.method) && !trustedPortal(req))return null;
    const token=cookieToken(req);
    return token?{token,transport:"cookie"}:null;
  }
  if(cookieOnly() || typeof auth!=="string" || !/^Bearer [^\s]+$/.test(auth))return null;
  return {token:auth.slice(7),transport:"bearer"};
}
function issue(admin,{mfa=false,transport="bearer"}={}) {
  return jwt.sign({admin:true,adminId:String(admin._id),sessionVersion:Number(admin.sessionVersion||0),mfa:mfa===true,transport,jti:crypto.randomUUID()},secret(),{algorithm:"HS256",issuer:"mieza",audience:"mieza-admin",expiresIn:ttl});
}
function verify(token) {
  const decoded=jwt.verify(token,secret(),{algorithms:["HS256"],issuer:"mieza",audience:"mieza-admin"});
  if(typeof decoded.jti!=="string"||!["cookie","bearer"].includes(decoded.transport)||typeof decoded.mfa!=="boolean")throw Error("Invalid session");
  return decoded;
}
async function create(admin,options){
  const token=issue(admin,options), data=verify(token);
  await require("../models/AdminSession").create({_id:hash(data.jti),adminId:admin._id,sessionVersion:data.sessionVersion,lastSeenAt:new Date(),expiresAt:new Date(data.exp*1000)});
  return token;
}
async function touch(data,now=Date.now()){
  const result=await require("../models/AdminSession").updateOne({_id:hash(data.jti),adminId:data.adminId,sessionVersion:data.sessionVersion,expiresAt:{$gt:new Date(now)},lastSeenAt:{$gt:new Date(now-idleMs)}},{$max:{lastSeenAt:new Date(now)}});
  return result.matchedCount===1;
}
function profile(admin){
  return {id:admin._id,name:admin.name,email:admin.email,role:admin.role,mustChangePassword:admin.mustChangePassword===true,mfaEnabled:admin.mfaEnabled===true,mfaRequired:requireMfa()||admin.role==="support"};
}
async function respond(res,admin,{mfa=false,transport="bearer",extra={}}={}){
  const token=await create(admin,{mfa,transport});
  if(transport==="cookie"){
    res.cookie(cookieName,token,{...cookieOptions,maxAge:ttl*1000});
    return res.json({cookieSession:true,admin:profile(admin),...extra});
  }
  return res.json({token,admin:profile(admin),...extra});
}
module.exports={issue,verify,create,touch,respond,profile,ttl,idleMs,hash,cookieName,cookieOptions,adminOrigin,cookieOnly,requireMfa,transportForLogin,readCredential};
