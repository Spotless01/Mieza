(async()=>{
  "use strict";
  const $=id=>document.getElementById(id), token=()=>sessionStorage.getItem("adminToken");
  const status=text=>$("securityStatus").textContent=text;
  let busy=false,recovery=[],secret="";
  async function api(path,method="GET",body){
    const res=await fetch("https://mieza.onrender.com/api/admin-auth"+path,{method,cache:"no-store",headers:{Authorization:"Bearer "+token(),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
    const data=await res.json();if(!res.ok)throw Error(data.message||"Security request failed.");return data;
  }
  const admin=await verifyAdminAccess(["owner","cofounder","staff","support"]);if(!admin)return;
  function session(data){
    if(!data.admin || (window.MIEZA_ADMIN_ISOLATED?!data.cookieSession:!data.token))throw Error("Session changed. Sign in again.");
    sessionStorage.setItem("adminToken",window.MIEZA_ADMIN_ISOLATED?"cookie-session":data.token);
    sessionStorage.setItem("adminUser",JSON.stringify(data.admin));
  }
  function clearSetup(){
    secret="";$("setupKey").textContent="";$("setupAccount").textContent="";$("setupCode").value="";
    $("openAuthenticator").removeAttribute("href");$("openAuthenticator").hidden=true;$("setupInstructions").hidden=true;
  }
  function showRecovery(codes){
    recovery=codes.slice();const list=$("recoveryCodes");list.replaceChildren();
    for(const code of recovery){const li=document.createElement("li");li.textContent=code;list.append(li);}
    $("newRecovery").hidden=false;$("newRecovery").scrollIntoView({block:"start"});
  }
  async function refresh(){
    const d=await api("/mfa/status");
    $("securityLoading").hidden=true;$("securityOverview").hidden=false;
    $("mfaState").textContent=d.enabled?"Enabled":"Not enabled";
    $("sessionState").textContent=d.cookieSession?"HttpOnly cookie":"Tab-scoped token";
    $("recoveryCount").textContent=d.enabled?String(d.recoveryRemaining):"—";
    $("portalNote").hidden=d.cookieSession;$("requiredNote").hidden=!d.required||d.enabled;
    $("sessionDuration").textContent="Sessions expire after "+d.absoluteMinutes/60+" hours, or "+d.idleMinutes+" minutes without an authenticated API request.";
    $("enrollment").hidden=d.enabled;$("manageFactors").hidden=!d.enabled;$("disableMfa").hidden=d.required;
    $("setupButton").disabled=!d.configured;
    if(!d.configured&&!d.enabled)status("The owner must configure the authenticator encryption key on Render before setup.");
  }
  async function action(button,fn){
    if(busy)return;busy=true;button.disabled=true;status("");
    try{await fn();}catch(e){status(e.message||"Unable to complete the request.");}
    finally{busy=false;button.disabled=false;}
  }
  $("setupForm").addEventListener("submit",e=>{e.preventDefault();action($("setupButton"),async()=>{
    clearSetup();
    const password=$("setupPassword").value;$("setupPassword").value="";
    const d=await api("/mfa/setup","POST",{password});
    secret=d.secret;$("setupKey").textContent=secret;$("setupAccount").textContent=d.account;
    if(typeof d.uri==="string"&&d.uri.startsWith("otpauth://totp/")){$("openAuthenticator").href=d.uri;$("openAuthenticator").hidden=false;}
    $("setupInstructions").hidden=false;$("setupCode").focus();
  });});
  $("confirmForm").addEventListener("submit",e=>{e.preventDefault();action(e.submitter||$("confirmForm").querySelector("button"),async()=>{
    const code=$("setupCode").value.trim();$("setupCode").value="";
    const d=await api("/mfa/confirm","POST",{code});session(d);clearSetup();showRecovery(d.recoveryCodes);await refresh();status("Two-factor authentication is enabled. Save your recovery codes.");
  });});
  $("copyKey").onclick=async()=>{try{await navigator.clipboard.writeText(secret);status("Setup key copied. Clear your clipboard afterward.");}catch{status("Select and copy the setup key manually.");}};
  $("copyRecovery").onclick=async()=>{try{await navigator.clipboard.writeText(recovery.join("\n"));status("Codes copied. Save them securely and clear your clipboard.");}catch{status("Select and copy the codes manually.");}};
  $("dismissRecovery").onclick=()=>{recovery=[];$("recoveryCodes").replaceChildren();$("newRecovery").hidden=true;status("Recovery codes hidden.");};
  function manage(disable,button){
    if(!disable&&!confirm("Replace all existing recovery codes? The old codes will stop working."))return;
    if(disable&&!confirm("Disable your second sign-in factor? This reduces account protection."))return;
    action(button,async()=>{const password=$("managePassword").value,code=$("manageCode").value.trim();$("managePassword").value="";$("manageCode").value="";const d=await api(disable?"/mfa/disable":"/mfa/recovery","POST",{password,code});session(d);if(d.recoveryCodes)showRecovery(d.recoveryCodes);else{$("dismissRecovery").click();}await refresh();status(d.message);});
  }
  $("manageForm").addEventListener("submit",e=>{e.preventDefault();manage(false,$("regenerateCodes"));});
  $("disableMfa").onclick=()=>{if($("manageForm").reportValidity())manage(true,$("disableMfa"));};
  $("securityLogout").onclick=()=>logoutAdmin();
  window.addEventListener("pagehide",()=>{clearSetup();recovery=[];$("recoveryCodes").replaceChildren();$("newRecovery").hidden=true;});
  try{await refresh();}catch(e){$("securityLoading").textContent="Unable to load security settings.";status(e.message);}
})();
