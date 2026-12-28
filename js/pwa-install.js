(function(root){
  "use strict";
  const DISMISS_MS=7*24*60*60*1000, ACCEPT_MS=30*24*60*60*1000;
  const PREF="miezaInstallRecommendationUntil:v1";
  const text={
    ios: ["Tap Share in your browser.","Choose Add to Home Screen. In Safari, turn on Open as Web App if offered, then tap Add."],
    iosOther:["Open your browser's Share menu and choose Add to Home Screen if offered.","If it is unavailable, open miezadelivery.com in Safari, tap Share, choose Add to Home Screen, and tap Add."],
    safariMac:["In Safari, select Share or File.","Choose Add to Dock, then confirm. This option is available on supported macOS versions."],
    android:["Open your browser's menu (⋮).","Choose Install app, Install, or Add to Home screen if available, then confirm."],
    inApp:["Open this page in your regular browser using the app's menu (for example, Open in browser).","On Android, use Install app or Add to Home screen. On iPhone, use Share → Add to Home Screen in Safari."],
    desktop:["Look for the install icon in your browser's address bar or an Install app / Install this site as an app option in its menu.","If your browser does not offer installation, try a recent version of Chrome or Edge. On a Mac, Safari may offer Add to Dock."],
    other:["Open your browser's menu and look for Install app or Add to Home Screen.","If the option is unavailable, open miezadelivery.com in a supported browser such as Chrome, Edge or Safari."]
  };
  function platform(nav){
    const ua=String(nav.userAgent||"");
    const ios=/iPhone|iPad|iPod/i.test(ua)||(nav.platform==="MacIntel"&&Number(nav.maxTouchPoints)>1);
    const android=/Android/i.test(ua);
    if(/FBAN|FBAV|Instagram|WhatsApp|TikTok|musical_ly|GSA\/|;\s*wv\)|\bwv\b|Line\//i.test(ua))return "inApp";
    if(ios)return /Safari/i.test(ua)&&!/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua)?"ios":"iosOther";
    if(android)return "android";
    if(/Macintosh|Mac OS X/i.test(ua)&&/Safari/i.test(ua)&&!/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua))return "safariMac";
    if(/Windows|Macintosh|Linux|CrOS/i.test(ua))return "desktop";
    return "other";
  }
  function standalone(win,nav){
    if(nav.standalone===true)return true;
    if(/^android-app:\/\/com\.mieza\.marketplace(?:\/|$)/i.test(win.document?.referrer||""))return true;
    return ["standalone","minimal-ui","fullscreen","window-controls-overlay"].some(mode=>{
      try{return win.matchMedia("(display-mode: "+mode+")").matches;}catch{return false;}
    });
  }
  function storageAdapter(win){
    return {
      read(){
        let latest=0;
        for(const name of ["localStorage","sessionStorage"]){
          try{const value=Number(win[name].getItem(PREF));if(Number.isFinite(value))latest=Math.max(latest,value);}catch{}
        }
        return latest;
      },
      write(value){
        for(const name of ["localStorage","sessionStorage"]){
          try{win[name].setItem(PREF,String(value));return;}catch{}
        }
      }
    };
  }
  // Browser-independent controller: native prompts are invoked only from a click.
  function createFlow({kind,storage,now=Date.now,isStandalone=()=>false,installNative,render=()=>{}}){
    let deferred=null,disabledNative=false,forced=false,guide=false,busy=false,finished=false;
    let until=0;try{until=Number(storage.read())||0;}catch{}
    let message="";
    const nativeReady=()=>(!disabledNative&&typeof installNative==="function")||!!deferred;
    const autoGuide=()=>["ios","iosOther","safariMac","android","inApp"].includes(kind);
    function current(){
      const installed=finished||isStandalone();
      const native=nativeReady();
      return {installed,visible:!installed&&(forced||(until<=now()&&(native||autoGuide()))),native,guide,busy,message,steps:text[kind]||text.other};
    }
    function update(){render(current());}
    function suppress(ms){
      until=now()+ms;
      try{storage.write(until);}catch{}
      forced=false;guide=false;message="";update();
    }
    function dismiss(){if(!busy)suppress(DISMISS_MS);}
    function accepted(){finished=true;deferred=null;suppress(ACCEPT_MS);}
    function capture(e){
      if(finished||isStandalone())return;
      if(!e||typeof e.prompt!=="function")return;
      e.preventDefault?.();deferred=e;update();
    }
    async function action(manual=false){
      if(busy||finished||isStandalone())return;
      if(manual)forced=true;
      if(!nativeReady()){
        guide=true;message="";update();return;
      }
      busy=true;guide=false;message="";update();
      try{
        if(!disabledNative&&typeof installNative==="function"){
          // Must happen synchronously before any await, with transient activation.
          await installNative();
          accepted();
        }else{
          const prompt=deferred;deferred=null;
          const outcome=await prompt.prompt();
          const choice=outcome?.outcome?outcome:await prompt.userChoice;
          if(finished)return;
          if(choice?.outcome==="accepted")accepted();
          else suppress(DISMISS_MS);
        }
      }catch(error){
        if(finished)return;
        if(error?.name==="AbortError")suppress(DISMISS_MS);
        else{
          // A browser can decline installation even when an API is present.
          // Never attempt a second prompt without a new user gesture.
          disabledNative=true;forced=true;guide=true;
          message="Automatic installation is not available right now. You can use your browser menu instead.";
        }
      }finally{busy=false;update();}
    }
    function refreshPreference(){
      try{until=Math.max(until,Number(storage.read())||0);}catch{}
      update();
    }
    return {current,update,capture,action,dismiss,accepted,refreshPreference};
  }
  function mount(win,doc,nav){
    const slot=doc.getElementById("miezaInstallSlot");
    if(!slot||slot.dataset.mounted==="true")return null;
    slot.dataset.mounted="true";
    const panel=doc.createElement("section");
    panel.className="mieza-install-panel";
    panel.id="miezaInstallPanel";
    panel.setAttribute("aria-label","Install Mieza");
    panel.hidden=true;
    panel.innerHTML='<div class="mieza-install-summary"><img class="mieza-install-icon" src="/icons/icon-192.png" alt="" width="48" height="48"><div class="mieza-install-copy"><strong>Install Mieza</strong><span>Shop local favourites right from your home screen.</span></div><button type="button" class="mieza-install-action" id="miezaInstallAction" aria-expanded="false" aria-controls="miezaInstallGuide">Install</button><button type="button" class="mieza-install-close" aria-label="Dismiss installation recommendation">×</button></div><div id="miezaInstallGuide" class="mieza-install-guide" hidden><p role="status" class="mieza-install-message"></p><strong>How to install</strong><ol></ol><p>Then open Mieza from your device whenever you want to shop. An internet connection is needed for live shopping and orders.</p></div>';
    slot.append(panel);
    const $=selector=>panel.querySelector(selector),button=$("#miezaInstallAction"),guide=$("#miezaInstallGuide"),image=$(".mieza-install-icon");
    image.addEventListener("error",()=>{image.hidden=true;});
    const manual=[...doc.querySelectorAll("[data-mieza-install-trigger]")];
    const flow=createFlow({
      kind:platform(nav),storage:storageAdapter(win),isStandalone:()=>standalone(win,nav),
      installNative:typeof nav.install==="function"&&win.top===win&&win.isSecureContext?()=>nav.install():undefined,
      render(state){
        panel.hidden=!state.visible;
        button.disabled=state.busy;
        button.textContent=state.busy?"Opening…":state.native?"Install":"How to install";
        button.setAttribute("aria-expanded",String(state.guide));
        guide.hidden=!state.guide;
        $(".mieza-install-message").textContent=state.message;
        $(".mieza-install-message").hidden=!state.message;
        const list=guide.querySelector("ol");list.replaceChildren();
        for(const step of state.steps){const item=doc.createElement("li");item.textContent=step;list.append(item);}
        for(const trigger of manual){
          trigger.hidden=state.installed;
          trigger.setAttribute("aria-disabled",String(state.busy));
        }
      }
    });
    button.addEventListener("click",()=>flow.action());
    $(".mieza-install-close").addEventListener("click",()=>flow.dismiss());
    for(const trigger of manual)trigger.addEventListener("click",async e=>{
      e.preventDefault();
      await flow.action(true);
      if(flow.current().guide&&!panel.hidden){
        panel.scrollIntoView({behavior:"instant",block:"start"});
        button.focus({preventScroll:true});
      }
    });
    win.addEventListener("beforeinstallprompt",e=>flow.capture(e));
    win.addEventListener("appinstalled",()=>flow.accepted());
    win.addEventListener("pageshow",()=>flow.refreshPreference());
    win.addEventListener("storage",e=>{if(e.key===PREF)flow.refreshPreference();});
    try{win.matchMedia("(display-mode: standalone)").addEventListener("change",()=>flow.update());}catch{}
    flow.update();
    return flow;
  }
  const api={platform,standalone,storageAdapter,createFlow,mount,PREF,DISMISS_MS,ACCEPT_MS};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else{
    root.MiezaInstall=api;
    if(root.top===root&&root.isSecureContext){
      if(root.document.readyState==="loading")root.document.addEventListener("DOMContentLoaded",()=>mount(root,root.document,root.navigator),{once:true});
      else mount(root,root.document,root.navigator);
    }
  }
})(typeof window!=="undefined"?window:globalThis);
