// Network-first application: never serve stale HTML, scripts or styles.
self.addEventListener("install", e => e.waitUntil(self.skipWaiting()));
self.addEventListener("activate", e => e.waitUntil((async()=>{for(const key of await caches.keys()) if(key.startsWith("mieza-cache")) await caches.delete(key); await self.clients.claim();})()));
self.addEventListener("fetch", e => {if(e.request.method!=="GET" || new URL(e.request.url).origin!==self.location.origin)return; e.respondWith(fetch(e.request,{cache:"no-store"}));});
