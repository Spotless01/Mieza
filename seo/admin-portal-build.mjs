// The backend is a Render root-directory deployment. Ship an explicit, reproducible
// admin-only bundle inside backend/ so Render does not need access to parent files.
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const dest=path.join(root,"backend/admin-ui");
const html=["admin-login.html","admin-dashboard.html","admin-security.html","admin-delivery-partners.html","admin-delivery-network.html","admin-delivery-integration.html","admin-support.html","admin-analytics.html","admin-featured.html","admin-seo.html","admin-settings.html","admin-settlements.html","admin-shop-details.html","admin-users.html","change-admin-password.html"];
const files=new Map();
for(const name of html){
  let body=await fs.readFile(path.join(root,name),"utf8");
  // The marker is intentionally not a credential. Actual authentication is an HttpOnly cookie.
  body=body.replace(/<\/head>/i,'<script src="/js/admin-origin.js"></script></head>')
    .replace(/(href=")(\/(?:favicon[^"]*|icons\/[^"]*|sitemap\.xml|robots\.txt|catalog\/|"))/g,(match,prefix,target)=>target==='/"'?prefix+'https://miezadelivery.com/"':prefix+"https://miezadelivery.com"+target)
    .replace(/name="robots" content="noindex, follow"/g,'name="robots" content="noindex, nofollow"');
  for(const m of body.matchAll(/(?:src|href)\s*=\s*["']((?:js|css)\/[\w.-]+)(?:\?[^"']*)?["']/g)){
    const asset=m[1];if(!files.has(asset))files.set(asset,await fs.readFile(path.join(root,asset),"utf8"));
  }
  // The public marketplace link must not navigate to the backend health route.
  body=body.replace(/href="\/"(?= target=)/g,'href="https://miezadelivery.com/"');
  files.set(name,body);
}
files.set("js/admin-origin.js",`"use strict";
window.MIEZA_ADMIN_ISOLATED=true;
localStorage.removeItem("adminToken");localStorage.removeItem("adminUser");
// Only a non-secret marker is added; the browser attaches the host-only cookie.
if(!location.pathname.endsWith("admin-login.html"))sessionStorage.setItem("adminToken","cookie-session");
`);
files.set("service-worker.js",`self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push",e=>e.waitUntil((async()=>{const d=e.data?.json()||{};await self.registration.showNotification(String(d.title||"Mieza admin"),{body:String(d.body||""),icon:"https://miezadelivery.com/icons/notification-icon.png?v=2",data:{path:"/admin-dashboard.html"}})})()));
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(self.clients.openWindow("/admin-dashboard.html"));});
`);
// Exact inventory, no backend source or arbitrary project directories served.
const index=JSON.stringify([...files.keys()].sort(),null,2)+"\n";
files.set("manifest.json",index);
let changed=[];
for(const [name,body] of files){
  const target=path.join(dest,name);const previous=await fs.readFile(target,"utf8").catch(()=>null);
  if(previous!==body){changed.push(name);if(!process.argv.includes("--check")){await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,body);}}
}
if(process.argv.includes("--check")&&changed.length){console.error("MIEZA_ADMIN_BUNDLE_STALE",changed.join(", "));process.exitCode=1;}else console.log("MIEZA_ADMIN_BUNDLE_OK",files.size,"files");
