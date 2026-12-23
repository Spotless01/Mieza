(() => {
  "use strict";
  function init(){
    const hub=document.getElementById("broadcastHub"),open=document.getElementById("broadcastHubToggle"),panel=document.getElementById("customerSmsPanel");
    if(!hub||!open||!panel)return;
    const tabs=[...hub.querySelectorAll("[data-broadcast-tab]")];
    const push=document.getElementById("adminPushSection"),vendor=document.getElementById("vendorBroadcastSection");
    if(push)hub.append(push);
    if(vendor)hub.append(vendor);
    const sections={sms:panel,push,vendor};
    let active="",preview=null,busy=false,refreshing=false,revision=0;
    const local=["localhost","127.0.0.1","[::1]"].includes(location.hostname);
    const api=(local?"http://localhost:5000":"https://mieza.onrender.com")+"/api/admin/customer-sms";
    const form=panel.querySelector("form"),previewBtn=document.getElementById("smsPreviewBtn"),sendBtn=document.getElementById("smsSendBtn");
    const result=document.getElementById("smsPreview"),status=document.getElementById("smsStatus"),history=document.getElementById("smsHistoryList");
    const money=n=>n==null?"Not configured":"GH₵"+Number(n).toFixed(2);
    function request(path,method="GET",body){
      return fetch(api+path,{method,cache:"no-store",headers:{Authorization:"Bearer "+localStorage.getItem("adminToken"),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})})
        .then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.message||"Request failed.");return d;});
    }
    function choose(name){
      active=name;
      tabs.forEach(t=>t.setAttribute("aria-pressed",String(t.dataset.broadcastTab===name)));
      Object.entries(sections).forEach(([key,section])=>{if(section)section.hidden=key!==name;});
      if(name==="sms")loadHistory();
    }
    open.onclick=()=>{hub.hidden=!hub.hidden;open.setAttribute("aria-expanded",String(!hub.hidden));if(!hub.hidden){choose(active||"sms");hub.scrollIntoView({behavior:"smooth",block:"start"});}};
    document.getElementById("broadcastClose").onclick=()=>{hub.hidden=true;open.setAttribute("aria-expanded","false");open.focus();};
    tabs.forEach(tab=>tab.addEventListener("click",()=>choose(tab.dataset.broadcastTab)));
    document.querySelector(".admin-workspace-nav")?.addEventListener("click",()=>{hub.hidden=true;open.setAttribute("aria-expanded","false");});
    function setBusy(value){busy=value;previewBtn.disabled=value;sendBtn.disabled=value||!preview?.id||!preview?.enabled;}
    function invalidate(){revision++;preview=null;result.hidden=true;sendBtn.disabled=true;}
    form.addEventListener("input",invalidate);
    function metric(label,value){const d=document.createElement("div"),strong=document.createElement("strong");strong.textContent=value;d.append(strong,document.createTextNode(label));return d;}
    form.addEventListener("submit",async e=>{
      e.preventDefault();if(busy)return;invalidate();const rev=revision;setBusy(true);status.textContent="Preparing audience…";
      try{
        const data=await request("/preview","POST",{message:form.elements.message.value,filters:{location:form.elements.location.value,minOrders:Number(form.elements.minOrders.value),lastOrderWithinDays:Number(form.elements.lastOrderWithinDays.value)}});
        if(rev!==revision){status.textContent="Message changed. Review a new preview.";return;}
        preview=data;result.hidden=false;
        document.getElementById("smsMetrics").replaceChildren(metric("Matching past customers",data.audience.matched),metric("Eligible recipients",data.audience.eligible),metric("No active consent",data.audience.noConsent),metric("Contacted recently",data.audience.recentlyContacted),metric("Estimated SMS units",data.units),metric("Estimated cost",money(data.estimatedCost)));
        document.getElementById("smsExample").textContent=data.example;
        status.textContent=!data.id?"No eligible customers match these filters.":!data.enabled?"Preview ready. Live customer SMS sending is disabled on the backend.":"Preview ready. Review the cost and audience before sending.";
      }catch(err){status.textContent=err.message;}
      finally{setBusy(false);}
    });
    sendBtn.onclick=async()=>{
      if(busy||!preview?.id||!preview.enabled)return;
      const p=preview;
      if(!confirm("Queue promotional SMS to "+p.audience.eligible+" eligible past customers? Estimated SMS units: "+p.units+". Estimated cost: "+money(p.estimatedCost)+". Provider charges may differ."))return;
      setBusy(true);status.textContent="Queuing campaign…";
      try{await request("/"+encodeURIComponent(p.id)+"/send","POST",{confirm:true});invalidate();status.textContent="Campaign queued. Results appear below as the SMS provider responds.";await loadHistory();}
      catch(e){status.textContent=e.message+" Check history before creating a new campaign. You may retry this same preview safely.";}
      finally{setBusy(false);}
    };
    async function loadHistory(){
      if(refreshing)return;refreshing=true;
      try{
        const d=await request("/history");
        document.getElementById("smsEnabledStatus").textContent=d.enabled?"Live sending enabled · Mon–Sat, 8 am–7 pm GMT":"Live sending disabled · previews and consent still work";
        history.replaceChildren();
        for(const c of d.campaigns){
          const item=document.createElement("article");item.className="sms-history-item";
          const heading=document.createElement("strong");heading.textContent=c.state.toUpperCase()+" · "+new Date(c.queuedAt||c.createdAt).toLocaleString();
          const msg=document.createElement("p");msg.textContent=c.message;
          const counts=document.createElement("p");counts.className="sms-muted";counts.textContent="Eligible "+c.audience.eligible+" · Accepted "+c.counts.accepted+" · Failed "+c.counts.failed+" · Unknown "+c.counts.unknown+" · Skipped "+c.counts.skipped+" · Pending "+(c.counts.pending+c.counts.sending);
          item.append(heading,msg,counts);history.append(item);
        }
      }catch(e){document.getElementById("smsEnabledStatus").textContent=e.message;}
      finally{refreshing=false;}
    }
    document.getElementById("smsRefreshHistory").onclick=loadHistory;
    setInterval(()=>{if(!hub.hidden&&active==="sms")loadHistory();},8000);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
