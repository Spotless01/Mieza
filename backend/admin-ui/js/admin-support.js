"use strict";
(async()=>{
  const $=id=>document.getElementById(id),status=t=>$("supportStatus").textContent=t;
  $("supportLogout").addEventListener("click",logoutAdmin);
  if(window.MIEZA_ADMIN_ISOLATED!==true){status("Open the secure Mieza administrator portal.");return;}
  const admin=await verifyAdminAccess(["owner","cofounder","staff","support"]);
  if(!admin)return;
  if(!admin.mfaEnabled){status("Set up two-factor authentication in Account security first.");return;}
  $("supportBack").hidden=admin.role==="support";
  $("supportOwnerHint").hidden=admin.role!=="owner";
  const API="/api/admin/support",random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
  const viewNames={waiting:"Waiting",assigned:"Assigned",resolved:"Resolved"};
  const alerts={pending:"SMS status pending",sending:"SMS submission not confirmed",accepted:"SMS accepted by provider",partial:"Some SMS alerts accepted",unconfirmed:"SMS not confirmed",disabled:"SMS alerts off",limited:"Daily SMS limit reached",no_numbers:"No support lines configured"};
  let view="waiting",selected="",thread=null,rows=[],busy=false,authorized=false,pending=null,lastActivity=Date.now(),rendered="";
  const list=$("supportList"),messages=$("supportMessages"),field=$("supportReplyText");
  async function request(path="",method="GET",body){
    const res=await fetch(API+path,{method,credentials:"same-origin",cache:"no-store",headers:{Authorization:"Bearer cookie-session",...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const d=await res.json().catch(()=>null);if(!res.ok||!d){const e=Error(d?.message||"Unable to complete support request.");e.status=res.status;throw e;}return d;
  }
  const date=v=>new Date(v).toLocaleString();
  function buttons(){
    $("supportRefresh").disabled=busy;
    document.querySelectorAll("#supportWorkspace button").forEach(b=>{if(b.id!=="supportReplySend")b.disabled=busy||!authorized;});
    const canReply=thread?.state==="assigned"&&thread?.assignedToMe&&thread.count<80;
    $("supportReply").hidden=!canReply;$("supportReplySend").disabled=busy||!canReply||!authorized;
    $("supportRelease").hidden=!(thread?.state==="assigned"&&(thread.assignedToMe||admin.role==="owner"));
    $("supportResolve").hidden=$("supportRelease").hidden;
  }
  function clearThread(){
    selected="";thread=null;pending=null;rendered="";messages.replaceChildren();field.value="";$("supportThread").hidden=true;$("supportEmpty").hidden=false;$("supportThreadState").textContent="";buttons();
  }
  function drawThread(d){
    thread=d;selected=d.id;$("supportThread").hidden=false;$("supportEmpty").hidden=true;
    $("supportThreadState").textContent=viewNames[d.state]||"";
    const next=JSON.stringify(d.messages);
    if(next!==rendered){
      const bottom=messages.scrollHeight-messages.scrollTop-messages.clientHeight<70;messages.replaceChildren();
      for(const m of d.messages){const el=document.createElement("div");el.className="support-bubble"+(m.sender==="support"?" mine":"");const who=document.createElement("strong");who.textContent=m.sender==="support"?"Mieza support":"Customer";const p=document.createElement("p");p.textContent=m.text;const time=document.createElement("small");time.textContent=date(m.at);el.append(who,p,time);messages.append(el);}rendered=next;if(bottom||pending)messages.scrollTop=messages.scrollHeight;
    }
    if(pending&&d.messages.some(m=>m.sender==="support"&&m.id===pending.id&&m.text===pending.text)){if(field.value.trim()===pending.text)field.value="";pending=null;}
    $("supportThreadNotice").textContent=d.state==="assigned"?(d.assignedToMe?(d.count>=80?"Message limit reached. Resolve this chat or use another contact channel.":"You are handling this chat."):"Another agent is handling this conversation."):d.state==="resolved"?"This conversation is closed.":"Claim this conversation from the queue to reply.";
    buttons();
  }
  function drawList(d){
    rows=d.chats;authorized=true;$("supportWorkspace").hidden=false;
    $("supportAlertState").textContent=d.smsEnabled?"SMS alerts enabled · up to "+d.alertLimit+" new chat alerts per UTC day (per configured line).":"SMS alerts off · the inbox still receives every saved chat.";
    $("supportLineState").textContent=d.lineCount+" configured support line"+(d.lineCount===1?"":"s")+".";
    $("supportCount").textContent=rows.length+(rows.length===100?" (showing first 100)":"")+" "+viewNames[view].toLowerCase();
    list.replaceChildren();
    if(!rows.length){const p=document.createElement("p");p.textContent="No conversations in this queue.";list.append(p);}
    for(const row of rows){
      const el=document.createElement("article");el.className="support-row";const title=document.createElement("strong");title.textContent="Chat "+row.id.slice(0,8).toUpperCase();
      const sub=document.createElement("p");sub.textContent=date(row.updatedAt)+" · "+row.count+" message"+(row.count===1?"":"s")+(row.assignedToMe?" · Assigned to you":"");
      const alert=document.createElement("p");alert.textContent=alerts[row.alert]||"SMS status unavailable";
      const b=document.createElement("button");b.type="button";b.textContent=row.state==="waiting"?"Claim conversation":"Open conversation";b.addEventListener("click",()=>run(async()=>{
        if(pending)throw Error("Confirm the pending reply before switching conversations.");
        if(row.state==="waiting"){const data=await request("/"+row.id+"/claim","POST",{revision:row.revision});clearThread();view="assigned";tabs();drawThread(data);await loadList();}
        else{const data=await request("/"+row.id);clearThread();drawThread(data);}
        if(innerWidth<=700)$("supportThreadHeading").scrollIntoView({block:"start"});
      }));
      el.append(title,sub,alert,b);list.append(el);
    }
    buttons();
  }
  function tabs(){document.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===view)));}
  async function loadList(){drawList(await request("?view="+view));}
  async function refresh(){await loadList();if(selected){try{drawThread(await request("/"+selected));}catch(e){if(e.status===404){clearThread();status("Conversation is no longer assigned to you.");}else throw e;}}}
  function run(fn,quiet=false){
    if(busy)return;busy=true;buttons();return Promise.resolve().then(fn).then(()=>{if(!quiet)status("Support inbox up to date.");}).catch(e=>{
      if(e.status===401||e.status===403){authorized=false;clearThread();list.replaceChildren();$("supportWorkspace").hidden=true;}
      status(e.message||"Request not confirmed. Refresh and check.");
    }).finally(()=>{busy=false;buttons();});
  }
  $("supportRefresh").addEventListener("click",()=>run(refresh));
  document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>run(async()=>{if(pending)throw Error("Confirm your pending reply first.");view=b.dataset.view;tabs();clearThread();await loadList();})));
  $("supportReply").addEventListener("submit",e=>{
    e.preventDefault();if(!thread?.assignedToMe||thread.state!=="assigned")return;const text=field.value.trim();if(!text)return;
    run(async()=>{if(pending&&pending.text!==text){field.value=pending.text;throw Error("Retry the previous reply first.");}
      pending=pending||{id:random(),text};drawThread(await request("/"+selected+"/message","POST",pending));if(pending)throw Error("Reply not confirmed. Retry.");await loadList();});
  });
  for(const [id,action,msg] of [["supportRelease","release","Return this conversation to the waiting queue?"],["supportResolve","resolve","Mark this conversation resolved? The customer will not be able to send more messages in it."]]){
    $(id).addEventListener("click",()=>{if(!thread||pending||!confirm(msg))return;run(async()=>{await request("/"+selected+"/"+action,"POST",{revision:thread.revision});clearThread();view=action==="release"?"waiting":"resolved";tabs();await loadList();});});
  }
  for(const event of ["pointerdown","keydown"])document.addEventListener(event,()=>{lastActivity=Date.now();},{passive:true});
  await run(refresh);setInterval(()=>{if(!document.hidden&&Date.now()-lastActivity<5*60000)run(refresh,true);},5000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){lastActivity=Date.now();run(refresh,true);}});
  window.addEventListener("pagehide",()=>{messages.replaceChildren();list.replaceChildren();field.value="";});
  window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
})();
