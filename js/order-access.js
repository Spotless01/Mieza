// Customer access grants are scoped to one order and kept out of query strings.
(function(){
  const api="https://mieza.onrender.com/api";
  const validId=id=>typeof id==="string"&&/^[a-f0-9]{24}$/i.test(id);
  const validToken=t=>typeof t==="string"&&/^\d{10}\.[A-Za-z0-9_-]{43}$/.test(t);
  const memory=new Map();
  function remember(id,token){
    if(validId(id)&&validToken(token)){memory.set(id,token);try{sessionStorage.setItem("miezaOrderAccess:"+id,token);}catch{}}
  }
  function get(id){
    if(!validId(id))return "";
    let saved=memory.get(id);try{saved=saved||sessionStorage.getItem("miezaOrderAccess:"+id);}catch{}
    return validToken(saved)?saved:"";
  }
  function forget(id){memory.delete(id);try{sessionStorage.removeItem("miezaOrderAccess:"+id);}catch{}}
  const params=new URLSearchParams(location.search), hash=new URLSearchParams(location.hash.slice(1));
  const incoming=params.get("orderId")||params.get("id");
  if(hash.has("access")){
    remember(incoming,hash.get("access"));
    history.replaceState(null,"",location.pathname+location.search);
  }
  async function request(path,body){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),25000);
    try{
      const r=await fetch(api+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:controller.signal});
      const data=await r.json();
      if(!r.ok)throw Error(data.message||"Please try again.");
      return data;
    }finally{clearTimeout(timeout);}
  }
  // Simple accessible verification controls shared by tracking and review pages.
  function show(id,host,onVerified){
    host.replaceChildren();host.hidden=false;
    const heading=document.createElement("h3");heading.textContent="Verify your order";
    const note=document.createElement("p");note.textContent="Enter the phone number used at checkout. We will send a one-time SMS code.";
    const phone=document.createElement("input");phone.type="tel";phone.autocomplete="tel";phone.placeholder="Phone number";phone.setAttribute("aria-label","Phone used for order");
    const send=document.createElement("button");send.type="button";send.textContent="Send SMS code";
    const code=document.createElement("input");code.type="text";code.inputMode="numeric";code.autocomplete="one-time-code";code.maxLength=6;code.placeholder="6-digit code";code.setAttribute("aria-label","SMS code");code.disabled=true;
    const verify=document.createElement("button");verify.type="button";verify.textContent="Verify and continue";verify.disabled=true;
    const status=document.createElement("p");status.setAttribute("role","status");status.setAttribute("aria-live","polite");
    const form=document.createElement("div");form.className="order-access-fields";
    form.append(phone,send,code,verify);host.append(heading,note,form,status);
    let sentPhone="",busy=false;
    phone.addEventListener("input",()=>{sentPhone="";code.disabled=verify.disabled=true;});
    send.addEventListener("click",async()=>{
      if(busy)return;busy=true;send.disabled=true;status.textContent="Sending code…";
      const value=phone.value.trim();
      try{await request("/checkout-verification/send-code",{phone:value});if(phone.value.trim()!==value)return;sentPhone=value;code.disabled=verify.disabled=false;status.textContent="Code sent. Check your SMS.";code.focus();}
      catch(e){status.textContent=e.message;}
      finally{busy=false;send.disabled=false;}
    });
    verify.addEventListener("click",async()=>{
      if(busy||!sentPhone||sentPhone!==phone.value.trim()||!/^\d{6}$/.test(code.value.trim())){status.textContent="Enter the six-digit code sent to your phone.";return;}
      busy=true;verify.disabled=send.disabled=true;status.textContent="Verifying…";
      try{
        const confirmation=await request("/checkout-verification/verify-code",{phone:sentPhone,code:code.value.trim()});
        const grant=await request("/tracking/"+encodeURIComponent(id)+"/access",{phone:sentPhone,verificationToken:confirmation.token});
        if(!validToken(grant.accessToken))throw Error("Unable to verify this order.");
        remember(id,grant.accessToken);host.hidden=true;host.replaceChildren();onVerified();
      }catch(e){status.textContent=e.message;}
      finally{busy=false;verify.disabled=send.disabled=false;}
    });
  }
  function header(id){return {"X-Mieza-Order-Access":get(id)};}
  window.MiezaOrderAccess={get,forget,remember,header,show,validId};
})();
