"use strict";
const {ECDH}=require("node:crypto");
const plain=v=>v&&typeof v==="object"&&!Array.isArray(v);
function endpointAllowed(endpoint){
  if(typeof endpoint!=="string"||endpoint.length>2048||/[\s\\]/.test(endpoint)||!endpoint.startsWith("https://"))return false;
  try{
    const u=new URL(endpoint);
    return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname!=="/"&&(
      ["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(u.hostname)||
      u.hostname.endsWith(".notify.windows.com")||u.hostname.endsWith(".push.apple.com"));
  }catch{return false;}
}
function proof(input){
  if(!plain(input)||!endpointAllowed(input.endpoint)||!plain(input.keys))return null;
  const {p256dh,auth}=input.keys;
  if(typeof p256dh!=="string"||! /^[A-Za-z0-9_-]{87}$/.test(p256dh)||typeof auth!=="string"||! /^[A-Za-z0-9_-]{22}$/.test(auth))return null;
  try{
    const publicKey=Buffer.from(p256dh,"base64url"),secret=Buffer.from(auth,"base64url");
    if(publicKey.length!==65||publicKey[0]!==4||secret.length!==16||publicKey.toString("base64url")!==p256dh||secret.toString("base64url")!==auth)return null;
    ECDH.convertKey(publicKey,"prime256v1");
  }catch{return null;}
  return {endpoint:input.endpoint,keys:{p256dh,auth}};
}
function matching(subscription){return {endpoint:subscription.endpoint,"keys.p256dh":subscription.keys.p256dh,"keys.auth":subscription.keys.auth};}
module.exports={endpointAllowed,proof,matching};
