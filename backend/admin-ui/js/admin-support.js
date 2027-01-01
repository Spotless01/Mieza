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
  const viewNames={waiting:"Waiting",assigned:"Assigned",awaiting_customer:"Awaiting customer",closed_no_reply:"Closed · no reply",resolved:"Resolved"};
  const alerts={pending:"SMS status pending",sending:"SMS submission not confirmed",accepted:"SMS accepted by provider",partial:"Some SMS alerts accepted",unconfirmed:"SMS not confirmed",disabled:"SMS alerts off",limited:"Daily SMS limit reached",no_numbers:"No support lines configured"};
  let view="waiting",selected="",thread=null,rows=[],busy=false,authorized=false,pending=null,lastActivity=Date.now(),rendered="",listRendered="",pollBusy=false,epoch=0;
  const list=$("supportList"),messages=$("supportMessages"),field=$("supportReplyText"),cards=new Map();
  async function request(path="",method="GET",body){
    const res=await fetch(API+path,{method,credentials:"same-origin",cache:"no-store",headers:{Authorization:"Bearer cookie-session",...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const d=await res.json().catch(()=>null);if(!res.ok||!d){const e=Error(d?.message||"Unable to complete support request.");e.status=res.status;throw e;}return d;
  }
  const date=v=>new Date(v).toLocaleString();
  function buttons(){
    $("supportRefresh").disabled=busy;
    document.querySelectorAll("#supportWorkspace button").forEach(b=>{if(b.id!=="supportReplySend")b.disabled=busy||!authorized;});
    const active=["assigned","awaiting_customer"].includes(thread?.state);
    const canReply=active&&thread?.assignedToMe&&thread.count<80;
    $("supportReply").hidden=!canReply;$("supportReplySend").disabled=busy||!canReply||!authorized;
    $("supportRelease").hidden=!(active&&(thread.assignedToMe||admin.role==="owner"));
    $("supportResolve").hidden=$("supportRelease").hidden;
    $("supportCloseNoReply").hidden=thread?.state!=="awaiting_customer"||$("supportRelease").hidden;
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
    $("supportThreadNotice").textContent=["assigned","awaiting_customer"].includes(d.state)?(d.assignedToMe?(d.count>=80?"Message limit reached. Resolve this chat or use another contact channel.":d.state==="awaiting_customer"?"Reply saved. Waiting for the customer; they can reply when they return.":"You are handling this chat."):"Another agent is handling this conversation."):d.state==="resolved"?"This conversation is resolved.":d.state==="closed_no_reply"?"Closed without a customer response; not recorded as resolved.":"Claim this conversation from the queue to reply.";
    buttons();
  }
  function drawList(d){
    rows=d.chats;authorized=true;$("supportWorkspace").hidden=false;
    $("supportAlertState").textContent=d.smsEnabled?"SMS alerts enabled · up to "+d.alertLimit+" new chat alerts per UTC day (per configured line).":"SMS alerts off · the inbox still receives every saved chat.";
    $("supportLineState").textContent=d.lineCount+" configured support line"+(d.lineCount===1?"":"s")+".";
    $("supportCount").textContent=rows.length+(rows.length===100?" (showing first 100)":"")+" "+viewNames[view].toLowerCase();
    const fingerprint=JSON.stringify([view,rows]);
    if(fingerprint===listRendered){buttons();return;}
    listRendered=fingerprint;
    const ids=new Set(rows.map(row=>row.id));
    for(const [id,card] of cards)if(!ids.has(id)){card.el.remove();cards.delete(id);}
    if(!rows.length){if(!list.firstElementChild){const p=document.createElement("p");p.textContent="No conversations in this queue.";list.append(p);}}
    else{
      if(list.firstElementChild?.tagName==="P")list.firstElementChild.remove();
      for(let i=0;i<rows.length;i++){
        const row=rows[i];let card=cards.get(row.id);
        if(!card){
          const el=document.createElement("article");el.className="support-row";
          const title=document.createElement("strong"),sub=document.createElement("p"),alert=document.createElement("p"),b=document.createElement("button");
          b.type="button";b.dataset.chatId=row.id;
          card={el,title,sub,alert,b,row};cards.set(row.id,card);
          b.addEventListener("click",()=>run(async()=>{
            if(pending)throw Error("Confirm the pending reply before switching conversations.");
            const current=card.row;
            if(current.state==="waiting"){const data=await request("/"+current.id+"/claim","POST",{revision:current.revision});clearThread();view="assigned";tabs();drawThread(data);await loadList();}
            else{const data=await request("/"+current.id);clearThread();drawThread(data);}
            if(innerWidth<=700)$("supportThreadHeading").scrollIntoView({block:"start"});
          }));
          el.append(title,sub,alert,b);
        }
        card.row=row;
        card.title.textContent="Chat "+row.id.slice(0,8).toUpperCase();
        card.sub.textContent=date(row.updatedAt)+" · "+row.count+" message"+(row.count===1?"":"s")+(row.assignedToMe?" · Assigned to you":"");
        card.alert.textContent=alerts[row.alert]||"SMS status unavailable";
        const label=row.state==="waiting"?"Claim conversation":"Open conversation";
        if(card.b.textContent!==label)card.b.textContent=label;
        if(list.children[i]!==card.el)list.insertBefore(card.el,list.children[i]||null);
      }
    }
    buttons();
  }
  function tabs(){document.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===view)));}
  async function loadList(){drawList(await request("?view="+view));}
  async function refresh(){await loadList();if(selected){try{drawThread(await request("/"+selected));}catch(e){if(e.status===404){clearThread();status("Conversation is no longer assigned to you.");}else throw e;}}}
  function handleError(e,quiet=false){
    if(e.status===401||e.status===403){authorized=false;clearThread();listRendered="";cards.clear();list.replaceChildren();$("supportWorkspace").hidden=true;status(e.message);return;}
    if(!quiet)status(e.message||"Request not confirmed. Refresh and check.");
  }
  // Background reads never acquire the action lock. An action invalidates
  // older polls so a late response cannot undo a successful claim or reply.
  async function poll(){
    if(busy||pollBusy)return;
    pollBusy=true;
    const generation=epoch,chosen=selected,queue=view;
    const current=()=>generation===epoch&&!busy&&chosen===selected&&queue===view;
    try{
      const data=await request("?view="+queue);
      if(!current())return;
      let detail=null,missing=false;
      if(chosen){try{detail=await request("/"+chosen);}catch(e){if(e.status===404)missing=true;else throw e;}}
      if(!current())return;
      drawList(data);
      if(missing){clearThread();status("Conversation is no longer assigned to you.");}
      else if(detail)drawThread(detail);
    }catch(e){if(current())handleError(e,true);}
    finally{pollBusy=false;}
  }
  function run(fn){
    if(busy)return;epoch++;busy=true;buttons();
    return Promise.resolve().then(fn).then(()=>status("Support inbox up to date.")).catch(e=>handleError(e)).finally(()=>{busy=false;buttons();});
  }
  $("supportRefresh").addEventListener("click",()=>run(refresh));
  document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>run(async()=>{if(pending)throw Error("Confirm your pending reply first.");view=b.dataset.view;tabs();clearThread();await loadList();})));
  $("supportReply").addEventListener("submit",e=>{
    e.preventDefault();if(!thread?.assignedToMe||!["assigned","awaiting_customer"].includes(thread.state))return;const text=field.value.trim();if(!text)return;
    run(async()=>{if(pending&&pending.text!==text){field.value=pending.text;throw Error("Retry the previous reply first.");}
      pending=pending||{id:random(),text};drawThread(await request("/"+selected+"/message","POST",pending));if(pending)throw Error("Reply not confirmed. Retry.");view=thread.state;tabs();await loadList();});
  });
  for(const [id,action,msg] of [["supportRelease","release","Return this conversation to the waiting queue?"],["supportResolve","resolve","Mark this conversation resolved? The customer will not be able to send more messages in it."],["supportCloseNoReply","close_no_reply","Close because the customer did not respond? Only use this after giving the customer reasonable time to reply. This is not a resolution."]]){
    $(id).addEventListener("click",()=>{if(!thread||pending||!confirm(msg))return;run(async()=>{await request("/"+selected+"/"+action,"POST",{revision:thread.revision});clearThread();view=action==="release"?"waiting":action==="close_no_reply"?"closed_no_reply":"resolved";tabs();await loadList();});});
  }
  for(const event of ["pointerdown","keydown"])document.addEventListener(event,()=>{lastActivity=Date.now();},{passive:true});
  await run(refresh);setInterval(()=>{if(!document.hidden&&Date.now()-lastActivity<5*60000)poll();},5000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){lastActivity=Date.now();poll();}});
  window.addEventListener("pagehide",()=>{messages.replaceChildren();list.replaceChildren();field.value="";});
  window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
})();
