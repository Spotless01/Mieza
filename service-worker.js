// Network-first application: never serve stale HTML, scripts or styles.
self.addEventListener("push",e=>{e.waitUntil((async()=>{const d=e.data.json();await self.registration.showNotification(d.title,{body:d.body,...(d.image?{image:d.image}:{}),icon:"/icons/notification-icon.png?v=2",data:{path:d.path}});if(navigator.setAppBadge)await navigator.setAppBadge(1).catch(()=>{});})())});
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil((async()=>{const u=new URL(e.notification.data.path,self.location.origin);if(u.origin===self.location.origin)await self.clients.openWindow(u.href);if(navigator.clearAppBadge)await navigator.clearAppBadge().catch(()=>{});})())});
self.addEventListener("install", e => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", e => e.waitUntil((async()=>{for(const key of await caches.keys()) if(key.startsWith("mieza-cache")) await caches.delete(key); await self.clients.claim();})()));
self.addEventListener("fetch", e => {if(e.request.method!=="GET" || new URL(e.request.url).origin!==self.location.origin)return; e.respondWith(fetch(e.request,{cache:"no-store"}));});
