/* Shared, dependency-free metadata helpers for the storefront and Pages builder. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.MiezaSEO = api;
})(typeof window === "undefined" ? null : window, function () {
  "use strict";
  const ORIGIN = "https://miezadelivery.com";
  const API_ORIGIN = "https://mieza.onrender.com";
  const LOGO = ORIGIN + "/icons/icon-512.png";
  const SOCIAL = [
    "https://www.tiktok.com/@miezamarketplace",
    "https://www.instagram.com/miezamarketplace/",
    "https://www.threads.com/@miezamarketplace",
    "https://www.facebook.com/share/1EDVEzpDuy/",
    "https://x.com/miezaghana"
  ];
  const text = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const json = v => JSON.stringify(v).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026");
  const id = v => /^[a-f0-9]{24}$/i.test(String(v ?? "")) ? String(v).toLowerCase() : "";
  const truncate = (v,n=160) => {const s=text(v); return s.length>n?s.slice(0,n-1).trimEnd()+"…":s;};
  function image(v) {
    if (!v || typeof v !== "string") return "";
    try {
      const s=v.trim();
      const u = new URL(s, s.startsWith("/uploads/") || s.startsWith("uploads/") ? API_ORIGIN+"/" : ORIGIN+"/");
      return u.protocol==="https:" && !u.username && !u.password ? u.href : "";
    } catch { return ""; }
  }
  const productPath = (s,p) => id(s)&&id(p) ? "/catalog/product-"+id(s)+"-"+id(p)+".html" : "";
  const shopPath = s => id(s)?"/catalog/vendor-"+id(s)+".html":"";
  const servicePath = s => id(s)?"/catalog/service-"+id(s)+".html":"";
  const legacyProduct = (s,p) => "/product.html?shopId="+encodeURIComponent(s)+"&productId="+encodeURIComponent(p);
  const legacyShop = s => "/shop.html?id="+encodeURIComponent(s);
  // Only derive a town when there is a usable location label; no location is invented.
  function town(v) {
    const parts=text(v).split(",").map(text).filter(Boolean);
    if(parts.some(p=>/\bobuasi\b/i.test(p))) return "Obuasi";
    const district=parts.findIndex(p=>/\b(district|municipal|metropolitan|municipality|assembly)\b/i.test(p));
    if(district>0) return parts[district-1];
    const usable=parts.filter(p=>!/(region|district|municipal|metropolitan|ghana|assembly)\b/i.test(p) && !/^[\d\W]+$/.test(p));
    return usable.length ? truncate(usable[usable.length-1],80) : "";
  }
  const org = () => ({"@context":"https://schema.org","@type":"Organization","@id":ORIGIN+"/#organization",name:"Mieza",url:ORIGIN+"/",logo:LOGO,description:"Ghanaian online marketplace connecting customers with local vendors and delivery partners. Browse Mieza online 24/7; individual vendor hours and delivery availability vary.",sameAs:SOCIAL,hasMerchantReturnPolicy:{"@type":"MerchantReturnPolicy",merchantReturnLink:ORIGIN+"/customer-terms.html"},contactPoint:{"@type":"ContactPoint",contactType:"customer support",email:"miezadelivery@gmail.com",telephone:"+233551836194",areaServed:"GH"}});
  const website=()=>({"@context":"https://schema.org","@type":"WebSite","@id":ORIGIN+"/#website",name:"Mieza",url:ORIGIN+"/",publisher:{"@id":ORIGIN+"/#organization"},inLanguage:"en-GH"});
  function productIdentifiers(p) {
    const brand=typeof p.brand==="string" && p.brand.length<=100 && !/[\x00-\x1f\x7f<>]/.test(p.brand)?p.brand.trim():"";
    const gtin=typeof p.gtin==="string"?p.gtin:"";
    const valid=/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(gtin)&&!/^0+$/.test(gtin)&&
      (10-[...gtin.slice(0,-1)].reverse().reduce((sum,d,i)=>sum+Number(d)*(i%2===0?3:1),0)%10)%10===Number(gtin.slice(-1));
    return {brand,gtin:valid?gtin:""};
  }
  function listingPage(schema) {
    // Keep ordinary search identity without publishing an incomplete Product rich result.
    const {name,url,description,image}=schema;
    return {"@context":"https://schema.org","@type":"WebPage",name,url,...(description?{description}:{}),...(image?{image}:{})};
  }
  function productMeta(shop,p,path,{orderable}={}) {
    const name=text(p.name), seller=text(shop.shopName), locality=town(shop.shopLocation);
    const title=truncate(name+(locality?" in "+locality:"")+" | "+seller+" | Mieza",110);
    const desc=truncate((p.description?text(p.description)+" ":"")+ "Shop "+name+" from "+seller+(locality?" in "+locality:"")+". Check price, availability and delivery on Mieza.",158);
    const images=[...new Set([p.image,...(Array.isArray(p.images)?p.images:[])].map(image).filter(Boolean))];
    const {brand,gtin}=productIdentifiers(p);
    let schema={"@context":"https://schema.org","@type":"Product",name,url:ORIGIN+path,sku:String(p._id),...(text(p.description)?{description:text(p.description)}:{}),...(images.length?{image:images}:{}),...(text(p.category)?{category:text(p.category)}:{}),...(brand?{brand:{"@type":"Brand",name:brand}}:{}),...(gtin?{["gtin"+gtin.length]:gtin}:{})};
    const price=p.price;
    // Old records omit inStock; the schema default and checkout both treat them as available.
    // Explicit invalid stock data is not an offer. Closed shops are not taking orders now.
    const knownStock=p.inStock===undefined||typeof p.inStock==="boolean";
    const validPrice=Number.isFinite(price)&&price>0&&price<=1000000&&Math.abs(price*100-Math.round(price*100))<1e-6;
    if(p.customPriceEnabled!==true && validPrice && knownStock && (!shop.currency||shop.currency==="GHS")) {
      const availability=p.inStock===false||orderable===false?"OutOfStock":orderable===true?"InStock":"";
      schema.offers={"@type":"Offer",url:ORIGIN+path,price:price.toFixed(2),priceCurrency:"GHS",...(availability?{availability:"https://schema.org/"+availability}:{}),seller:{"@type":"Organization",name:seller}};
    } else schema=listingPage(schema);
    return {title,description:desc,image:images[0]||LOGO,path,schema,type:"product"};
  }
  function shopMeta(shop,path) {
    const name=text(shop.shopName), locality=town(shop.shopLocation);
    const description=truncate("Browse "+name+(locality?" in "+locality:"")+" on Mieza. Explore products, check availability and arrange delivery.",158);
    const schema={"@context":"https://schema.org","@type":"Organization",name,url:ORIGIN+path,...(image(shop.thumbnail)?{image:image(shop.thumbnail)}:{}),...(text(shop.shopLocation)?{location:{"@type":"Place",name:text(shop.shopLocation)}}:{})};
    return {title:truncate(name+(locality?" in "+locality:"")+" | Shop on Mieza",110),description,image:image(shop.thumbnail)||LOGO,path,schema,type:"website"};
  }
  function serviceMeta(s,path) {
    const title=text(s.title), location=town(s.location);
    const description=truncate(text(s.description)||"Enquire about "+title+" through Mieza.",158);
    const schema={"@context":"https://schema.org","@type":"Service",name:title,description,url:ORIGIN+path,serviceType:text(s.category),...(text(s.providerName)?{provider:{"@type":"Organization",name:text(s.providerName)}}:{}),...(text(s.location)?{areaServed:{"@type":"Place",name:text(s.location)}}:{})};
    return {title:truncate(title+(location?" in "+location:"")+" | Mieza Services",110),description,image:image(s.image)||LOGO,path,schema,type:"website"};
  }
  function head(m) {
    return '<title>'+esc(m.title)+'</title>\n<meta name="description" content="'+esc(m.description)+'">\n<link rel="canonical" href="'+esc(ORIGIN+m.path)+'">\n'+
      '<meta property="og:site_name" content="Mieza"><meta property="og:type" content="'+esc(m.type||"website")+'"><meta property="og:title" content="'+esc(m.title)+'"><meta property="og:description" content="'+esc(m.description)+'"><meta property="og:url" content="'+esc(ORIGIN+m.path)+'"><meta property="og:image" content="'+esc(m.image||LOGO)+'"><meta property="og:locale" content="en_GH">\n'+
      '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="'+esc(m.title)+'"><meta name="twitter:description" content="'+esc(m.description)+'"><meta name="twitter:image" content="'+esc(m.image||LOGO)+'">\n'+
      (m.schema?'<script type="application/ld+json" id="miezaSeoSchema">'+json(m.schema)+'</script>\n':"");
  }
  function setMeta(m) {
    if(typeof document==="undefined") return;
    document.title=m.title;
    const set=(key,value,attr="name")=>{let el=document.head.querySelector('meta['+attr+'="'+key+'"]');if(!el){el=document.createElement("meta");el.setAttribute(attr,key);document.head.append(el);}el.content=value;};
    set("description",m.description);
    for(const [k,v] of Object.entries({"og:site_name":"Mieza","og:type":m.type||"website","og:title":m.title,"og:description":m.description,"og:url":ORIGIN+m.path,"og:image":m.image||LOGO,"og:locale":"en_GH"}))set(k,v,"property");
    for(const [k,v] of Object.entries({"twitter:card":"summary_large_image","twitter:title":m.title,"twitter:description":m.description,"twitter:image":m.image||LOGO}))set(k,v);
    let canonical=document.head.querySelector('link[rel="canonical"]');
    if(!canonical){canonical=document.createElement("link");canonical.rel="canonical";document.head.append(canonical);}
    canonical.href=ORIGIN+m.path;
    let ld=document.getElementById("miezaSeoSchema");if(!ld){ld=document.createElement("script");ld.type="application/ld+json";ld.id="miezaSeoSchema";document.head.append(ld);}ld.textContent=JSON.stringify(m.schema);
  }
  let publishedPages=null, publishedRequest=null, productURLs=new Map();
  function publishedProductIndex(pages) {
    const index=new Map();
    for (const path of Object.keys(pages||{})) {
      const match=path.match(/^\/catalog\/product-([a-f0-9]{24})-([a-f0-9]{24})\.html$/);
      if (!match) continue;
      const pid=match[2];
      // Fail closed if an ID occurs under multiple sellers.
      index.set(pid,index.has(pid)?null:path);
    }
    return index;
  }
  function publishedProductPath(s,p) {
    const pid=id(p), sid=id(s);
    if (!pid || (s && !sid)) return "";
    const path=sid?productPath(sid,pid):productURLs.get(pid);
    return path && publishedPages && Object.hasOwn(publishedPages,path)?path:"";
  }
  function refreshLinks() {
    if (typeof document==="undefined") return;
    for (const link of document.querySelectorAll('a[href*="product.html?"],a[href*="shop.html?"],a[href*="index.html"]')) {
      // Never rewrite an external link or a query whose meaning is unknown.
      let u;try{u=new URL(link.href,location.href);}catch{continue;}
      if(u.origin!==location.origin)continue;
      if(u.pathname==="/index.html" && !u.search){link.href="/"+u.hash;continue;}
      if(!publishedPages)continue;
      let target="";
      if(u.pathname==="/product.html" && [...u.searchParams.keys()].every(k=>["shopId","productId","id","product"].includes(k))) {
        const ids=["productId","id","product"].flatMap(k=>u.searchParams.getAll(k));
        const shops=u.searchParams.getAll("shopId");
        if(ids.length===1 && shops.length<=1 && (!shops.length||id(shops[0])))target=publishedProductPath(shops[0],ids[0]);
      }
      else if(u.pathname==="/shop.html" && [...u.searchParams.keys()].length===1)target=shopPath(u.searchParams.get("id"));
      if(target && Object.prototype.hasOwnProperty.call(publishedPages,target))link.href=target+u.hash;
    }
  }
  function loadPublished(){
    if(typeof window==="undefined")return Promise.resolve(null);
    if(!publishedRequest)publishedRequest=(async()=>{
      try{
        const res=await fetch("/catalog/status.json",{cache:"no-store",signal:AbortSignal.timeout(5000)});
        if(!res.ok)return null;
        const status=await res.json();
        if(status.version!==1||!status.pages||typeof status.pages!=="object"||Array.isArray(status.pages))return null;
        publishedPages=status.pages;productURLs=publishedProductIndex(publishedPages);refreshLinks();return publishedPages;
      }catch{return null;}
    })();
    return publishedRequest;
  }
  async function redirectPublishedProduct() {
    if(typeof window==="undefined" || location.pathname!=="/product.html" || typeof location.replace!=="function")return false;
    const u=new URL(location.href), keys=[...u.searchParams.keys()];
    if(!keys.every(k=>["shopId","productId","id","product"].includes(k)))return false;
    const ids=["productId","id","product"].flatMap(k=>u.searchParams.getAll(k));
    const sellers=u.searchParams.getAll("shopId");
    if(ids.length!==1||!id(ids[0])||sellers.length>1||(sellers.length&&!id(sellers[0])))return false;
    await loadPublished();
    const target=publishedProductPath(sellers[0],ids[0]);
    if(!target)return false;
    location.replace(target+u.hash);
    return true;
  }
  let metaRevision=0;
  async function preferPublished(path,make,revision) {
    // A legacy URL is canonical until its generated counterpart is known to exist.
    if (!path || typeof window==="undefined" || location.pathname===path) return;
    try {
      const pages=await loadPublished();
      if(revision===metaRevision && pages && Object.prototype.hasOwnProperty.call(pages,path))setMeta(make(path));
    }catch{}
  }
  function liveProduct(shop,p,options) {
    const generated=productPath(shop._id,p._id), path=location.pathname===generated || publishedProductPath(shop._id,p._id)?generated:legacyProduct(shop._id,p._id);
    const revision=++metaRevision;const make=url=>productMeta(shop,p,url,options);setMeta(make(path));void loadPublished();refreshLinks();void preferPublished(generated,make,revision);
  }
  function liveShop(shop) {
    const generated=shopPath(shop._id),path=location.pathname===generated || (publishedPages && Object.hasOwn(publishedPages,generated))?generated:legacyShop(shop._id);
    const revision=++metaRevision;const make=url=>shopMeta(shop,url);setMeta(make(path));void loadPublished();refreshLinks();void preferPublished(generated,make,revision);
  }
  function suspendOffer(){
    ++metaRevision;
    if(typeof document==="undefined")return;
    const node=document.getElementById("miezaSeoSchema");
    if(!node)return;
    try{
      const schema=JSON.parse(node.textContent);
      if(schema["@type"]==="Product")node.textContent=JSON.stringify(listingPage(schema));
    }catch{}
  }
  function noindex(){++metaRevision;let e=document.querySelector('meta[name="robots"]');if(!e){e=document.createElement("meta");e.name="robots";document.head.append(e);}e.content="noindex, follow";document.getElementById("miezaSeoSchema")?.remove();}
  return {ORIGIN,API_ORIGIN,LOGO,SOCIAL,text,esc,json,id,truncate,image,town,productPath,shopPath,servicePath,legacyProduct,legacyShop,org,website,productMeta,productIdentifiers,shopMeta,serviceMeta,head,liveProduct,liveShop,noindex,suspendOffer,loadPublished,refreshLinks,redirectPublishedProduct};
});
