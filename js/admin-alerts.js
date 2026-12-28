(() => {
 const button=document.getElementById('adminAlertToggle'); if(!button)return;
 const api='https://mieza.onrender.com/api/web-push';
 const headers=()=>({'Content-Type':'application/json',Authorization:'Bearer '+sessionStorage.getItem('adminToken')});
 async function sync(ask=false){
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)) throw Error('Push notifications are not supported on this device.');
  if(ask && Notification.permission!=='granted') await Notification.requestPermission();
  if(Notification.permission!=='granted') throw Error('Allow notifications in your device settings.');
  const reg=await navigator.serviceWorker.register('/service-worker.js'); await navigator.serviceWorker.ready;
  let sub=await reg.pushManager.getSubscription();
  if(!sub){const r=await fetch(api+'/key');const {key}=await r.json();if(!key)throw Error('Push unavailable');const k=key.replace(/-/g,'+').replace(/_/g,'/');sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(k.padEnd(Math.ceil(k.length/4)*4,'=')),c=>c.charCodeAt(0))});}
  const r=await fetch(api+'/admin-subscribe',{method:'POST',headers:headers(),body:JSON.stringify(sub.toJSON())});if(!r.ok)throw Error('Unable to register admin alerts');
  localStorage.setItem('miezaAdminAlerts','on');button.textContent='Admin alerts enabled';
 }
 button.onclick=()=>sync(true).catch(e=>alert(e.message));
 if(localStorage.getItem('miezaAdminAlerts')==='on')sync().catch(console.warn);
 window.addEventListener('online',()=>{if(localStorage.getItem('miezaAdminAlerts')==='on')sync().catch(console.warn);});
 window.disableMiezaAdminAlerts=async()=>{localStorage.removeItem('miezaAdminAlerts');const reg=await navigator.serviceWorker.getRegistration();const sub=await reg?.pushManager.getSubscription();if(sub)await fetch(api+'/admin-unsubscribe',{method:'POST',headers:headers(),body:JSON.stringify({endpoint:sub.endpoint})});};
})();