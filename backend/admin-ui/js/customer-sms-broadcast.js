(() => {
  "use strict";
  function init(){
    const hub=document.getElementById("broadcastHub"),open=document.getElementById("broadcastHubToggle"),panel=document.getElementById("customerSmsPanel");
    if(!hub||!open||!panel)return;
    const tabs=[...hub.querySelectorAll("[data-broadcast-tab]")];
    const push=document.getElementById("adminPushSection"),vendor=document.getElementById("vendorBroadcastSection");
    const main=hub.closest(".admin-main");
    const sections={sms:panel,push,vendor};
    // Older scripts may mount outside the hub; the hub is the single home for all forms.
    if(push && push.parentElement!==hub)hub.append(push);
    if(vendor && vendor.parentElement!==hub)hub.append(vendor);
    let active="",preview=null,busy=false,refreshing=false,revision=0;
    const local=["localhost","127.0.0.1","[::1]"].includes(location.hostname);
    const api=(local?"http://localhost:5000":"https://mieza.onrender.com")+"/api/admin/customer-sms";
    const form=panel.querySelector("form"),previewBtn=document.getElementById("smsPreviewBtn"),sendBtn=document.getElementById("smsSendBtn");
    const result=document.getElementById("smsPreview"),status=document.getElementById("smsStatus"),history=document.getElementById("smsHistoryList");
    const money=n=>n==null?"Not configured":"GH₵"+Number(n).toFixed(2);
    function request(path,method="GET",body){
      return fetch(api+path,{method,cache:"no-store",headers:{Authorization:"Bearer "+sessionStorage.getItem("adminToken"),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})})
        .then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.message||("Request failed (HTTP "+r.status+"). Check the backend deployment."));return d;});
    }
    function scrollToHub(){
      if(!hub.hidden)hub.scrollIntoView({behavior:"instant",block:"start"});
    }
    function choose(name){
      if(!sections[name])return;
      active=name;
      tabs.forEach(t=>t.setAttribute("aria-pressed",String(t.dataset.broadcastTab===name)));
      Object.entries(sections).forEach(([key,section])=>{if(section)section.hidden=key!==name;});
      // Scroll only AFTER visibility/layout changes, once, to a stable common target.
      scrollToHub();
      if(name==="sms"){loadHistory();loadAudience();}
    }
    function closeHub(restoreFocus){
      hub.hidden=true;main?.classList.remove("broadcast-open");
      open.setAttribute("aria-expanded","false");
      if(restoreFocus){open.focus({preventScroll:true});open.scrollIntoView({behavior:"instant",block:"center"});}
    }
    open.onclick=()=>{
      if(!hub.hidden){closeHub(true);return;}
      hub.hidden=false;main?.classList.add("broadcast-open");
      open.setAttribute("aria-expanded","true");
      choose(active||"sms");
    };
    document.getElementById("broadcastClose").onclick=()=>closeHub(true);
    tabs.forEach(tab=>tab.addEventListener("click",()=>choose(tab.dataset.broadcastTab)));
    // Restore other dashboard sections before their existing navigation handler scrolls.
    document.querySelector(".admin-workspace-nav")?.addEventListener("click",e=>{
      if(e.target.closest("[data-admin-section]")&&!hub.hidden)closeHub(false);
    },true);
    // Other dashboard shortcuts (including notification jumps) must still reveal their targets.
    const showSection=window.showAdminSectionFor;
    if(typeof showSection==="function")window.showAdminSectionFor=el=>{if(!hub.hidden)closeHub(false);showSection(el);};
    document.querySelector('a[href="#serviceManagementSection"]')?.addEventListener("click",()=>{if(!hub.hidden)closeHub(false);},true);
    let audienceBusy=false;
    async function loadAudience(){
      if(audienceBusy)return;audienceBusy=true;
      const summary=document.getElementById("smsAudienceMetrics"),feedback=document.getElementById("smsAudienceStatus"),refresh=document.getElementById("smsRefreshAudience");
      refresh.disabled=true;feedback.textContent="Checking previous customers…";
      try{
        const d=await request("/audience");
        summary.replaceChildren(metric("Previous customers",d.total),metric("Subscribed",d.subscribed),metric("Not subscribed",d.notSubscribed),metric("Opted out",d.optedOut),metric("Eligible now",d.eligible),metric("Contacted recently",d.recentlyContacted));
        feedback.textContent="Counts are unique phone numbers from delivered orders. Shown before message filters.";
      }catch(e){summary.replaceChildren();feedback.textContent=e.message;}
      finally{refresh.disabled=false;audienceBusy=false;}
    }
    document.getElementById("smsRefreshAudience").onclick=loadAudience;
    document.getElementById("smsCopyPreferences").onclick=async()=>{
      const feedback=document.getElementById("smsShareStatus"),link=document.getElementById("smsPreferencesLink").href;
      try{await navigator.clipboard.writeText(link);feedback.textContent="Subscription link copied.";}
      catch{feedback.textContent="Copy the subscription link manually: "+link;}
    };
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
