const jwt = require("jsonwebtoken");
const Account = require("../models/Rider");
const {isId}=require("../utils/security");
module.exports=async(req,res,next)=>{
  try {
    const header=req.headers.authorization;
    if(typeof header!=="string"||!header.startsWith("Bearer "))return res.status(401).json({message:"Authentication required"});
    const decoded=jwt.verify(header.slice(7),process.env.JWT_SECRET,{algorithms:["HS256"]});
    if(!isId(decoded.riderId)||decoded.admin||decoded.customerId||decoded.shopId)return res.status(403).json({message:"Rider account required"});
    const account=await Account.findOne({_id:decoded.riderId,isActive:true,isApproved:true}).select("sessionVersion");
    if(!account)return res.status(403).json({message:"Active approved rider account required"});
    if(Number(decoded.sessionVersion||0)!==Number(account.sessionVersion||0))return res.status(401).json({message:"Session revoked. Log in again."});
    req.riderId=decoded.riderId;next();
  } catch(error) {return res.status(401).json({message:"Invalid or expired token"});}
};
