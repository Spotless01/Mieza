const jwt = require("jsonwebtoken");
const Account = require("../models/Shop");
const {isId}=require("../utils/security");
module.exports=async(req,res,next)=>{
  try {
    const header=req.headers.authorization;
    if(typeof header!=="string"||!header.startsWith("Bearer "))return res.status(401).json({message:"Authentication required"});
    const decoded=jwt.verify(header.slice(7),process.env.JWT_SECRET,{algorithms:["HS256"]});
    if(!isId(decoded.shopId)||decoded.admin||decoded.customerId||decoded.riderId)return res.status(403).json({message:"Vendor account required"});
    const account=await Account.findOne({_id:decoded.shopId,isActive:true,isApproved:true}).select("sessionVersion");
    if(!account)return res.status(403).json({message:"Active approved vendor account required"});
    if(Number(decoded.sessionVersion||0)!==Number(account.sessionVersion||0))return res.status(401).json({message:"Session revoked. Log in again."});
    req.shopId=decoded.shopId;next();
  } catch(error) {return res.status(401).json({message:"Invalid or expired token"});}
};
