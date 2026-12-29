"use strict";
(async()=>{
  const $=id=>document.getElementById(id);
  const notice=message=>{$("gate").textContent=message;};
  if(window.MIEZA_ADMIN_ISOLATED!==true){notice("Open the secure Mieza administrator portal.");return;}
  const admin=await verifyAdminAccess(["owner"]);
  if(!admin)return;
  if(!admin.mfaEnabled){notice("Enroll in MFA in Account security, then sign in again.");return;}
  const endpoint="/api/admin/delivery-partners";
  const request=async(path="",method="GET")=>{
    const res=await fetch(endpoint+path,{method,credentials:"same-origin",cache:"no-store",
      headers:{Authorization:"Bearer cookie-session",...(method==="POST"?{"Content-Type":"application/json"}:{})},
      ...(method==="POST"?{body:"{}"}:{}),signal:AbortSignal.timeout(16000)});
    const data=await res.json();
    if(!res.ok)throw Error((typeof data.message==="string"?data.message:"Sandbox request failed.")+(typeof data.code==="string"?" ("+data.code+")":""));
    return data;
  };
  let state,busy=false,access=false;
  function render(){
    if(!state)return;
    const ready=access&&!busy&&state.enabled&&state.configured;
    $("mode").textContent=state.enabled?"Sandbox enabled":"Sandbox disabled";
    $("credentials").textContent=state.configured?"Configured":"Not configured";
    $("webhook").textContent=state.webhook?state.webhook.event+" · "+new Date(state.webhook.receivedAt).toLocaleString():state.webhookConfigured?"Awaiting signed test":"Not configured";
    $("bookings").textContent=state.slots.filter(x=>x.bookingState==="booked").length+" / 3";
    $("reads").textContent=state.slots.some(x=>x.readAt)?"Confirmed":"Not yet tested";
    $("health").disabled=!ready;$("refresh").disabled=busy;
    const container=$("tests");container.replaceChildren();
    state.slots.forEach((t,i)=>{
      const section=document.createElement("article");section.className="test";
      const title=document.createElement("h3");title.textContent="Test "+(i+1);
      const details=document.createElement("p");details.textContent=[
        "Booking: "+(t.bookingState==="unknown"?"Unconfirmed — retry same reference":t.bookingState==="booked"?"Confirmed":"Not created"),
        t.reference?"Reference: "+t.reference:"",
        t.remoteOrderId?"Dawurobo: "+t.remoteOrderId:"",
        t.providerStatus?"Provider status: "+t.providerStatus:"",
        t.estimate!=null?"Sandbox estimate: GH₵"+Number(t.estimate).toFixed(2):"",
        t.pickupDate?"Pickup date: "+t.pickupDate:"",
        t.deferred?"Provider deferred the date":"",
        t.cancelledAt?"Cancellation requested — read status to confirm":"",
        t.lastError?"Last result: "+t.lastError:""
      ].filter(Boolean).join("\n");
      const actions=document.createElement("div");actions.className="actions";
      for(const [action,label] of [["estimate","Estimate"],["create",t.bookingState==="unknown"?"Retry booking":"Create"],["get","Read"],["track","Track"],["cancel","Cancel"]]){
        const button=document.createElement("button");button.type="button";button.textContent=label;
        if(action!=="create")button.className="secondary";
        button.disabled=!ready||(action==="create"&&!!t.remoteOrderId)||(["get","track","cancel"].includes(action)&&!t.remoteOrderId)||(action==="cancel"&&!!t.cancelledAt);
        button.addEventListener("click",()=>{
          if(["create","cancel"].includes(action)&&!confirm((action==="create"?"Create or retry":"Cancel")+" this synthetic sandbox booking?"))return;
          run("/tests/"+t.slot+"/"+action);
        });actions.append(button);
      }
      section.append(title,details,actions);container.append(section);
    });
  }
  async function run(path){
    if(busy)return;busy=true;render();notice("Contacting Dawurobo sandbox…");
    let message;
    try{await request(path,"POST");message="Sandbox request completed. No live marketplace order was changed.";}
    catch(err){message=err.message;}
    try{state=await request();access=true;}catch{access=false;message+=" Refresh status or sign in again.";}
    busy=false;render();notice(message);
  }
  async function refresh(){
    if(busy)return;busy=true;render();notice("Loading sandbox status…");
    try{state=await request();access=true;notice("Live dispatch is locked. Existing delivery operations are unaffected.");$("workspace").hidden=false;}
    catch(err){access=false;notice(err.message);}
    busy=false;render();
  }
  $("refresh").addEventListener("click",refresh);
  $("health").addEventListener("click",()=>run("/health"));
  await refresh();
})();
