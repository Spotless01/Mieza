(()=>{
  "use strict";
  const API="https://mieza.onrender.com/api/support",KEY="miezaSupportChat:v1",FALLBACK="+233551836194";
  const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,"0")).join("");
  let token="",storageOK=true,chat=null,pending=null,busy=false,opened=false,timer;
  try{const stored=sessionStorage.getItem(KEY);if(/^[a-f0-9]{64}$/.test(stored||""))token=stored;}catch{storageOK=false;}
  const save=value=>{token=value;try{value?sessionStorage.setItem(KEY,value):sessionStorage.removeItem(KEY);}catch{storageOK=false;}};
  const launcher=document.createElement("button");launcher.id="miezaHelpButton";launcher.type="button";launcher.className="mieza-help-launcher";launcher.setAttribute("aria-haspopup","dialog");launcher.setAttribute("aria-controls","miezaHelpDialog");launcher.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.5-.7L3 21l1.7-5A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 12h.01M12 12h.01M16 12h.01" stroke-linecap="round" stroke-width="3"/></svg><span>Need Help?</span>';
  const dialog=document.createElement("dialog");dialog.id="miezaHelpDialog";dialog.className="mieza-help-dialog";dialog.setAttribute("aria-labelledby","miezaHelpHeading");
  dialog.innerHTML='<header class="mieza-help-header"><div><h2 id="miezaHelpHeading">Mieza support</h2><p id="miezaHelpState">Here to help</p></div><button id="miezaHelpClose" type="button" aria-label="Close chat">×</button></header><div class="mieza-help-body"><div id="miezaHelpMessages" class="mieza-help-messages" role="log" aria-live="polite" aria-label="Chat messages"><div class="mieza-help-bubble"><strong>Mieza</strong><p>Hi! Welcome to Mieza. How can we help you today? Tell us what happened and our support team will respond here.</p></div></div><p id="miezaHelpNotice" role="status" class="mieza-help-notice"></p><form id="miezaHelpForm"><label class="mieza-help-sr" for="miezaHelpText">Your message</label><textarea id="miezaHelpText" rows="2" maxlength="1200" placeholder="Tell us how we can help…" required></textarea><button id="miezaHelpSend" type="submit">Send</button></form><p class="mieza-help-privacy">Please never share PINs, passwords, OTPs or full payment details. Chat history is kept for up to 30 days. Keep this tab to receive replies.</p><div id="miezaHelpContacts" class="mieza-help-contacts"></div><button class="mieza-help-reset" id="miezaHelpReset" type="button" hidden>Forget this chat on this device</button></div>';
  document.body.classList.add("mieza-support-widget");document.body.append(launcher,dialog);
  const $=id=>document.getElementById(id),msg=$("miezaHelpMessages"),form=$("miezaHelpForm"),field=$("miezaHelpText"),send=$("miezaHelpSend"),notice=$("miezaHelpNotice"),state=$("miezaHelpState"),reset=$("miezaHelpReset");
  let rendered="";
  const validPhone=v=>typeof v==="string"&&/^\+233[235]\d{8}$/.test(v);
  function contacts(numbers){
    const el=$("miezaHelpContacts");el.replaceChildren();const number=numbers.find(validPhone)||FALLBACK;
    const call=document.createElement("a");call.href="tel:"+number;call.textContent="Call "+number;const wa=document.createElement("a");wa.href="https://wa.me/"+number.slice(1)+"?text="+encodeURIComponent("Hello Mieza, I need assistance.");wa.target="_blank";wa.rel="noopener noreferrer";wa.textContent="WhatsApp";el.append(call,wa);
    for(const n of numbers.filter(validPhone).slice(1,5)){const a=document.createElement("a");a.href="tel:"+n;a.textContent="Call "+n;el.append(a);}
  }
  contacts([FALLBACK]);
  const say=t=>notice.textContent=t;
  function buttons(){send.disabled=busy||chat?.state==="resolved"||chat?.count>=80;field.disabled=chat?.state==="resolved"||chat?.count>=80;reset.hidden=!token;}
  function apply(data){
    if(!data||!["waiting","assigned","resolved"].includes(data.state)||!Array.isArray(data.messages))throw Error("Invalid chat response.");
    chat=data;state.textContent={waiting:"Waiting for support",assigned:"Support agent connected",resolved:"Conversation resolved"}[data.state];
    const fingerprint=JSON.stringify(data.messages);
    if(fingerprint!==rendered){
      const bottom=msg.scrollHeight-msg.scrollTop-msg.clientHeight<70;while(msg.children.length>1)msg.lastChild.remove();
      for(const m of data.messages){if(!["customer","support"].includes(m.sender)||typeof m.text!=="string")continue;const bubble=document.createElement("div");bubble.className="mieza-help-bubble"+(m.sender==="customer"?" mieza-help-mine":"");const who=document.createElement("strong");who.textContent=m.sender==="customer"?"You":"Mieza support";const p=document.createElement("p");p.textContent=m.text;bubble.append(who,p);msg.append(bubble);}rendered=fingerprint;if(bottom||pending)msg.scrollTop=msg.scrollHeight;
    }
    if(pending&&data.messages.some(m=>m.sender==="customer"&&m.id===pending.id&&m.text===pending.text)){if(field.value.trim()===pending.text)field.value="";pending=null;}
    say(data.state==="waiting"?"Your message is saved. A team member will reply when available.":data.state==="resolved"?"This chat is closed. You can start another conversation after forgetting this chat.":data.count>=80?"Message limit reached. Please contact a support line.":"");
    buttons();
  }
  async function request(path,method="GET",body){
    const response=await fetch(API+path,{method,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{...(token&&path!=="/contact"?{Authorization:"Support "+token}:{}),...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const data=await response.json().catch(()=>null);if(!response.ok||!data){const error=Error(data?.message||"Support is temporarily unavailable.");error.status=response.status;throw error;}return data;
  }
  function clear(){save("");chat=null;pending=null;rendered="";while(msg.children.length>1)msg.lastChild.remove();field.value="";state.textContent="Here to help";say("");buttons();}
  async function refresh(){
    if(!opened||document.hidden||!token||busy)return;
    busy=true;buttons();try{apply(await request("/chat"));}catch(e){if(e.status===404&&!pending){clear();say("This conversation is no longer available. You can start a new one.");}else if(e.status!==404)say("Could not refresh. Your chat has not been deleted. Try again or use a support line.");}finally{busy=false;buttons();}
  }
  launcher.addEventListener("click",()=>{
    if(opened)return;
    if(typeof dialog.showModal!=="function"){location.href="tel:"+FALLBACK;return;}
    opened=true;dialog.showModal();buttons();say(storageOK?"":"Chat cannot be saved across page reloads on this device.");
    request("/contact").then(d=>{if(Array.isArray(d.phones))contacts(d.phones);}).catch(()=>{});
    refresh();timer=setInterval(refresh,5000);
  });
  $("miezaHelpClose").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("close",()=>{opened=false;clearInterval(timer);launcher.focus();});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(busy||chat?.state==="resolved"||chat?.count>=80)return;
    const text=field.value.trim();if(!text||text.length>1200)return;
    if(pending&&pending.text!==text){say("Please retry your previous message or wait for confirmation before changing it.");field.value=pending.text;return;}
    try{if(!token)save(random(32));if(!pending)pending={id:random(16),text};}catch{say("Secure chat is unavailable. Please call or use WhatsApp.");return;}
    busy=true;buttons();say("Sending…");
    try{const result=await request(chat?"/chat/message":"/chat","POST",pending);apply(result);if(pending)say("Message not confirmed. Press Send to retry.");}
    catch(e){say(e.status===429?"Support is busy. Please wait or use a support line.":"Message not confirmed. Press Send to retry or use a support line.");}
    finally{busy=false;buttons();}
  });
  reset.addEventListener("click",()=>{if(busy)return;if(confirm("Forget this chat? You will lose access to its replies on this device."))clear();});
})();
