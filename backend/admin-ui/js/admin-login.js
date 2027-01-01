(() => {
  "use strict";
  const $=id=>document.getElementById(id);
  const isolated=window.MIEZA_ADMIN_ISOLATED===true;
  const api="https://mieza.onrender.com/api/admin-auth";
  let challenge=null,busy=false;
  // No credentials from the previous session survive a fresh sign-in.
  localStorage.removeItem("adminToken");localStorage.removeItem("adminUser");
  sessionStorage.removeItem("adminToken");sessionStorage.removeItem("adminUser");
  $("portalNotice").hidden=isolated;
  const status=text=>$("loginStatus").textContent=text;
  function showFactor(value){
    $("passwordForm").hidden=value;$("factorForm").hidden=!value;
    $("loginHeading").textContent=value?"Two-factor verification":"Sign in";
    $("loginIntro").textContent=value?"Complete the second step to access Mieza.":"Access your administrator account.";
    if(value)$("factorCode").focus();
    else {$("factorCode").value="";$("password").focus();}
  }
  function finish(data){
    if(!data.admin || (isolated?!data.cookieSession:!data.token))throw Error("Secure session could not be established. Try the isolated portal.");
    sessionStorage.setItem("adminToken",isolated?"cookie-session":data.token);
    sessionStorage.setItem("adminUser",JSON.stringify(data.admin));
    challenge=null;
    location.replace(data.admin.mustChangePassword?"change-admin-password.html":data.admin.mfaRequired&&!data.admin.mfaEnabled?"admin-security.html":data.admin.role==="support"?"admin-support.html":"admin-dashboard.html");
  }
  async function request(path,body){
    const res=await fetch(api+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store",credentials:isolated?"same-origin":"omit"});
    const data=await res.json();
    if(!res.ok)throw Error(data.message||"Unable to sign in.");
    return data;
  }
  $("passwordForm").addEventListener("submit",async e=>{
    e.preventDefault();if(busy)return;busy=true;$("adminLoginBtn").disabled=true;status("Signing in…");
    try{
      const data=await request("/login",{email:$("email").value.trim(),password:$("password").value});
      $("password").value="";$("password").type="password";$("togglePassword").textContent="Show";
      if(data.mfaRequired&&typeof data.challenge==="string"){challenge=data.challenge;showFactor(true);status("");}
      else finish(data);
    }catch(error){status(error.message||"Unable to sign in. Check your connection.");}
    finally{busy=false;$("adminLoginBtn").disabled=false;}
  });
  $("factorForm").addEventListener("submit",async e=>{
    e.preventDefault();if(busy||!challenge)return;busy=true;$("factorSubmit").disabled=true;status("Verifying…");
    try{const data=await request("/login/mfa",{challenge,code:$("factorCode").value.trim()});$("factorCode").value="";finish(data);}
    catch(error){$("factorCode").value="";$("factorCode").focus();status(error.message||"Verification failed.");}
    finally{busy=false;$("factorSubmit").disabled=false;}
  });
  $("backToLogin").addEventListener("click",()=>{if(busy)return;challenge=null;showFactor(false);status("");});
  $("togglePassword").addEventListener("click",()=>{const showing=$("password").type==="password";$("password").type=showing?"text":"password";$("togglePassword").textContent=showing?"Hide":"Show";$("togglePassword").setAttribute("aria-label",showing?"Hide password":"Show password");});
})();
