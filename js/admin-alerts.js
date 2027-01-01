(() => {
 "use strict";
 const button=document.getElementById("adminAlertToggle");
 if(!button)return;
 const status=document.getElementById("adminAlertStatus"),cancel=document.getElementById("adminAlertCancel");
 const api="https://mieza.onrender.com/api/web-push";
 const headers=()=>({"Content-Type":"application/json",Authorization:"Bearer "+sessionStorage.getItem("adminToken")});
 let account=null,busy=false,enabled=false,desired=false,started=false;
 const key=()=>"miezaAdminAlerts:v2:"+account;
 const store=value=>{try{localStorage.setItem(key(),value);}catch{}};
 const supported=()=>window.isSecureContext&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
 function render(message=""){
   button.disabled=!account||busy||!supported();
   button.textContent=busy?"Checking alerts…":enabled?"Disable admin alerts":desired?"Retry admin alerts":"Enable admin alerts";
   button.setAttribute("aria-pressed",String(enabled));
   cancel.hidden=!desired||enabled;cancel.disabled=busy||!account;
   status.textContent=message||(!supported()?"Notifications are not supported here. On iPhone, use the installed Home Screen app.":enabled?"Admin alerts enabled on this device.":desired?"Preference saved. Alerts are not yet connected.":"Admin alerts are off on this device.");
 }
 async function request(path,body){
   const options={headers:headers(),cache:"no-store"};
   if(body){options.method="POST";options.body=JSON.stringify(body);}
   const controller=new AbortController();let timeout;
   try{
     const deadline=new Promise((_,reject)=>{timeout=setTimeout(()=>{controller.abort();reject(Error("Alert connection timed out. Please try again."));},20000);});
     const response=await Promise.race([fetch(api+path,{...options,signal:controller.signal}),deadline]);
     if(!response.ok)throw Error(response.status===401||response.status===403?"Sign in again to connect alerts.":"Unable to update alerts. Please try again.");
     return response;
   }finally{clearTimeout(timeout);}
 }
 async function sync(ask){
   if(busy||!account||!supported())return;
   busy=true;enabled=false;render();
   let message="";
   try{
     if(ask&&Notification.permission==="default")await Notification.requestPermission();
     if(Notification.permission!=="granted")throw Error("Allow notifications in your browser or device settings, then retry.");
     const reg=await navigator.serviceWorker.register("/service-worker.js");
     await navigator.serviceWorker.ready;
     let sub=await reg.pushManager.getSubscription();
     if(!sub){
       // Apple/Safari may require activation for a new subscription. A failed
       // silent restore remains pending and can be retried by the user.
       const {key:publicKey}=await (await request("/key")).json();
       if(!publicKey)throw Error("Push notifications are not configured.");
       const k=publicKey.replace(/-/g,"+").replace(/_/g,"/");
       sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(k.padEnd(Math.ceil(k.length/4)*4,"=")),c=>c.charCodeAt(0))});
     }
     await request("/admin-subscribe",{...sub.toJSON(),accountId:account});
     desired=true;store("on");enabled=true;
   }catch(e){message=e.message||"Alerts could not connect.";}
   finally{busy=false;render(message);}
 }
 async function disable(){
   if(busy||!account)return;
   busy=true;render();let message="";
   try{
     const reg=await navigator.serviceWorker.getRegistration(),sub=await reg?.pushManager.getSubscription();
     if(sub){
       await request("/admin-unsubscribe",{...sub.toJSON(),accountId:account});
       // This is the isolated admin origin. Remove the browser subscription too.
       await sub.unsubscribe().catch(()=>{});
     }
     desired=false;enabled=false;store("off");
   }catch(e){message="Could not confirm that alerts were disabled. Retry or revoke notification permission in your browser.";}
   finally{busy=false;render(message); }
 }
 // The dashboard calls this only after /admin-auth/me verifies the account.
 window.initializeMiezaAdminAlerts=admin=>{
   if(started||!admin||!["owner","cofounder","staff"].includes(admin.role)||!/^[a-f0-9]{24}$/i.test(String(admin.id)))return;
   started=true;account=String(admin.id);
   try{desired=localStorage.getItem(key())==="on";}catch{}
   render();if(desired&&supported()&&Notification.permission==="granted")void sync(false);
 };
 button.addEventListener("click",()=>{
   if(enabled){void disable();return;}
   desired=true;store("on");void sync(true);
 });
 cancel.addEventListener("click",()=>void disable());
 window.addEventListener("online",()=>{if(desired&&!enabled&&supported()&&Notification.permission==="granted")void sync(false);});
 render("Checking your account…");
})();
