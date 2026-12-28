const crypto=require("node:crypto");
const {isId}=require("./security");
const {normalizePhone}=require("./checkoutPolicy");
const MAX_SECONDS=30*86400;
const signature=(orderId,expiry)=>crypto.createHmac("sha256",process.env.JWT_SECRET).update("mieza:order-access:v1:"+String(orderId)+":"+expiry).digest("base64url");
function issueOrderAccess(orderId,now=Date.now()) {
  const id=String(orderId);
  if(!isId(id))throw Error("Invalid order reference");
  const expiry=Math.floor(now/1000)+MAX_SECONDS;
  return expiry+"."+signature(id,expiry);
}
function validOrderAccess(orderId,token,now=Date.now()) {
  if(!isId(orderId)||typeof token!=="string"||!/^\d{10}\.[A-Za-z0-9_-]{43}$/.test(token))return false;
  const [expiry,mac]=token.split(".");
  const time=Math.floor(now/1000);
  if(Number(expiry)<=time||Number(expiry)>time+MAX_SECONDS)return false;
  const expected=signature(orderId,expiry);
  return crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(mac));
}
function requireOrderAccess(getId=req=>req.params.orderId){
  return (req,res,next)=>{
    const id=getId(req);
    try {
      if(validOrderAccess(id,req.get("x-mieza-order-access")))return next();
    }catch{}
    return res.status(403).json({message:"Verify your order to continue."});
  };
}
function orderLink(page,id){
  return "https://miezadelivery.com/"+page+".html?orderId="+encodeURIComponent(String(id))+"#access="+encodeURIComponent(issueOrderAccess(id));
}
function samePhone(a,b){const phone=normalizePhone(a);return !!phone&&phone===normalizePhone(b);}
module.exports={issueOrderAccess,validOrderAccess,requireOrderAccess,orderLink,samePhone};
