const path=require("node:path");
const fs=require("node:fs");
const {adminOrigin}=require("./adminSession");
const directory=path.join(__dirname,"../admin-ui");
const manifest=new Set(JSON.parse(fs.readFileSync(path.join(directory,"manifest.json"),"utf8")));
const host=new URL(adminOrigin).host;
function isPortalHost(req){return req.headers.host===host;}
function adminPortal(req,res,next){
  if(!isPortalHost(req)||!["GET","HEAD"].includes(req.method))return next();
  const file=req.path.slice(1);
  if(!manifest.has(file))return next();
  res.set({
    "Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow",
    "Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Resource-Policy":"same-origin",
    // Existing admin templates still have inline styles and event handlers. This
    // limits resource origins but is NOT the final strict, nonce-only CSP.
    "Content-Security-Policy":"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; font-src 'self' data:; connect-src 'self' https://miezadelivery.com; worker-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'"
  });
  // The isolated Delivery Partners page has no inline JS or CSS.
  if(["admin-delivery-partners.html","admin-delivery-network.html","admin-support.html","admin-delivery-integration.html"].includes(file))res.set("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'");
  return res.sendFile(file,{root:directory,dotfiles:"deny"});
}
async function catalogueStatus(req,res,next){
  if(!isPortalHost(req))return next();
  try{
    const upstream=await fetch("https://miezadelivery.com/catalog/status.json",{redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!upstream.ok)throw Error("Catalogue unavailable");
    let size=0;const parts=[];
    for await(const chunk of upstream.body){size+=chunk.length;if(size>512*1024)throw Error("Catalogue too large");parts.push(Buffer.from(chunk));}
    const data=JSON.parse(Buffer.concat(parts).toString("utf8"));
    res.json(data);
  }catch{res.status(503).json({message:"Public catalogue status unavailable."});}
}
module.exports={adminPortal,catalogueStatus,manifest};
