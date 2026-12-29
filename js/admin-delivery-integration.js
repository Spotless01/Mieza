"use strict";
(async()=>{
  const $=id=>document.getElementById(id),status=msg=>{$("integrationStatus").textContent=msg;};
  if(window.MIEZA_ADMIN_ISOLATED!==true){status("Open the secure Mieza administrator portal.");return;}
  const admin=await verifyAdminAccess(["owner"]);
  if(!admin)return;
  if(!admin.mfaEnabled){status("Enroll in MFA in Account security, then sign in again.");return;}
  const endpoint="/api/admin/delivery-integration",sandbox="/api/admin/delivery-partners";
  const request=async(url,method="GET",body)=>{
    const res=await fetch(url,{method,credentials:"same-origin",cache:"no-store",headers:{Authorization:"Bearer cookie-session",...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(method!=="GET"?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(18000)});
    const data=await res.json().catch(()=>null);
    if(!res.ok||!data)throw Error(typeof data?.message==="string"?data.message:"Request could not be confirmed. Refresh and check the status.");
    return data;
  };
  let data=null,busy=false,accessible=false,selected="";
  const labels={coverage:"Coverage, food and parcel capabilities confirmed",commercialTerms:"Delivery rates, fees and service levels agreed",dataProtection:"Data sharing and privacy responsibilities agreed",exceptions:"Cancellation, returns, proof of delivery and escalation agreed",settlement:"Payment collection, invoicing and settlement process agreed",providerSandbox:"Sandbox requirements and test evidence reviewed"};
  const clearSecrets=()=>{
    for(const id of ["stagingKey","signingSecret","webhookSecret","credentialPassword","credentialCode","enablePassword","enableCode"])$(id).value="";
    $("reconciled").checked=false;
  };
  function closeForms(){clearSecrets();$("credentialForm").hidden=true;$("enableForm").hidden=true;}
  // Do not retain form values across navigation or browser history restoration.
  window.addEventListener("pagehide",closeForms);
  const date=v=>v?new Date(v).toLocaleString():"";
  function buttons(){
    const v=data?.vault;
    const locked=busy||!accessible||!v;
    $("integrationRefresh").disabled=busy;
    $("openCredentials").disabled=locked||!v.vaultEnabled||!v.keyReady||!v.replacementAllowed;
    $("openEnable").disabled=locked||!v.vaultEnabled||!v.configured||!v.keyReady||!v.recordExists||v.requestedEnabled||!v.serverGate;
    $("pauseSandbox").disabled=locked||!v.vaultEnabled||!v.requestedEnabled;
    $("testHealth").disabled=locked||!v.sandboxEnabled||!v.configured;
    for(const n of document.querySelectorAll("#credentialForm input,#enableForm input,#credentialForm button,#enableForm button,#reviewForm input,#reviewForm button,#reviewPartner"))n.disabled=busy||!accessible;
  }
  function renderReview(){
    const p=data?.partners.find(p=>p.id===selected);
    $("reviewForm").hidden=!p;$("reviewChecks").replaceChildren();
    if(!p){$("futureAdapter").textContent="Add a logistics company in Partner Directory before recording its review.";return;}
    $("reviewSummary").textContent=p.review.completed+" / "+p.review.total+" checks recorded · "+p.routeCount+" configured routes";
    for(const [key,label] of Object.entries(labels)){
      const l=document.createElement("label"),input=document.createElement("input"),caption=document.createElement("span");
      input.type="checkbox";input.dataset.check=key;input.checked=p.review.checks[key]===true;caption.textContent=label;l.append(input,caption);$("reviewChecks").append(l);
    }
    $("futureAdapter").textContent=p.id==="dawurobo"?"The Dawurobo staging adapter is available above. Completing the checklist does not unlock live dispatch.":"No reviewed API adapter exists for this company yet. Record its requirements while the technical integration is pending.";
  }
  function render(){
    if(!data)return;
    const v=data.vault,e=data.evidence;
    $("integrationMode").textContent=v.sandboxEnabled?"Sandbox enabled":"Sandbox paused";
    $("integrationMode").className="pill "+(v.sandboxEnabled?"ok":"neutral");
    $("credentialSource").textContent=v.vaultEnabled?"Encrypted backend vault":"Backend environment";
    $("vaultReady").textContent=!v.vaultEnabled?"Not enabled":v.keyReady?"Ready":"Key unavailable";
    $("credentialState").textContent=v.configured?"Configured · hidden":v.recordExists?"Unavailable · check vault key":"Not configured";
    $("serverGate").textContent=v.serverGate?"Allows staging":"Off";
    $("healthState").textContent=e.health?(e.health.ok?"Successful":"Not confirmed")+" · "+date(e.health.checkedAt):"Not tested for current credentials";
    $("webhookState").textContent=e.webhook?"Verified · "+date(e.webhook.receivedAt):v.webhookConfigured?"Awaiting timestamped signed test":"Not configured";
    $("vaultHint").textContent=!v.vaultEnabled?"Enable the dashboard vault once in the backend environment, or continue managing staging secrets there.":!v.keyReady?"The independent vault encryption key is missing or invalid. Check the backend environment.":!v.replacementAllowed?"Pause first and wait one minute before replacing credentials. Existing in-flight requests may finish.":"Staging credentials are write-only. Saving always leaves the sandbox paused; enable separately after reviewing the status.";
    $("openCredentials").textContent=v.recordExists?"Replace staging credentials":"Set staging credentials";
    $("testBookings").textContent=e.confirmed+" / "+e.total;$("testReads").textContent=e.read+" / "+e.total;
    $("testCancels").textContent=e.cancelConfirmed+" / "+e.total;$("testUnknown").textContent=e.unconfirmed;
    const list=$("reviewPartner");list.replaceChildren();
    for(const p of data.partners){const option=document.createElement("option");option.value=p.id;option.textContent=p.name;list.append(option);}
    if(!data.partners.some(p=>p.id===selected))selected=data.partners[0]?.id||"";
    list.value=selected;renderReview();buttons();
  }
  async function refresh(){
    // Do not keep sensitive actions available if the current status cannot be read.
    accessible=false;buttons();
    data=await request(endpoint);accessible=true;$("integrationWorkspace").hidden=false;render();
  }
  async function work(fn,success){
    if(busy)return;
    closeForms();busy=true;buttons();status("Working…");
    let message=success;
    try{await fn();}catch(e){message=e.message||"Request could not be confirmed.";}
    try{await refresh();}catch{accessible=false;message=(data?message+" ":"")+"Unable to load current status. Refresh before continuing.";}
    busy=false;buttons();status(message);
  }
  function openForm(which){
    if(busy||!accessible)return;closeForms();$(which).hidden=false;$(which).scrollIntoView({block:"start"});
  }
  $("openCredentials").addEventListener("click",()=>{
    const v=data.vault;if($("openCredentials").disabled)return;
    $("credentialTitle").textContent=v.recordExists?"Replace staging credentials":"Set staging credentials";
    $("reconcileLabel").hidden=!v.recordExists;$("replaceHint").hidden=!v.recordExists;
    $("reconciled").required=v.recordExists;openForm("credentialForm");
  });
  $("openEnable").addEventListener("click",()=>openForm("enableForm"));
  $("closeCredentials").addEventListener("click",closeForms);$("closeEnable").addEventListener("click",closeForms);
  $("credentialForm").addEventListener("submit",e=>{
    e.preventDefault();if(busy||!accessible||$("openCredentials").disabled)return;
    const payload={revision:data.vault.revision,credentials:{apiKey:$("stagingKey").value,signingSecret:$("signingSecret").value,webhookSecret:$("webhookSecret").value},
      password:$("credentialPassword").value,code:$("credentialCode").value,reconciled:$("reconciled").checked};
    if(!confirm("Save staging credentials in the encrypted backend vault? The sandbox will remain paused.")){closeForms();return;}
    work(()=>request(endpoint+"/dawurobo/credentials","POST",payload),"Staging credentials saved. Sandbox remains paused.");
  });
  $("enableForm").addEventListener("submit",e=>{
    e.preventDefault();if(busy||!accessible||$("openEnable").disabled)return;
    const payload={revision:data.vault.revision,password:$("enablePassword").value,code:$("enableCode").value};
    if(!confirm("Enable synthetic sandbox tests only? Live dispatch remains locked.")){closeForms();return;}
    work(()=>request(endpoint+"/dawurobo/enable","POST",payload),"Sandbox enabled for synthetic tests only.");
  });
  $("pauseSandbox").addEventListener("click",()=>{if($("pauseSandbox").disabled||!confirm("Pause new sandbox actions? In-flight requests may finish."))return;
    work(()=>request(endpoint+"/dawurobo/pause","POST",{revision:data.vault.revision}),"Sandbox paused. Existing operations are unaffected.");});
  $("testHealth").addEventListener("click",()=>{if(!$("testHealth").disabled)work(()=>request(sandbox+"/health","POST",{}),"Sandbox connection check completed.");});
  $("integrationRefresh").addEventListener("click",()=>work(async()=>{},"Status refreshed."));
  $("reviewPartner").addEventListener("change",()=>{selected=$("reviewPartner").value;renderReview();buttons();});
  $("reviewForm").addEventListener("submit",e=>{
    e.preventDefault();if(busy||!accessible)return;
    const p=data.partners.find(p=>p.id===selected);if(!p)return;
    const checks=Object.fromEntries([...$("reviewChecks").querySelectorAll("input")].map(x=>[x.dataset.check,x.checked]));
    work(()=>request(endpoint+"/partners/"+p.id+"/checklist","PUT",{revision:p.review.revision,checks}),"Review checklist saved. Live dispatch remains locked.");
  });
  await work(async()=>{},"Integration centre ready. Live dispatch remains locked.");
})();
