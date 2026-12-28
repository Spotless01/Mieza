self.addEventListener("install",e=>e.waitUntil(self.skipWaiting()));
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("push",e=>e.waitUntil((async()=>{const d=e.data?.json()||{};await self.registration.showNotification(String(d.title||"Mieza admin"),{body:String(d.body||""),icon:"https://miezadelivery.com/icons/notification-icon.png?v=2",data:{path:"/admin-dashboard.html"}})})()));
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(self.clients.openWindow("/admin-dashboard.html"));});
