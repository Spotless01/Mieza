(()=>{
  "use strict";
  const API="https://mieza.onrender.com/api/support",KEY="miezaSupportChat:v1",REMEMBER="miezaSupportChat:v2",DAY=86400000,PREF="mieza_notification_preference",DEEP_LINK="#support-chat",FALLBACK="+233551836194";
  const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,"0")).join("");
  let token="",expiresAt=0,seen="",storageOK=true,rememberOK=true,remember=true,chat=null,pending=null,busy=false,pollBusy=false,epoch=0,opened=false,timer;
  const validToken=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
  function remembered(){
    try{
      const data=JSON.parse(localStorage.getItem(REMEMBER)||"null");
      if(validToken(data?.token)&&Number.isSafeInteger(data.expiresAt)&&data.expiresAt>Date.now()&&data.expiresAt<=Date.now()+30*DAY)return data;
      if(data)localStorage.removeItem(REMEMBER);
    }catch{rememberOK=false;}
    return null;
  }
  const saved=remembered();
  try{const stored=sessionStorage.getItem(KEY);if(validToken(stored))token=stored;}catch{storageOK=false;}
  if(!token&&saved)token=saved.token;
  if(saved?.token===token){expiresAt=saved.expiresAt;seen=/^[a-f0-9]{32}$/.test(saved.seen||"")?saved.seen:"";}
  else if(token){remember=false;expiresAt=Date.now()+30*DAY;} // legacy tab-only chat: require explicit opt-in
  function persist(){
    try{token?sessionStorage.setItem(KEY,token):sessionStorage.removeItem(KEY);}catch{storageOK=false;}
    if(!remember||!token||!expiresAt||!rememberOK)return;
    try{
      // Do not persist conversations or messages. Never overwrite another
      // chat created in a separate tab; keep that conversation's key intact.
      const prior=remembered();
      if(!prior||prior.token===token)localStorage.setItem(REMEMBER,JSON.stringify({token,expiresAt,seen}));
      else remember=false;
    }catch{rememberOK=false;}
  }
  function removeRemembered(old){
    try{if(remembered()?.token===old)localStorage.removeItem(REMEMBER);}catch{rememberOK=false;}
  }
  function save(value){
    if(!value){removeRemembered(token);token="";expiresAt=0;seen="";}
    else{token=value;expiresAt=Date.now()+30*DAY;seen="";}
    persist();
  }
  if(token)persist();
  const launcher=document.createElement("button");launcher.id="miezaHelpButton";launcher.type="button";launcher.className="mieza-help-launcher";launcher.setAttribute("aria-haspopup","dialog");launcher.setAttribute("aria-controls","miezaHelpDialog");launcher.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.5-.7L3 21l1.7-5A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01" stroke-linecap="round" stroke-width="3"/></svg><span>Need Help?</span>';
  const dialog=document.createElement("dialog");dialog.id="miezaHelpDialog";dialog.className="mieza-help-dialog";dialog.setAttribute("aria-labelledby","miezaHelpHeading");
  dialog.innerHTML='<header class="mieza-help-header"><div><h2 id="miezaHelpHeading">Mieza support</h2><p id="miezaHelpState">Here to help</p></div><button id="miezaHelpClose" type="button" aria-label="Close chat">×</button></header><div class="mieza-help-body"><div id="miezaHelpMessages" class="mieza-help-messages" role="log" aria-live="polite" aria-label="Chat messages"><div class="mieza-help-bubble"><strong>Mieza</strong><p>Hi! Welcome to Mieza. How can we help you today? Tell us what happened and our support team will respond here.</p></div></div><p id="miezaHelpNotice" role="status" class="mieza-help-notice"></p><form id="miezaHelpForm"><label class="mieza-help-sr" for="miezaHelpText">Your message</label><textarea id="miezaHelpText" rows="2" maxlength="1200" placeholder="Tell us how we can help…" required></textarea><button id="miezaHelpSend" type="submit">Send</button></form><p class="mieza-help-privacy">Please never share PINs, passwords, OTPs or full payment details. Chat history is kept for up to 30 days. Return to this browser and open Need Help? for replies. Replies are not sent by SMS.</p><label class="mieza-help-remember"><input id="miezaHelpRemember" type="checkbox"> Remember this chat on this device (turn off on shared devices)</label><p id="miezaHelpPush" class="mieza-help-privacy" role="status"></p><div id="miezaHelpContacts" class="mieza-help-contacts"></div><button class="mieza-help-reset" id="miezaHelpReset" type="button" hidden>Forget this chat on this device</button></div>';
  document.body.classList.add("mieza-support-widget");document.body.append(launcher,dialog);
  const $=id=>document.getElementById(id),msg=$("miezaHelpMessages"),form=$("miezaHelpForm"),field=$("miezaHelpText"),send=$("miezaHelpSend"),notice=$("miezaHelpNotice"),state=$("miezaHelpState"),reset=$("miezaHelpReset");
  const rememberField=$("miezaHelpRemember"),launchLabel=launcher.querySelector("span"),pushNotice=$("miezaHelpPush");
  rememberField.checked=remember&&rememberOK;rememberField.disabled=!rememberOK;
  let rendered="",pushLinked=false,pushLast=0,pushPending=false,pushQueue=Promise.resolve();
  const validPhone=v=>typeof v==="string"&&/^\+233[235]\d{8}$/.test(v);
  function contacts(numbers){
    const el=$("miezaHelpContacts");el.replaceChildren();const number=numbers.find(validPhone)||FALLBACK;
    const call=document.createElement("a");call.href="tel:"+number;call.textContent="Call "+number;const wa=document.createElement("a");wa.href="https://wa.me/"+number.slice(1)+"?text="+encodeURIComponent("Hello Mieza, I need assistance.");wa.target="_blank";wa.rel="noopener noreferrer";wa.textContent="WhatsApp";el.append(call,wa);
    for(const n of numbers.filter(validPhone).slice(1,5)){const a=document.createElement("a");a.href="tel:"+n;a.textContent="Call "+n;el.append(a);}
  }
  contacts([FALLBACK]);
  const say=t=>notice.textContent=t;
  const terminal=()=>["resolved","closed_no_reply"].includes(chat?.state);
  function buttons(){send.disabled=busy||terminal()||chat?.count>=80;field.disabled=terminal()||chat?.count>=80;reset.hidden=!token;reset.disabled=busy;reset.textContent=terminal()?"Start a new conversation":"Forget this chat on this device";rememberField.checked=remember&&rememberOK;rememberField.disabled=!rememberOK||busy;}
  function preference(){try{return localStorage.getItem(PREF);}catch{return null;}}
  function canLink(t=token){
    return !!(t&&t===token&&remember&&rememberOK&&remembered()?.token===t&&
      preference()==="enabled"&&window.isSecureContext&&"Notification" in window&&
      Notification.permission==="granted"&&navigator.serviceWorker&&"PushManager" in window);
  }
  function pushStatus(){
    pushNotice.textContent=!remember||!rememberOK?"Reply notifications require remembering this chat on a trusted device.":
      terminal()?"This conversation is closed.":
      preference()!=="enabled"?"For reply alerts, turn on the notification bell at Mieza’s home page.":
      !canLink()&&token?"Reply notifications are unavailable on this device.":
      pushLinked?"Reply notifications enabled for this chat.":pushPending?"Checking reply notifications…":
      token?"Reply notifications not linked yet. They will retry when you return.":"Reply alerts will be linked when you send your first message.";
  }
  async function browserSubscription(t){
    if(!canLink(t))return null;
    let timer;
    try{
      const work=(async()=>{
        const registration=await navigator.serviceWorker.getRegistration("/");
        const sub=await registration?.pushManager?.getSubscription();
        if(!sub||!canLink(t))return null;
        const {endpoint,keys}=sub.toJSON();
        return {endpoint,keys:{p256dh:keys?.p256dh,auth:keys?.auth}};
      })();
      return await Promise.race([work,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1500);})]);
    }catch{return null;}finally{clearTimeout(timer);}
  }
  function queuePush(fn){
    const job=pushQueue.then(fn,fn);
    pushQueue=job.catch(()=>{});
    return job;
  }
  function unlinkPush(old=token){
    if(!old)return Promise.resolve(true);
    pushLinked=false;pushLast=0;pushStatus();
    // Capture the old conversation credential; a late request cannot revoke
    // a newly created chat. Order this after any pending link operation.
    return queuePush(async()=>{
      try{await request("/chat/push/unlink","POST",{},old);return true;}
      catch{return false;}
    });
  }
  function syncPush(force=false){
    const t=token;
    if(!t||!chat||terminal()||pushPending||!canLink(t)){pushStatus();return;}
    if(!force&&Date.now()-pushLast<60000)return;
    pushLast=Date.now();pushPending=true;pushStatus();
    queuePush(async()=>{
      try{
        const details=await browserSubscription(t);
        if(!details||!canLink(t)||terminal()){if(t===token)pushLinked=false;return;}
        const result=await request("/chat/push","POST",details,t);
        if(t===token&&canLink(t))pushLinked=result.linked===true;
      }catch{if(t===token)pushLinked=false;}
      finally{pushPending=false;pushStatus();}
    }).catch(()=>{});
  }
  rememberField.addEventListener("change",()=>{
    remember=rememberField.checked;
    if(remember){persist();syncPush(true);}
    else{
      removeRemembered(token);
      unlinkPush().then(ok=>{if(!ok&&opened)say("Could not unlink reply alerts. You can turn off Mieza notifications using the bell.");});
    }
    buttons();pushStatus();if(!rememberOK)say("This browser cannot remember the chat.");
  });
  function apply(data){
    if(!data||!["waiting","assigned","awaiting_customer","resolved","closed_no_reply"].includes(data.state)||!Array.isArray(data.messages))throw Error("Invalid chat response.");
    chat=data;state.textContent={waiting:"Waiting for support",assigned:"Support agent connected",awaiting_customer:"Awaiting your reply",resolved:"Conversation resolved",closed_no_reply:"Closed · no response"}[data.state];
    const fingerprint=JSON.stringify(data.messages);
    if(fingerprint!==rendered){
      const bottom=msg.scrollHeight-msg.scrollTop-msg.clientHeight<70;while(msg.children.length>1)msg.lastChild.remove();
      for(const m of data.messages){if(!["customer","support"].includes(m.sender)||typeof m.text!=="string")continue;const bubble=document.createElement("div");bubble.className="mieza-help-bubble"+(m.sender==="customer"?" mieza-help-mine":"");const who=document.createElement("strong");who.textContent=m.sender==="customer"?"You":"Mieza support";const p=document.createElement("p");p.textContent=m.text;bubble.append(who,p);msg.append(bubble);}rendered=fingerprint;if(bottom||pending)msg.scrollTop=msg.scrollHeight;
    }
    if(pending&&data.messages.some(m=>m.sender==="customer"&&m.id===pending.id&&m.text===pending.text)){if(field.value.trim()===pending.text)field.value="";pending=null;}
    const latest=[...data.messages].reverse().find(m=>m.sender==="support");
    if(opened&&latest){seen=latest.id;persist();}
    launchLabel.textContent=!opened&&latest&&latest.id!==seen?"Need Help? · New reply":"Need Help?";
    say(data.state==="waiting"?"Your message is saved. A team member will reply when available.":terminal()?(data.state==="closed_no_reply"?"This chat was closed because support did not receive a reply. You can read the messages or start a new conversation.":"This chat is resolved. You can read the messages or start a new conversation."):data.state==="awaiting_customer"?"Support has replied. You can respond here when you are ready.":data.count>=80?"Message limit reached. Please contact a support line.":"");
    buttons();pushStatus();syncPush();
  }
  async function request(path,method="GET",body,credential=token){
    const response=await fetch(API+path,{method,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{...(credential&&path!=="/contact"?{Authorization:"Support "+credential}:{}),...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const data=await response.json().catch(()=>null);if(!response.ok||!data){const error=Error(data?.message||"Support is temporarily unavailable.");error.status=response.status;throw error;}return data;
  }
  function clear(){epoch++;save("");pushLinked=false;pushLast=0;chat=null;pending=null;rendered="";while(msg.children.length>1)msg.lastChild.remove();field.value="";state.textContent="Here to help";launchLabel.textContent="Need Help?";say("");buttons();pushStatus();}
  async function refresh(){
    if(document.hidden||!token||busy||pollBusy)return;
    pollBusy=true;const version=epoch,currentToken=token;
    const current=()=>version===epoch&&currentToken===token&&!busy;
    try{const data=await request("/chat");if(current())apply(data);}
    catch(e){if(current()){
      if(e.status===404&&!pending){clear();if(opened)say("This conversation is no longer available. You can start a new one.");}
      else if(opened&&e.status!==404)say("Could not refresh. Your chat has not been deleted. Try again or use a support line.");
    }}finally{pollBusy=false;}
  }
  launcher.addEventListener("click",()=>{
    if(opened)return;
    if(typeof dialog.showModal!=="function"){location.href="tel:"+FALLBACK;return;}
    opened=true;dialog.showModal();buttons();pushStatus();say(storageOK?"":"Chat cannot be saved across page reloads on this device.");
    request("/contact").then(d=>{if(Array.isArray(d.phones))contacts(d.phones);}).catch(()=>{});
    refresh();timer=setInterval(refresh,5000);
  });
  $("miezaHelpClose").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("close",()=>{opened=false;clearInterval(timer);launcher.focus();});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){refresh();syncPush();}});
  window.addEventListener("pageshow",e=>{if(e.persisted){refresh();syncPush();}});
  window.addEventListener("online",()=>syncPush(true));
  window.addEventListener("mieza-push-changed",()=>{if(canLink())syncPush(true);else if(token)unlinkPush();else pushStatus();});
  window.addEventListener("storage",e=>{
    if(e.key===PREF){if(canLink())syncPush(true);else if(token)unlinkPush();pushStatus();return;}
    if(e.key!==REMEMBER||!token)return;
    const saved=remembered();
    if(saved?.token!==token){remember=false;buttons();unlinkPush();pushStatus();}
    else if(saved.seen&&/^[a-f0-9]{32}$/.test(saved.seen))seen=saved.seen;
  });
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(busy||terminal()||chat?.count>=80)return;
    const text=field.value.trim();if(!text||text.length>1200)return;
    if(pending&&pending.text!==text){say("Please retry your previous message or wait for confirmation before changing it.");field.value=pending.text;return;}
    try{if(!token)save(random(32));if(!pending)pending={id:random(16),text};}catch{say("Secure chat is unavailable. Please call or use WhatsApp.");return;}
    epoch++;busy=true;buttons();say("Sending…");
    try{
      const starting=!chat,t=token,details=starting?await browserSubscription(t):null;
      const body=starting&&details&&canLink(t)?{...pending,push:details}:pending;
      const result=await request(starting?"/chat":"/chat/message","POST",body,t);
      if(t!==token)return;
      if(result.pushLinked===true&&canLink(t)){pushLinked=true;pushLast=Date.now();}
      else if(result.pushLinked===true)unlinkPush(t);
      apply(result);if(pending)say("Message not confirmed. Press Send to retry.");
    }
    catch(e){say(e.status===429?"Support is busy. Please wait or use a support line.":"Message not confirmed. Press Send to retry or use a support line.");}
    finally{busy=false;buttons();}
  });
  // One background check on return/navigation; recurring polling only while open.
  pushStatus();
  if(token)refresh();
  reset.addEventListener("click",async()=>{
    if(busy||!confirm(terminal()?"Start a new conversation? You will lose access to this chat on this device.":"Forget this chat? You will lose access to its replies on this device."))return;
    const old=token;busy=true;buttons();
    // Revoke on the server before dropping the capability. If offline, the
    // user can still forget locally, with an explicit warning about alerts.
    const ok=await unlinkPush(old);
    busy=false;
    if(token===old){clear();if(!ok)say("Chat forgotten on this device. Reply alerts could not be unlinked; turn off Mieza notifications if needed.");}
    buttons();
  });
  // The payload contains only this fixed public destination, never a chat ID
  // or capability. Use the browser's existing remembered chat.
  if(location.hash===DEEP_LINK){
    try{history.replaceState(history.state,"",location.pathname+location.search);}catch{}
    launcher.click();
    if(!token&&opened)say("No saved conversation is available on this device. You can start a new one.");
  }
})();
