// Network-first application: never serve stale HTML, scripts or styles.
const SUPPORT_PATH="/index.html#support-chat";
self.addEventListener("push",e=>{e.waitUntil((async()=>{
  let d;try{d=e.data?.json();}catch{return;}
  if(!d||typeof d.title!=="string"||typeof d.body!=="string")return;
  const support=d.kind==="support_reply";
  if(support&&d.path!==SUPPORT_PATH)return;
  // Only the dedicated support payload uses the fixed tag; marketing and
  // existing admin notifications retain their normal presentation.
  await self.registration.showNotification(support?"Mieza Customer Support":d.title,{
    body:support?"Our support team has responded to your message. Tap to continue your conversation.":d.body,
    ...(!support&&d.image?{image:d.image}:{}),
    icon:"/icons/notification-icon.png?v=2",
    ...(support?{tag:"mieza-support-reply",renotify:false}:{}),
    data:{path:support?SUPPORT_PATH:d.path}
  });
  if(navigator.setAppBadge)await navigator.setAppBadge(1).catch(()=>{});
})())});
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil((async()=>{
  try{
    const path=e.notification.data?.path;
    if(typeof path==="string"){
      const u=new URL(path,self.location.origin);
      if(u.origin===self.location.origin)await self.clients.openWindow(u.href);
    }
  }catch{}
  if(navigator.clearAppBadge)await navigator.clearAppBadge().catch(()=>{});
})())});
self.addEventListener("install", e => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", e => e.waitUntil((async()=>{for(const key of await caches.keys()) if(key.startsWith("mieza-cache")) await caches.delete(key); await self.clients.claim();})()));
self.addEventListener("fetch", e => {if(e.request.method!=="GET" || new URL(e.request.url).origin!==self.location.origin)return; e.respondWith(fetch(e.request,{cache:"no-store"}));});
