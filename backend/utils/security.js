const crypto = require("node:crypto");

const ID = /^[a-f0-9]{24}$/i;
const isId = value => typeof value === "string" && ID.test(value);
const plainObject = value => value && typeof value === "object" && !Array.isArray(value);
const validText = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;

// Bounded, per-process request budgets. Use a shared gateway/store for multiple instances.
function rateLimit({windowMs, max, key = req => req.ip, maxKeys = 10000, now = Date.now}) {
  const buckets = new Map();
  let nextSweep = 0;
  return (req,res,next) => {
    const time = now();
    if (time >= nextSweep) {
      for (const [k,v] of buckets) if (v.until <= time) buckets.delete(k);
      nextSweep = time + Math.min(windowMs, 60000);
    }
    const input = String(key(req) || "unknown").slice(0,512);
    const id = crypto.createHash("sha256").update(input).digest("hex");
    let entry = buckets.get(id);
    if (!entry || entry.until <= time) {
      if (!entry && buckets.size >= maxKeys) return reject(res, Math.ceil(windowMs/1000));
      entry = {count:0,until:time+windowMs}; buckets.set(id,entry);
    }
    if (entry.count >= max) return reject(res,Math.max(1,Math.ceil((entry.until-time)/1000)));
    entry.count++;
    next();
  };
}
function reject(res,seconds) {
  res.set("Retry-After",String(seconds));
  return res.status(429).json({message:"Too many requests. Please wait and try again."});
}
const accountKey = req => typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0,254) : "invalid-email";
const minute = 60000;
const loginIp = () => rateLimit({windowMs:15*minute,max:50});
const loginAccount = () => rateLimit({windowMs:15*minute,max:12,key:accountKey});
const registration = () => rateLimit({windowMs:60*minute,max:12});
function securityHeaders(req,res,next) {
  res.set({
    "X-Content-Type-Options":"nosniff",
    "Referrer-Policy":"no-referrer",
    "X-Frame-Options":"DENY",
    "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "Permissions-Policy":"camera=(), microphone=(), geolocation=()",
    "Cache-Control":"no-store"
  });
  if(req.secure)res.set("Strict-Transport-Security","max-age=31536000");
  next();
}
function allowedOrigins(env=process.env) {
  return new Set(["https://miezadelivery.com","https://www.miezadelivery.com","https://spotless01.github.io",
    ...String(env.MIEZA_ALLOWED_ORIGINS||"").split(",").map(x=>x.trim()).filter(x=>/^https?:\/\/[a-z0-9.\-]+(?::\d+)?$/i.test(x))]);
}
function corsOptions(env=process.env) {
  const allowed = allowedOrigins(env);
  return {origin(origin,cb){cb(null,!origin||allowed.has(origin));},methods:["GET","POST","PUT","PATCH","DELETE","OPTIONS"],maxAge:600};
}
function payoutFields(body) {
  if (!plainObject(body)) throw Error("Invalid payout details.");
  const specs = {payoutMethod:12,momoNumber:32,momoName:120,momoNetwork:40,momoBankCode:30,bankName:120,bankCode:30,accountName:120,accountNumber:40};
  const output = {};
  for (const key of Object.keys(body)) {
    if (!Object.hasOwn(specs,key)) throw Error("This payout field cannot be changed.");
    if (typeof body[key] !== "string" || body[key].length>specs[key]) throw Error("Invalid payout details.");
    output[key]=body[key].trim();
  }
  if (!Object.keys(output).length || ("payoutMethod" in output && !["momo","bank"].includes(output.payoutMethod))) throw Error("Invalid payout method.");
  return output;
}
module.exports={isId,plainObject,validText,rateLimit,loginIp,loginAccount,registration,securityHeaders,corsOptions,payoutFields};
