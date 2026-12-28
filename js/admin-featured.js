(async function(){
  "use strict";
  const admin=await verifyAdminAccess(["owner","cofounder","staff"]);
  if(!admin)return;
  const API="https://mieza.onrender.com/api/featured-products/admin";
  const $=id=>document.getElementById(id);
  const main=$("featuredAdminContent"), feedback=$("featuredFeedback"), search=$("featuredSearch"),
    filter=$("featuredVendorFilter"), selection=$("featuredSelection"), catalogue=$("featuredCandidates"),
    publish=$("featuredPublish"), more=$("featuredMore"), clear=$("featuredClear"), reload=$("featuredReload");
  const state={revision:0,limit:12,selected:[],candidates:[],original:"[]",loaded:false,loading:false,saving:false,conflict:false,shown:24};
  main.hidden=false;
  const key=x=>x.shopId+":"+x.productId;
  const refs=()=>state.selected.map(({shopId,productId})=>({shopId,productId}));
  const dirty=()=>JSON.stringify(refs())!==state.original;
  const unavailable=()=>state.selected.some(item=>item.available===false);
  const money=x=>(x.customPriceEnabled?"From ":"")+"GH₵"+Number(x.price).toFixed(2);
  function note(message,error=false){feedback.textContent=message;feedback.dataset.error=String(error);}
  function make(tag,cls,value){const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e;}
  function btn(label,fn,disabled=false,cls="fa-secondary"){
    const b=make("button",cls,label);b.type="button";b.disabled=disabled;b.addEventListener("click",fn);return b;
  }
  function photo(item){
    if(item.image){
      const img=document.createElement("img");
      img.alt=item.name || "";img.loading="lazy";img.decoding="async";img.src=item.image;
      img.addEventListener("error",()=>img.replaceWith(make("span","fa-no-image","No image")),{once:true});
      return img;
    }
    return make("span","fa-no-image","No image");
  }
  function info(item){
    const box=make("div","fa-item-meta");
    box.append(make("p","fa-title",item.name||"Unavailable product"));
    if(item.available===false){
      box.append(make("small","", "Removed, unavailable or image missing. Remove it before publishing."));
    }else{
      const town=window.MiezaSEO?.town?.(item.shopLocation) || "";
      box.append(make("small","",item.shopName+(town?" · "+town:"")),make("strong","",money(item)));
    }
    return box;
  }
  function updateControls(){
    const blocked=!state.loaded||state.loading||state.saving||state.conflict;
    search.disabled=filter.disabled=blocked;
    reload.disabled=state.loading||state.saving; clear.disabled=blocked||!state.selected.length;
    publish.disabled=blocked||!dirty()||unavailable();
    $("featuredSelectedCount").textContent=state.selected.length+" / "+state.limit;
    $("featuredPublishState").textContent=state.saving?"Publishing…":state.conflict?"Reload required":!state.loaded?"Not loaded":dirty()?"Unpublished changes":"Slideshow up to date";
    $("featuredPublishHint").textContent=unavailable()?"Remove unavailable items before publishing.":state.selected.length?state.selected.length+" selected · shown in this order":"No slides selected; slideshow will be hidden.";
    publish.textContent=state.saving?"Publishing…":"Publish slideshow";
  }
  function renderSelection(){
    selection.replaceChildren();
    if(!state.selected.length){
      selection.append(make("p","fa-empty",state.loaded?"No featured products selected. Add products from the catalogue.":"Loading selected products…"));
    }else state.selected.forEach((item,i)=>{
      const row=make("article","fa-selected-item"+(item.available===false?" fa-unavailable":""));
      const controls=make("div","fa-row-actions");
      const busy=state.loading||state.saving||state.conflict;
      const up=btn("↑ Move up",()=>move(i,-1),busy||i===0);
      const down=btn("↓ Move down",()=>move(i,1),busy||i===state.selected.length-1);
      const remove=btn("Remove",()=>{state.selected.splice(i,1);render();},busy,"fa-remove");
      up.setAttribute("aria-label","Move "+(item.name||"unavailable product")+" up");
      down.setAttribute("aria-label","Move "+(item.name||"unavailable product")+" down");
      remove.setAttribute("aria-label","Remove "+(item.name||"unavailable product"));
      controls.append(up,down,remove);row.append(make("span","fa-order",String(i+1)),photo(item),info(item),controls);
      selection.append(row);
    });
  }
  function move(i,step){
    const j=i+step;
    if(j<0||j>=state.selected.length)return;
    [state.selected[i],state.selected[j]]=[state.selected[j],state.selected[i]];
    render();
    // Restore keyboard focus after replacing reordered rows.
    selection.children[j]?.querySelector(step<0?"button:first-child":"button:nth-child(2)")?.focus();
  }
  function renderCatalogue(){
    const q=search.value.trim().toLowerCase(), vendor=filter.value;
    const matching=state.candidates.filter(x=>(!vendor||x.shopId===vendor)&&(!q||[x.name,x.shopName,x.category,x.shopLocation].join(" ").toLowerCase().includes(q)));
    const selectedKeys=new Set(state.selected.map(key));
    catalogue.replaceChildren();
    const blocked=!state.loaded||state.loading||state.saving||state.conflict;
    for(const item of matching.slice(0,state.shown)){
      const chosen=selectedKeys.has(key(item));
      const card=make("article","fa-product");
      const action=btn(chosen?"✓ Selected":"Add",()=>{if(state.selected.length>=state.limit||state.selected.some(x=>key(x)===key(item)))return;state.selected.push({...item,available:true});render();},blocked||chosen||state.selected.length>=state.limit,chosen?"fa-secondary":"fa-primary");
      action.setAttribute("aria-label",chosen?item.name+" is selected":"Feature "+item.name);
      card.append(photo(item),info(item),action);catalogue.append(card);
    }
    if(!matching.length)catalogue.append(make("p","fa-empty",state.loaded?"No eligible products match your search.":"Loading products…"));
    $("featuredResultsCount").textContent=state.loaded?matching.length+" eligible product"+(matching.length===1?"":"s"):"";
    more.hidden=matching.length<=state.shown;more.disabled=blocked;
  }
  function render(){renderSelection();renderCatalogue();updateControls();}
  async function request(method="GET",data){
    const token=sessionStorage.getItem("adminToken");
    const response=await fetch(API,{method,cache:"no-store",headers:{Authorization:"Bearer "+token,...(data?{"Content-Type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(90000)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok){const error=new Error(result.message||"Request failed ("+response.status+")");error.status=response.status;throw error;}
    return result;
  }
  async function load(confirmDiscard=false){
    if(state.loading||state.saving)return;
    if(confirmDiscard&&dirty()&&!window.confirm("Discard unpublished changes and reload the current slideshow?"))return;
    state.loading=true;render();note("Loading featured products…");
    try{
      const data=await request();
      if(!Array.isArray(data.items)||!Array.isArray(data.candidates)||!Number.isSafeInteger(data.revision))throw Error("Unexpected catalogue response.");
      state.revision=data.revision;state.limit=Number.isSafeInteger(data.limit)?data.limit:12;
      state.selected=data.items;state.candidates=data.candidates;state.original=JSON.stringify(refs());state.loaded=true;state.conflict=false;state.shown=24;
      const selectedVendor=filter.value;const allVendors=new Map(state.candidates.map(x=>[x.shopId,x.shopName]));
      filter.replaceChildren(new Option("All vendors",""));
      for(const [id,label] of [...allVendors].sort((a,b)=>a[1].localeCompare(b[1])))filter.add(new Option(label,id));
      filter.value=allVendors.has(selectedVendor)?selectedVendor:"";
      note(unavailable()?"Some published products are unavailable and are hidden from customers. Remove them before publishing.":"Catalogue ready.",unavailable());
    }catch(error){
      note(error.status===401||error.status===403?"Your admin session is no longer authorized. Sign in again.":"Could not load the catalogue. "+error.message,true);
      if(!state.loaded)state.selected=[];state.conflict=true;
    }finally{state.loading=false;render();}
  }
  async function save(){
    if(publish.disabled)return;
    state.saving=true;render();note("Publishing your slideshow…");
    try{
      const data=await request("PUT",{revision:state.revision,items:refs()});
      if(!Number.isSafeInteger(data.revision)||!Array.isArray(data.items))throw Error("Could not confirm publication.");
      state.revision=data.revision;state.selected=data.items;state.original=JSON.stringify(refs());state.conflict=false;
      note(state.selected.length?"Slideshow published. Customers see the selected products when they open or refresh Mieza.":"Slideshow cleared. Customers will no longer see a featured carousel.");
    }catch(error){
      if(error.status===409||error.status===400||error.status>=500||!error.status)state.conflict=true;
      note(error.message+(state.conflict?" Refresh the catalogue before trying again.":""),true);
    }finally{state.saving=false;render();}
  }
  reload.addEventListener("click",()=>load(true));
  search.addEventListener("input",()=>{state.shown=24;renderCatalogue();});
  filter.addEventListener("change",()=>{state.shown=24;renderCatalogue();});
  more.addEventListener("click",()=>{state.shown+=24;renderCatalogue();});
  clear.addEventListener("click",()=>{if(window.confirm("Remove all selected products? The carousel is hidden only when you publish this change.")){state.selected=[];render();}});
  publish.addEventListener("click",save);
  window.addEventListener("beforeunload",e=>{if(dirty()){e.preventDefault();e.returnValue="";}});
  await load();
})();
