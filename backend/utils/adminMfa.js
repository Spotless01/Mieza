// RFC 4226 / RFC 6238, compatible with standard six-digit authenticator apps.
// No third-party QR service or transmission of the shared secret.
const crypto=require("node:crypto");
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP=30000;
function base32(bytes){
  let bits=0,n=0,o="";
  for(const b of bytes){n=(n<<8)|b;bits+=8;while(bits>=5){o+=alphabet[(n>>>(bits-5))&31];bits-=5;}}
  if(bits)o+=alphabet[(n<<(5-bits))&31];return o;
}
function decode32(input){
  if(typeof input!=="string"||!/^[A-Z2-7]+$/.test(input))throw Error("Invalid authenticator key");
  let bits=0,n=0,bytes=[];
  for(const c of input){n=(n<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bytes.push((n>>>(bits-8))&255);bits-=8;}}
  return Buffer.from(bytes);
}
function hotp(secret,step,digits=6){
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(step));
  const h=crypto.createHmac("sha1",decode32(secret)).update(counter).digest();
  const index=h[h.length-1]&15;
  return String((h.readUInt32BE(index)&0x7fffffff)%10**digits).padStart(digits,"0");
}
function findStep(secret,code,now=Date.now(),after=-1){
  if(typeof code!=="string"||!/^\d{6}$/.test(code))return null;
  const step=Math.floor(now/STEP);
  for(const candidate of [step,step-1,step+1])if(candidate>after && crypto.timingSafeEqual(Buffer.from(hotp(secret,candidate)),Buffer.from(code)))return candidate;
  return null;
}
function key(purpose){
  const hex=process.env.MIEZA_ADMIN_MFA_KEY;
  if(!/^[0-9a-f]{64}$/i.test(hex||""))throw Object.assign(Error("Authenticator security configuration unavailable"),{status:503});
  return crypto.createHmac("sha256",Buffer.from(hex,"hex")).update("mieza:admin-mfa:"+purpose).digest();
}
function configured(){try{key("encryption");return true;}catch{return false;}}
function encrypt(secret,adminId){
  const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv("aes-256-gcm",key("encryption"),iv);
  cipher.setAAD(Buffer.from(String(adminId)));
  const ct=Buffer.concat([cipher.update(secret,"utf8"),cipher.final()]);
  return [iv,cipher.getAuthTag(),ct].map(b=>b.toString("base64url")).join(".");
}
function decrypt(value,adminId){
  const [iv,tag,ct]=String(value).split(".").map(s=>Buffer.from(s,"base64url"));
  const dec=crypto.createDecipheriv("aes-256-gcm",key("encryption"),iv);
  dec.setAAD(Buffer.from(String(adminId)));dec.setAuthTag(tag);
  return Buffer.concat([dec.update(ct),dec.final()]).toString("utf8");
}
function normalizeRecovery(code){return typeof code==="string"?code.replace(/[\s-]/g,"").toUpperCase():"";}
function recoveryHash(adminId,code){
  const normal=normalizeRecovery(code);
  if(!/^[A-F0-9]{20}$/.test(normal))return null;
  return crypto.createHmac("sha256",key("recovery")).update(String(adminId)+":"+normal).digest("hex");
}
function recoveryCodes(adminId){
  const codes=Array.from({length:8},()=>crypto.randomBytes(10).toString("hex").toUpperCase().match(/.{4}/g).join("-"));
  return {codes,hashes:codes.map(c=>recoveryHash(adminId,c))};
}
function newSecret(){return base32(crypto.randomBytes(20));}
function versionQuery(admin){
  const v=Number(admin.sessionVersion||0);
  return {_id:admin._id,isActive:true,sessionVersion:v===0?{$in:[0,null]}:v};
}
// Atomic factor consumption: MongoDB rejects concurrent replays across instances.
async function consumeFactor(Admin,admin,code,now=Date.now()){
  if(!admin.mfaEnabled||!configured())return false;
  const filter={...versionQuery(admin),mfaEnabled:true,mfaSecret:admin.mfaSecret};
  const normal=normalizeRecovery(code);
  if(/^[A-F0-9]{20}$/.test(normal)){
    const digest=recoveryHash(admin._id,normal);
    const result=await Admin.updateOne({...filter,mfaRecoveryHashes:digest},{$pull:{mfaRecoveryHashes:digest}});
    return result.modifiedCount===1;
  }
  const cand=findStep(decrypt(admin.mfaSecret,admin._id),code,now,Number(admin.mfaLastStep??-1));
  if(cand===null)return false;
  const result=await Admin.updateOne({...filter,mfaLastStep:{$lt:cand}},{$set:{mfaLastStep:cand}});
  return result.modifiedCount===1;
}
module.exports={hotp,findStep,base32,configured,encrypt,decrypt,newSecret,recoveryCodes,recoveryHash,versionQuery,consumeFactor};
