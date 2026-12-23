(() => {
  "use strict";
  const api=(["localhost","127.0.0.1","[::1]"].includes(location.hostname)?"http://localhost:5000":"https://mieza.onrender.com")+"/api";
  const $=id=>document.getElementById(id);
  const phone=$("smsPhone"),choices=$("smsChoices"),phoneStatus=$("smsPhoneStatus"),status=$("smsPreferenceStatus");
  let token="",verifiedPhone="",busy=false;
  const linkToken=location.hash.slice(1);
  // Keep the token out of navigation history and never pass it to analytics.
  if(location.hash)history.replaceState(null,"",location.pathname+location.search);
  async function post(path,body){
    const r=await fetch(api+path,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.message||"Request failed. Try again.");return d;
  }
  if(/^[A-Za-z0-9_-]{22}$/.test(linkToken)){
    $("quickUnsubscribe").hidden=false;
    $("unsubscribeLink").onclick=async()=>{
      const b=$("unsubscribeLink");b.disabled=true;
      try{const d=await post("/sms-preferences/unsubscribe",{token:linkToken});$("unsubscribeStatus").textContent=d.message;}
      catch(e){$("unsubscribeStatus").textContent=e.message;b.disabled=false;}
    };
  }
  function clear(){token="";verifiedPhone="";choices.hidden=true;$("smsAgree").checked=false;status.textContent="";}
  phone.oninput=()=>{clear();phoneStatus.textContent="Verify this number to manage its SMS preferences.";};
  async function action(fn,where){
    if(busy)return;busy=true;
    ["smsSendCode","smsVerify","smsSubscribe","smsUnsubscribe"].forEach(id=>$(id).disabled=true);
    where.textContent="Please wait…";
    try{await fn();}catch(e){where.textContent=e.message;}
    finally{busy=false;["smsSendCode","smsVerify","smsSubscribe","smsUnsubscribe"].forEach(id=>$(id).disabled=false);}
  }
  $("smsSendCode").onclick=()=>action(async()=>{clear();const d=await post("/checkout-verification/send-code",{phone:phone.value});phoneStatus.textContent=d.message;},phoneStatus);
  $("smsVerify").onclick=()=>action(async()=>{
    const current=phone.value.trim();clear();
    const d=await post("/checkout-verification/verify-code",{phone:current,code:$("smsCode").value});
    if(current!==phone.value.trim()){phoneStatus.textContent="Phone number changed. Verify it again.";return;}
    token=d.token;verifiedPhone=current;choices.hidden=false;phoneStatus.textContent="Phone verified. Choose your SMS preference.";
  },phoneStatus);
  function change(subscribe){
    if(!token||verifiedPhone!==phone.value.trim()){phoneStatus.textContent="Verify your phone first.";clear();return;}
    if(subscribe&&!$("smsAgree").checked){status.textContent="Tick the optional consent checkbox to subscribe.";return;}
    action(async()=>{
      const d=await post("/sms-preferences/preference",{phone:verifiedPhone,verificationToken:token,subscribe,consentVersion:"2026-12-23",source:"preferences"});
      clear();phoneStatus.textContent=d.message+" Verify again if you want to change this preference.";
    },status);
  }
  $("smsSubscribe").onclick=()=>change(true);
  $("smsUnsubscribe").onclick=()=>change(false);
})();
