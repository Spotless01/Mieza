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
      description=el("featuredDescription"), dots=el("featuredDots"),
      controls=el("featuredControls"), position=el("featuredPosition"), previous=el("featuredPrevious"), next=el("featuredNext"), toggle=el("featuredToggle"), status=el("featuredStatus");
    let image=el("featuredImage");
    let slides=[], current=0, timer=null, hover=false, focused=false, swipe=null, suppressClickUntil=0;
    let displayed=null, pending=null, requestId=0;
    const pictures=new Map();
    // The text, price and link must never get ahead of the actual photo on a
    // slow connection. Cache the loaded Image element itself (not just its URL).
    function picture(url){
      if(pictures.has(url))return pictures.get(url);
      const result=new Promise(resolve=>{
        const img=new win.Image();
        img.decoding="async";
        let settled=false;
        const finish=ok=>{
          if(settled)return;settled=true;
          win.clearTimeout(timeout);img.onload=null;img.onerror=null;
          resolve(ok?img:null);
        };
        const timeout=win.setTimeout(()=>finish(false),20000);
        img.onload=()=>{
          if(typeof img.decode==="function")img.decode().then(()=>finish(true),()=>finish(img.naturalWidth>0));
          else finish(true);
        };
        img.onerror=()=>finish(false);
        img.src=url;
      });
      pictures.set(url,result);
      return result;
    }
    function navigationIndex(){return pending?slides.indexOf(pending):current;}
    const motion=win.matchMedia("(prefers-reduced-motion: reduce)");
    let paused=motion.matches;
    function clearTimer(){if(timer!==null){win.clearTimeout(timer);timer=null;}}
    function schedule(){
      clearTimer();
      if(slides.length>1&&!pending&&!paused&&!hover&&!focused&&!doc.hidden)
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
    async function show(index, announce=false){
      clearTimer();
      const request=++requestId;
      if(!slides.length){pending=null;displayed=null;root.hidden=true;return;}
      const item=slides[nextIndex(index,0,slides.length)];
      pending=item;
      // Leave the previously displayed product intact until the next photo is ready.
      // On first load, keep the carousel hidden until there is a valid photo.
      const loaded=await picture(item.image);
      if(request!==requestId)return; // A newer manual navigation superseded this one.
      if(!loaded){
        const failedIndex=slides.indexOf(item);
        slides.splice(failedIndex,1);
        current=Math.max(0,slides.indexOf(displayed));
        pending=null;makeDots();
        if(!slides.length){displayed=null;root.hidden=true;return;}
        // An unsuccessful request must not leave a blank slide or stop the marketplace.
        return show(failedIndex,announce);
      }
      pending=null;current=slides.indexOf(item);displayed=item;
      name.textContent=item.name;
      const town=win.MiezaSEO?.town?.(item.shopLocation) || "";
      vendor.textContent=item.shopName + (town ? " · "+town : "");
      if(position)position.textContent=(current+1)+" / "+slides.length;
      price.textContent=priceLabel(item);
      description.textContent=item.description || "";
      description.hidden=!item.description;
      loaded.alt=item.name;loaded.id="featuredImage";
      if(image!==loaded){image.replaceWith(loaded);image=loaded;}
      link.href=productHref(item);
      // The SEO helper upgrades the link only if a generated canonical page exists.
      win.MiezaSEO?.refreshLinks();
      root.hidden=false;
      if(announce)status.textContent="Featured product "+(current+1)+" of "+slides.length+": "+item.name;
      renderControls();schedule();
      // Warm only the next photo instead of fetching the full slideshow at once.
      if(slides.length>1)void picture(slides[nextIndex(current,1,slides.length)].image);
    }
    function goTo(i){paused=true;renderControls();void show(i,true);}
    previous.addEventListener("click",()=>goTo(nextIndex(navigationIndex(),-1,slides.length)));
    next.addEventListener("click",()=>goTo(nextIndex(navigationIndex(),1,slides.length)));
    toggle.addEventListener("click",()=>{paused=!paused;if(!paused){hover=false;focused=false;}renderControls();schedule();});
    root.addEventListener("pointerenter",event=>{if(event.pointerType==="mouse"){hover=true;schedule();}});
    root.addEventListener("pointerleave",()=>{hover=false;schedule();});
    root.addEventListener("focusin",()=>{focused=true;schedule();});
    root.addEventListener("focusout",event=>{if(!root.contains(event.relatedTarget)){focused=false;schedule();}});
    doc.addEventListener("visibilitychange",schedule);
    motion.addEventListener?.("change",event=>{if(event.matches){paused=true;renderControls();schedule();}});
    root.addEventListener("keydown",event=>{
      if(event.key==="ArrowLeft"||event.key==="ArrowRight"){
        event.preventDefault();goTo(nextIndex(navigationIndex(),event.key==="ArrowLeft"?-1:1,slides.length));
      }
    });
    link.addEventListener("touchstart",event=>{
      if(event.touches.length===1){swipe={x:event.touches[0].clientX,y:event.touches[0].clientY};clearTimer();}
    },{passive:true});
    link.addEventListener("touchend",event=>{
      if(swipe&&event.changedTouches.length===1&&slides.length>1){
        const dx=event.changedTouches[0].clientX-swipe.x,dy=event.changedTouches[0].clientY-swipe.y;
        if(Math.abs(dx)>42&&Math.abs(dx)>Math.abs(dy)*1.25){
          suppressClickUntil=Date.now()+500;goTo(nextIndex(navigationIndex(),dx<0?1:-1,slides.length));
        }
      }
      swipe=null;schedule();
    },{passive:true});
    link.addEventListener("touchcancel",()=>{swipe=null;schedule();},{passive:true});
    link.addEventListener("click",event=>{if(Date.now()<suppressClickUntil){event.preventDefault();event.stopPropagation();}});
    async function load(){
      try{
        const response=await win.fetch(API,{cache:"no-store",signal:win.AbortSignal.timeout(90000)});
        if(!response.ok)throw Error("Featured products unavailable");
        const data=await response.json();
        slides=normalizeSlides(data.items); current=0;
        makeDots();await show(0);
      }catch{slides=[];root.hidden=true;clearTimer();}
    }
    // Not coupled to the product catalogue load, so browsing never waits for the carousel.
    void load();
  }
  return {normalizeSlides,productHref,priceLabel,nextIndex,mount,INTERVAL};
});
