"use strict";
(async()=>{
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=String(text);if(cls)node.className=cls;return node;};
  const status=message=>{$("networkStatus").textContent=message;};
  if(window.MIEZA_ADMIN_ISOLATED!==true){status("Open the secure Mieza administrator portal.");return;}
  const admin=await verifyAdminAccess(["owner"]);
  if(!admin)return;
  if(!admin.mfaEnabled){status("Enroll in MFA in Account security, then sign in again.");return;}
  const endpoint="/api/admin/delivery-network";
  const call=async(path="",method="GET",body)=>{
    const res=await fetch(endpoint+path,{method,credentials:"same-origin",cache:"no-store",headers:{Authorization:"Bearer cookie-session",...(method!=="GET"?{"Content-Type":"application/json"}:{})},...(method!=="GET"?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const data=await res.json().catch(()=>null);
    if(!res.ok||!data)throw Object.assign(Error(data?.message||"Planning request could not be confirmed. Refresh and try again."),{status:res.status});
    return data;
  };
  let data=null, busy=false, edited=null, currentQuery=null, pendingTrial=null;
  // A retry uses the same request ID even after a tab refresh. Synthetic towns only.
  const pendingKey="mieza-network-pending-simulation";
  try{const saved=JSON.parse(sessionStorage.getItem(pendingKey)||"null");if(saved&&typeof saved.key==="string"&&/^[a-f0-9-]{36}$/.test(saved.requestId))pendingTrial=saved;}catch{}
  const setPending=value=>{pendingTrial=value;try{if(value)sessionStorage.setItem(pendingKey,JSON.stringify(value));else sessionStorage.removeItem(pendingKey);}catch{}};
  const modes={manual:"Manual partner",api_pending:"API integration pending",dawurobo_sandbox:"Dawurobo API sandbox",internal:"Existing Mieza riders"};
  const services={food:"Local food",parcel:"Local parcel",intercity:"Intercity parcel"};
  const money=n=>n===null||n===undefined?"Fee unknown":"GH₵"+(n/100).toFixed(2);
  const eta=r=>r.etaMin===null||r.etaMin===undefined?"ETA unknown":r.etaMin+"–"+r.etaMax+" min";
  const routeText=r=>r.origin+" → "+r.destination+" · "+services[r.service];
  const button=(label,fn,cls="secondary")=>{const b=el("button",label,cls);b.type="button";b.addEventListener("click",fn);return b;};
  const pill=(label,cls)=>el("span",label,"pill "+cls);
  function tab(name){
    for(const t of ["directory","planner","results"])$("network-"+t).hidden=t!==name;
    document.querySelectorAll("[data-tab]").forEach(b=>{const on=b.dataset.tab===name;b.classList.toggle("secondary",!on);if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");});
  }
  function lock(value){
    busy=value;
    // Keep native disabled state for controls that are intrinsically unavailable.
    for(const b of document.querySelectorAll("#networkWorkspace button,#networkWorkspace input,#networkWorkspace select")){
      if(value){b.dataset.wasDisabled=b.disabled?"1":"0";b.disabled=true;}
      else if(Object.hasOwn(b.dataset,"wasDisabled")){b.disabled=b.dataset.wasDisabled==="1";delete b.dataset.wasDisabled;}
    }
  }
  function render(){
    if(!data)return;
    $("partnerCount").textContent=data.providers.length;
    $("enabledCount").textContent=data.providers.filter(p=>p.planningEnabled).length;
    $("trialCount").textContent=data.trials.length;
    const list=$("partnerList");list.replaceChildren();
    for(const p of data.providers){
      const card=el("article",undefined,"partner-card"),h=el("h3",p.name);
      card.append(h,pill(p.planningEnabled?"Planning enabled":"Planning disabled",p.planningEnabled?"ok":"neutral"),el("p",modes[p.mode]));
      card.append(el("p",p.routes.length+" configured "+(p.routes.length===1?"route":"routes")));
      if(p.routes.length){
        const ul=el("ul",undefined,"route-list");
        for(const r of p.routes)ul.append(el("li",routeText(r)+" · "+money(r.feePesewas)+" · "+eta(r)));
        card.append(ul);
      }
      const actions=el("div",undefined,"actions");
      actions.append(button("Configure",()=>openEditor(p)));
      if(p.id==="dawurobo"){
        const a=el("a","Open API sandbox","action-link");a.href="admin-delivery-partners.html";actions.append(a);
      }
      card.append(actions);list.append(card);
    }
    renderTrials();
  }
  function makeField(label,kind,name,value,opts={}){
    const wrapper=el("label",label),input=el(kind);
    input.dataset.field=name;
    if(kind==="select")for(const [v,t] of Object.entries(services)){const option=el("option",t);option.value=v;input.append(option);}
    else{Object.assign(input,opts);}
    input.value=value??"";
    wrapper.append(input);return wrapper;
  }
  function addCoverage(r={}){
    if($("coverageRows").children.length>=30){status("A partner can have up to 30 coverage routes.");return;}
    const row=el("div",undefined,"coverage-row"),heading=el("div",undefined,"section-head");
    heading.append(el("h4","Coverage route"),button("Remove",()=>row.remove()));
    const fields=el("div",undefined,"form-grid");
    fields.append(makeField("Pickup town","input","origin",r.origin,{required:true,maxLength:60}),
      makeField("Destination town","input","destination",r.destination,{required:true,maxLength:60}),
      makeField("Service","select","service",r.service||"food"),
      makeField("Fee (GH₵)","input","fee",r.feePesewas==null?"":(r.feePesewas/100).toFixed(2),{type:"number",min:"0",max:"10000",step:"0.01"}),
      makeField("Minimum ETA (minutes)","input","etaMin",r.etaMin,{type:"number",min:"1",max:"43200",step:"1"}),
      makeField("Maximum ETA (minutes)","input","etaMax",r.etaMax,{type:"number",min:"1",max:"43200",step:"1"}));
    row.append(heading,fields);$("coverageRows").append(row);
  }
  function openEditor(p){
    if(busy)return;
    edited=p||null;
    $("editorTitle").textContent=p?"Configure "+p.name:"Add partner";
    $("partnerName").value=p?.name||"";$("partnerName").readOnly=!!p;
    $("partnerMode").value=p?.mode||"manual";
    for(const o of $("partnerMode").options)o.disabled=!p?.builtin&&["dawurobo_sandbox","internal"].includes(o.value);
    $("partnerMode").disabled=!!p?.builtin;
    $("partnerEnabled").checked=!!p?.planningEnabled;$("partnerEnabled").disabled=!p;
    $("editorHint").textContent=p?"Enabling planning only makes configured routes available in the simulator. It does not activate real dispatch.":"New partners start disabled. Save first, then edit and explicitly enable planning.";
    $("coverageRows").replaceChildren();for(const r of p?.routes||[])addCoverage(r);
    $("partnerEditor").hidden=false;$("partnerEditor").scrollIntoView({block:"start"});
  }
  function readRoutes(){
    const number=v=>v===""?null:Number(v);
    return [...$("coverageRows").children].map(row=>{
      const get=k=>row.querySelector('[data-field="'+k+'"]').value;
      const fee=number(get("fee"));
      return {origin:get("origin"),destination:get("destination"),service:get("service"),feePesewas:fee===null?null:Math.round(fee*100),etaMin:number(get("etaMin")),etaMax:number(get("etaMax"))};
    });
  }
  async function refresh(){
    data=await call();
    if(pendingTrial&&data.trials.some(t=>t.id==="trial-"+pendingTrial.requestId.replace(/-/g,"")))setPending(null);
    $("networkWorkspace").hidden=false;render();
  }
  async function work(fn,message){
    if(busy)return;
    lock(true);status("Working…");
    try{await fn();status(message);}
    catch(e){status(e.message||"Unexpected request error.");}
    finally{lock(false);}
  }
  function resetComparison(){currentQuery=null;$("comparison").hidden=true;}
  $("partnerEditor").addEventListener("submit",ev=>{
    ev.preventDefault();if(busy)return;
    const value={mode:$("partnerMode").value,planningEnabled:$("partnerEnabled").checked,routes:readRoutes()};
    if(edited&&value.planningEnabled&&!edited.planningEnabled&&!confirm("Enable this partner for simulations only? No real deliveries will be assigned."))return;
    const p=edited;
    work(async()=>{
      await call(p?"/providers/"+p.id:"/providers",p?"PUT":"POST",p?{revision:p.revision,...value}:{name:$("partnerName").value,...value});
      $("partnerEditor").hidden=true;edited=null;resetComparison();await refresh();
    },"Partner configuration saved.");
  });
  $("addPartner").addEventListener("click",()=>openEditor(null));$("closeEditor").addEventListener("click",()=>{$("partnerEditor").hidden=true;edited=null;});
  $("addCoverage").addEventListener("click",()=>addCoverage());
  $("networkRefresh").addEventListener("click",()=>work(async()=>{resetComparison();$("partnerEditor").hidden=true;edited=null;await refresh();},"Directory refreshed."));
  document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>tab(b.dataset.tab)));
  $("plannerForm").addEventListener("input",resetComparison);
  $("plannerForm").addEventListener("submit",ev=>{
    ev.preventDefault();if(busy)return;
    const q={origin:$("planOrigin").value,destination:$("planDestination").value,service:$("planService").value,preference:$("planPreference").value};
    work(async()=>{
      const r=await call("/compare","POST",q);currentQuery=q;
      $("comparison").hidden=false;$("candidateList").replaceChildren();$("incompleteList").replaceChildren();$("selectPartner").replaceChildren();
      if(!r.candidates.length)$("candidateList").append(el("p","No enabled partner has matching coverage and complete estimates."));
      for(const c of r.candidates){
        const card=el("article",undefined,"candidate"+(c.partnerId===r.recommended?" recommended":""));
        card.append(el("h4",c.name+(c.partnerId===r.recommended?" · Recommended":"")),el("p",money(c.feePesewas)+" · "+eta(c)),el("p",modes[c.mode]));
        $("candidateList").append(card);
      }
      if(r.incomplete.length){$("incompleteList").append(el("h4","Coverage with incomplete estimates"));for(const c of r.incomplete)$("incompleteList").append(el("p",c.name+" · "+money(c.feePesewas)+" · "+eta(c)));}
      $("trialCreate").hidden=!r.candidates.length;
      if(r.candidates.length){const auto=el("option","Recommended partner");auto.value="recommended";$("selectPartner").append(auto);for(const c of r.candidates){const o=el("option",c.name);o.value=c.partnerId;$("selectPartner").append(o);}}
    },"Planning comparison updated.");
  });
  $("createTrial").addEventListener("click",()=>{
    if(!currentQuery||busy)return;
    const route=currentQuery,selection=$("selectPartner").value;
    if(!confirm("Create a synthetic assignment simulation? No rider or customer will be contacted."))return;
    const key=JSON.stringify({route,selection});
    if(pendingTrial&&pendingTrial.key!==key){status("An earlier request is unconfirmed. Refresh trial results, then retry the same comparison and selection.");return;}
    if(!pendingTrial){setPending({key,requestId:crypto.randomUUID()});}
    work(async()=>{
      let r;
      try{r=await call("/trials","POST",{requestId:pendingTrial.requestId,route,selection});}
      catch(e){if(e.status>=400&&e.status<500&&e.status!==429)setPending(null);throw e;}
      if(!r.trial)throw Error("Simulation response was not confirmed.");
      setPending(null);resetComparison();await refresh();tab("results");
    },"Simulation created. No external dispatch occurred.");
  });
  function renderTrials(){
    const metrics=$("trialMetrics");metrics.replaceChildren();
    if(!data.metrics.length)metrics.append(el("p","No simulated outcomes yet."));
    for(const m of data.metrics){const card=el("div");card.append(el("span",m.name),el("strong",m.attempts+" attempts"),el("p",m.success+" success · "+m.failed+" failed · "+m.cancelled+" cancelled · "+m.pending+" pending"));metrics.append(card);}
    const list=$("trialList");list.replaceChildren();
    if(!data.trials.length)list.append(el("p","No simulations created."));
    for(const t of data.trials){
      const c=el("article",undefined,"trial-card");
      c.append(el("h3",routeText(t.route)),pill(t.state==="pending"?"Pending simulation":t.state==="success"?"Simulated success":t.state==="failed"?"Simulated failure":"Simulation cancelled",t.state==="success"?"ok":t.state==="failed"?"issue":"neutral"),el("p",t.id));
      const ol=el("ol");
      for(const a of t.attempts)ol.append(el("li",a.name+" · "+money(a.feePesewas)+" · "+eta(a)+" · "+a.outcome));
      c.append(ol);
      const actions=el("div",undefined,"actions");
      if(t.state==="pending"){
        actions.append(button("Record simulated success",()=>trialAction(t,"success")),button("Record simulated failure",()=>trialAction(t,"failed")),button("Cancel simulation",()=>trialAction(t,"cancel")));
      }else if(t.state==="failed"&&t.attempts.length<5){
        actions.append(button("Simulate next eligible fallback",()=>trialAction(t,"fallback")));
      }
      c.append(actions);list.append(c);
    }
  }
  function trialAction(t,action){
    if(busy||!confirm("Record this simulation action only? No delivery will be dispatched."))return;
    work(async()=>{await call("/trials/"+t.id+"/action","POST",{revision:t.revision,action,selection:action==="fallback"?"recommended":null});await refresh();},"Simulation updated.");
  }
  await work(refresh,"Live dispatch remains locked. Directory and routing simulations are ready.");
})();
