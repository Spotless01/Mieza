const jwt=require("jsonwebtoken");
const crypto=require("node:crypto");
const secret=()=>crypto.createHmac("sha256",process.env.JWT_SECRET).update("mieza:admin-session:v1").digest("hex");
const ttl=4*60*60;
function issue(admin) {
  return jwt.sign({admin:true,adminId:String(admin._id),sessionVersion:Number(admin.sessionVersion||0)},secret(),{algorithm:"HS256",issuer:"mieza",audience:"mieza-admin",expiresIn:ttl});
}
function verify(token) {
  return jwt.verify(token,secret(),{algorithms:["HS256"],issuer:"mieza",audience:"mieza-admin"});
}
module.exports={issue,verify,ttl};
