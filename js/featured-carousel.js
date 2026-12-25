/* Homepage carousel. Published product references are resolved live by the backend. */
(function(root, factory){
  const api = factory();
  if(typeof module === "object" && module.exports) module.exports = api;
  if(root) api.mount(root.document, root);
})(typeof window !== "undefined" ? window : null, function(){
  "use strict";
  const API = "https://mieza.onrender.com/api/featured-products";
  const INTERVAL = 6000;
  const MAX_SLIDES = 12;
  const validId = v => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
  function normalizeSlides(value){
    const seen = new Set(), slides = [];
    for(const item of Array.isArray(value) ? value : []){
      if(slides.length >= MAX_SLIDES) break;
      if(!item || !validId(item.shopId) || !validId(item.productId) || typeof item.name !== "string" ||
        !item.name.trim() || typeof item.shopName !== "string" || !item.shopName.trim() ||
        typeof item.price !== "number" || !Number.isFinite(item.price) || item.price < 0) continue;
      let image;
      try{ image=new URL(item.image); if(image.protocol!=="https:"||image.username||image.password)continue; }
      catch{continue;}
      const key=item.shopId.toLowerCase()+":"+item.productId.toLowerCase();
      if(seen.has(key))continue;seen.add(key);
      slides.push({...item,image:image.href});
    }
    return slides;
  }
  function productHref(slide) {
    return "/product.html?shopId=" + encodeURIComponent(slide.shopId) + "&productId=" + encodeURIComponent(slide.productId);
  }
  function priceLabel(slide) {
    const value = new Intl.NumberFormat("en-GH",{minimumFractionDigits:2,maximumFractionDigits:2}).format(slide.price);
    return (slide.customPriceEnabled ? "From " : "") + "GH₵" + value;
  }
  function nextIndex(current, step, count){ return count>0 ? ((current+step)%count+count)%count : 0; }
  function mount(doc, win){
    const root=doc.getElementById("featuredCarousel");
    if(!root)return;
    const el=id=>doc.getElementById(id);
    const link=el("featuredSlide"), name=el("featuredName"), vendor=el("featuredVendor"), price=el("featuredPrice"),
      description=el("featuredDescription"), image=el("featuredImage"), dots=el("featuredDots"),
      controls=el("featuredControls"), position=el("featuredPosition"), previous=el("featuredPrevious"), next=el("featuredNext"), toggle=el("featuredToggle"), status=el("featuredStatus");
    let slides=[], current=0, timer=null, hover=false, focused=false, swipe=null, suppressClickUntil=0;
    const motion=win.matchMedia("(prefers-reduced-motion: reduce)");
    let paused=motion.matches;
    function clearTimer(){if(timer!==null){win.clearTimeout(timer);timer=null;}}
    function schedule(){
      clearTimer();
      if(slides.length>1&&!paused&&!hover&&!focused&&!doc.hidden)
        timer=win.setTimeout(()=>{show(nextIndex(current,1,slides.length));},INTERVAL);
    }
    function renderControls(){
      controls.hidden=slides.length<=1;
      toggle.textContent=paused?"Play":"Pause";
      toggle.setAttribute("aria-label",paused?"Play automatic slides":"Pause automatic slides");
      for(const [i,dot] of [...dots.children].entries())dot.setAttribute("aria-current",String(i===current));
    }
    function makeDots(){
      dots.replaceChildren();
      slides.forEach((item,i)=>{
        const dot=doc.createElement("button");
        dot.type="button";dot.className="featured-dot";
        dot.setAttribute("aria-label","Show featured product "+(i+1)+": "+item.name);
        dot.addEventListener("click",()=>goTo(i));
        dots.append(dot);
      });
    }
    function show(index, announce=false){
      if(!slides.length){root.hidden=true;clearTimer();return;}
      root.hidden=false;current=nextIndex(index,0,slides.length);
      const item=slides[current];
      name.textContent=item.name;
      const town=win.MiezaSEO?.town?.(item.shopLocation) || "";
      vendor.textContent=item.shopName + (town ? " · "+town : "");
      if(position)position.textContent=(current+1)+" / "+slides.length;
      price.textContent=priceLabel(item);
      description.textContent=item.description || "";
      description.hidden=!item.description;
      image.alt=item.name;image.src=item.image;
      link.href=productHref(item);
      // The SEO helper upgrades the link only if a generated canonical page exists.
      win.MiezaSEO?.refreshLinks();
      if(announce)status.textContent="Featured product "+(current+1)+" of "+slides.length+": "+item.name;
      renderControls();schedule();
    }
    function goTo(i){paused=true;show(i,true);}
    previous.addEventListener("click",()=>goTo(nextIndex(current,-1,slides.length)));
    next.addEventListener("click",()=>goTo(nextIndex(current,1,slides.length)));
    toggle.addEventListener("click",()=>{paused=!paused;if(!paused){hover=false;focused=false;}renderControls();schedule();});
    root.addEventListener("pointerenter",event=>{if(event.pointerType==="mouse"){hover=true;schedule();}});
    root.addEventListener("pointerleave",()=>{hover=false;schedule();});
    root.addEventListener("focusin",()=>{focused=true;schedule();});
    root.addEventListener("focusout",event=>{if(!root.contains(event.relatedTarget)){focused=false;schedule();}});
    doc.addEventListener("visibilitychange",schedule);
    motion.addEventListener?.("change",event=>{if(event.matches){paused=true;renderControls();schedule();}});
    root.addEventListener("keydown",event=>{
      if(event.key==="ArrowLeft"||event.key==="ArrowRight"){
        event.preventDefault();goTo(nextIndex(current,event.key==="ArrowLeft"?-1:1,slides.length));
      }
    });
    link.addEventListener("touchstart",event=>{
      if(event.touches.length===1){swipe={x:event.touches[0].clientX,y:event.touches[0].clientY};clearTimer();}
    },{passive:true});
    link.addEventListener("touchend",event=>{
      if(swipe&&event.changedTouches.length===1&&slides.length>1){
        const dx=event.changedTouches[0].clientX-swipe.x,dy=event.changedTouches[0].clientY-swipe.y;
        if(Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.25){
          suppressClickUntil=Date.now()+500;goTo(nextIndex(current,dx<0?1:-1,slides.length));
        }
      }
      swipe=null;schedule();
    },{passive:true});
    link.addEventListener("touchcancel",()=>{swipe=null;schedule();},{passive:true});
    link.addEventListener("click",event=>{if(Date.now()<suppressClickUntil){event.preventDefault();event.stopPropagation();}});
    image.addEventListener("error",()=>{
      // No generic promotional artwork in place of a missing product image.
      if(!slides.length||image.src!==slides[current].image)return;
      slides.splice(current,1);makeDots();show(current);
    });
    async function load(){
      try{
        const response=await win.fetch(API,{cache:"no-store",signal:win.AbortSignal.timeout(90000)});
        if(!response.ok)throw Error("Featured products unavailable");
        const data=await response.json();
        slides=normalizeSlides(data.items); current=0;
        makeDots();show(0);
      }catch{slides=[];root.hidden=true;clearTimer();}
    }
    // Not coupled to the product catalogue load, so browsing never waits for the carousel.
    void load();
  }
  return {normalizeSlides,productHref,priceLabel,nextIndex,mount,INTERVAL};
});
