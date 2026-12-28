const session=require("../utils/adminSession");
const {isId}=require("../utils/security");
const Admin=require("../models/Admin");
module.exports=async(req,res,next)=>{
  const credential=session.readCredential(req);
  if(!credential)return res.status(401).json({message:"Admin authentication required. Use the secure administrator portal."});
  try{
    const decoded=session.verify(credential.token);
    if(!decoded.admin||!isId(decoded.adminId)||decoded.transport!==credential.transport)return res.status(401).json({message:"Invalid admin session"});
    const admin=await Admin.findById(decoded.adminId).select("_id name email role isActive sessionVersion mustChangePassword mfaEnabled");
    if(!admin||!admin.isActive)return res.status(403).json({message:"Admin account unavailable"});
    if(Number(admin.sessionVersion||0)!==decoded.sessionVersion || (admin.mfaEnabled && !decoded.mfa))return res.status(401).json({message:"Session revoked. Please log in again."});
    if(!await session.touch(decoded))return res.status(401).json({message:"Session expired. Please log in again."});
    const authPath=req.baseUrl==="/api/admin-auth"?req.path:"";
    if(admin.mustChangePassword && !["/me","/change-password","/logout"].includes(authPath))return res.status(403).json({message:"Change your temporary password first."});
    if(session.requireMfa() && !admin.mfaEnabled && !["/me","/change-password","/logout","/mfa/status","/mfa/setup","/mfa/confirm"].includes(authPath))return res.status(403).json({message:"Set up two-factor authentication first.",code:"MFA_ENROLLMENT_REQUIRED"});
    req.admin={id:String(admin._id),name:admin.name,email:admin.email,role:admin.role,sessionVersion:decoded.sessionVersion,mfa:decoded.mfa,transport:decoded.transport};
    next();
  }catch(err){console.warn("Admin authentication rejected:",err.name||"Error");return res.status(401).json({message:"Invalid or expired admin session"});}
};
