"use strict";
const crypto=require("node:crypto");
const sandbox=require("./dawuroboSandbox");
const {Vault,Checklist,Health}=require("../models/DeliveryIntegration");
const ID="dawurobo-staging";
const FLAGS=Object.freeze(["coverage","commercialTerms","dataProtection","exceptions","settlement","providerSandbox"]);
const PAUSE_MS=60000;
class IntegrationError extends Error{
  constructor(status=400,message="Invalid integration request."){super(message);this.status=status;}
}
const conflict=()=>new IntegrationError(409,"Configuration changed. Refresh and try again.");
const unavailable=()=>new IntegrationError(503,"Secure staging credential storage is unavailable.");
function exact(v,keys){
  if(!v||Object.getPrototypeOf(v)!==Object.prototype||Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k)))throw new IntegrationError();
  return v;
}
function revision(n){if(!Number.isSafeInteger(n)||n<0||n>=1e9)throw new IntegrationError();return n;}
function vaultMode(env){return env.MIEZA_LOGISTICS_VAULT_ENABLED==="true";}
function master(env){
  const value=env.MIEZA_LOGISTICS_VAULT_KEY;
  if(typeof value!=="string"||! /^[a-f0-9]{64}$/i.test(value)||/^([a-f0-9]{2})\1{31}$/i.test(value)||
    [env.MIEZA_ADMIN_MFA_KEY,env.JWT_SECRET].some(v=>typeof v==="string"&&v.toLowerCase()===value.toLowerCase()))throw unavailable();
  return Buffer.from(value,"hex");
}
function keyReady(env){try{master(env);return true;}catch{return false;}}
function credentials(v){
  exact(v,["apiKey","signingSecret","webhookSecret"]);
  if(typeof v.apiKey!=="string"||typeof v.signingSecret!=="string"||typeof v.webhookSecret!=="string"||
    !/^pk_staging_[A-Za-z0-9_-]{8,256}$/.test(v.apiKey)||!/^sk_[A-Za-z0-9_-]{8,256}$/.test(v.signingSecret)||
    !/^[!-~]{24,512}$/.test(v.webhookSecret)||new Set(Object.values(v)).size!==3)throw new IntegrationError(400,"Enter valid, distinct staging credentials.");
  return {apiKey:v.apiKey,signingSecret:v.signingSecret,webhookSecret:v.webhookSecret};
}
function aad(generation){
  if(typeof generation!=="string"||! /^[a-f0-9-]{36}$/.test(generation))throw unavailable();
  return Buffer.from("mieza:logistics:v1:"+ID+":"+generation);
}
function seal(c,generation,env){
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",master(env),iv);
  cipher.setAAD(aad(generation));
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(credentials(c)),"utf8"),cipher.final()]);
  return [iv,cipher.getAuthTag(),ciphertext].map(x=>x.toString("base64url")).join(".");
}
function open(sealed,generation,env){
  try{
    if(typeof sealed!=="string"||sealed.length>2048)throw Error();
    const parts=sealed.split(".");
    if(parts.length!==3||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)))throw Error();
    const [iv,tag,ct]=parts.map(x=>Buffer.from(x,"base64url"));
    if(iv.length!==12||tag.length!==16||!ct.length)throw Error();
    const dec=crypto.createDecipheriv("aes-256-gcm",master(env),iv);
    dec.setAAD(aad(generation));dec.setAuthTag(tag);
    return credentials(JSON.parse(Buffer.concat([dec.update(ct),dec.final()]).toString("utf8")));
  }catch{throw unavailable();}
}
function makeStore(V=Vault,C=Checklist,H=Health){
  const fields="_id revision enabled pausedAt updatedAt +generation +sealed";
  const checkFields="_id revision "+FLAGS.join(" ")+" updatedAt";
  return {
    vault:()=>V.findById(ID).select(fields).lean(),
    async createVault(doc){return (await V.create({_id:ID,...doc})).toObject();},
    changeVault:(rev,set,event)=>V.findOneAndUpdate({_id:ID,revision:rev},{$set:set,$inc:{revision:1},$push:{audit:{$each:[event],$slice:-30}}},{new:true,runValidators:true}).select(fields).lean(),
    listChecks:()=>C.find({}).select(checkFields).limit(200).lean(),
    check:id=>C.findById(id).select(checkFields).lean(),
    async createCheck(id,doc){return (await C.create({_id:id,...doc})).toObject();},
    changeCheck:(id,rev,set,event)=>C.findOneAndUpdate({_id:id,revision:rev},{$set:set,$inc:{revision:1},$push:{audit:{$each:[event],$slice:-30}}},{new:true,runValidators:true}).select(checkFields).lean(),
    health:id=>H.findById(id).select("ok checkedAt").lean(),
    async recordHealth(id,ok,at){await H.updateOne({_id:id},{$set:{ok,checkedAt:at,expiresAt:new Date(at.getTime()+7*86400000)}},{upsert:true});}
  };
}
const disabledEnv=()=>({MIEZA_DAWUROBO_SANDBOX:"false"});
// A single immutable credential snapshot is resolved at the start of every action.
// Missing/corrupt vault records NEVER fall back to environment secrets.
async function resolve(env=process.env,store=makeStore()){
  if(!vaultMode(env))return env;
  if(!keyReady(env))return disabledEnv();
  const doc=await store.vault();
  return resolveRecord(env,doc);
}
function resolveRecord(env,doc){
  if(!vaultMode(env))return env;
  if(!doc||!keyReady(env))return disabledEnv();
  try{
    const c=open(doc.sealed,doc.generation,env);
    return {MIEZA_DAWUROBO_SANDBOX:doc.enabled&&env.MIEZA_DAWUROBO_SANDBOX==="true"?"true":"false",
      DAWUROBO_STAGING_API_KEY:c.apiKey,DAWUROBO_STAGING_SIGNING_SECRET:c.signingSecret,DAWUROBO_STAGING_WEBHOOK_SECRET:c.webhookSecret,
      MIEZA_DAWUROBO_CREDENTIAL_GENERATION:doc.generation};
  }catch{return disabledEnv();}
}
const proofId=sandbox.proofId;
function safeVault(doc,env,resolved,now=Date.now()){
  const active=sandbox.safeConfiguration(resolved),enabled=vaultMode(env),ready=keyReady(env);
  return {source:enabled?"encrypted_vault":"backend_environment",vaultEnabled:enabled,keyReady:ready,recordExists:!!doc,
    revision:doc?.revision||0,requestedEnabled:!!doc?.enabled,configured:active.configured,webhookConfigured:active.webhookConfigured,
    sandboxEnabled:active.enabled,serverGate:env.MIEZA_DAWUROBO_SANDBOX==="true",
    replacementAllowed:!doc||(!doc.enabled&&(!doc.pausedAt||now-new Date(doc.pausedAt).getTime()>=PAUSE_MS)),
    updatedAt:doc?.updatedAt||null,liveDispatch:false};
}
function createCredentialsInput(body){
  exact(body,["revision","credentials","password","code","reconciled"]);
  if(typeof body.reconciled!=="boolean")throw new IntegrationError();
  return {revision:revision(body.revision),credentials:credentials(body.credentials),reconciled:body.reconciled,...stepInput(body)};
}
function stepInput(body){
  if(typeof body.password!=="string"||body.password.length<1||Buffer.byteLength(body.password,"utf8")>72||
    typeof body.code!=="string"||!/^\d{6}$/.test(body.code))throw new IntegrationError(400,"Current password and a fresh six-digit authenticator code are required.");
  return {password:body.password,code:body.code};
}
function checklistInput(body){
  exact(body,["revision","checks"]);exact(body.checks,FLAGS);
  if(!FLAGS.every(k=>typeof body.checks[k]==="boolean"))throw new IntegrationError();
  return {revision:revision(body.revision),checks:Object.fromEntries(FLAGS.map(k=>[k,body.checks[k]]))};
}
function checklistSummary(row){
  const checks=Object.fromEntries(FLAGS.map(k=>[k,row?.[k]===true]));
  return {revision:row?.revision||0,checks,completed:FLAGS.filter(k=>checks[k]).length,total:FLAGS.length,updatedAt:row?.updatedAt||null};
}
module.exports={ID,FLAGS,PAUSE_MS,IntegrationError,conflict,unavailable,exact,revision,vaultMode,keyReady,credentials,seal,open,makeStore,resolve,resolveRecord,proofId,safeVault,createCredentialsInput,stepInput,checklistInput,checklistSummary};
