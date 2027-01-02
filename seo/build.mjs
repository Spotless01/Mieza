import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import SEO from "../js/seo.js";
import {productReference,shopReference} from "./storefront-reference.mjs";

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const {ORIGIN,API_ORIGIN,LOGO,esc,text,id,image,town,head,org,website,productMeta,productIdentifiers,shopMeta,serviceMeta,productPath,shopPath,servicePath}=SEO;
const hash=s=>createHash("sha256").update(s).digest("hex");
const url=p=>ORIGIN+p;
const a=(p,label)=>'<a href="'+esc(p)+'">'+esc(label)+'</a>';
const ordered=(arr,key)=>[...arr].sort((a,b)=>text(a[key]).localeCompare(text(b[key]),"en")||String(a._id).localeCompare(String(b._id)));
const slug=v=>text(v).normalize("NFKD").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-|-$/g,"").toLowerCase().slice(0,55)||"group";
const groupPath=(kind,label)=>"/catalog/"+kind+"-"+slug(label)+"-"+hash(text(label).toLowerCase()).slice(0,10)+".html";
const pic=(src,name,cls="")=>src?'<img '+(cls?'class="'+cls+'" ':'')+'src="'+esc(src)+'" alt="'+esc(name)+'" loading="lazy" width="320" height="240">':"";
const chips=items=>'<div class="seo-chips">'+items.join("")+'</div>';
const price=p=>p.customPriceEnabled===true?"From GH₵"+p.price.toFixed(2):"GH₵"+p.price.toFixed(2);
const itemList=(items)=>({"@context":"https://schema.org","@type":"ItemList",itemListElement:items.map((item,i)=>({"@type":"ListItem",position:i+1,url:url(item.path),name:item.name}))});
const productCard=(shop,p)=>'<article class="seo-card">'+pic(image(p.image)||image(p.images?.[0]),p.name)+a(productPath(shop._id,p._id),p.name)+'<small>'+esc(shop.shopName)+' · '+esc(price(p))+(p.inStock===false?" · Out of stock":"")+'</small></article>';
const shopCard=s=>'<article class="seo-card">'+pic(image(s.thumbnail),s.shopName)+a(shopPath(s._id),s.shopName)+'<small>'+esc(s.shopLocation||"Location confirmed at checkout")+'</small></article>';
const serviceCard=s=>'<article class="seo-card">'+pic(image(s.image),s.title)+a(servicePath(s._id),s.title)+'<small>'+esc(s.location||"Confirm location with Mieza")+'</small></article>';
const grid=items=>'<div class="seo-grid">'+items.join("")+'</div>';
const snapshotNote='<p class="seo-note" role="status">Catalogue snapshot. Current availability, price and delivery are checked before ordering.</p>';
function layout(m,body) {
  return '<!doctype html>\n<html lang="en-GH"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#086b4a">'+head(m)+'<link rel="icon" href="/favicon.png"><link rel="stylesheet" href="/css/seo-catalog.css"><link rel="manifest" href="/manifest.json"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png?v=2"><link rel="stylesheet" href="/css/pwa-install.css?v=20261228-install"><script src="/js/app-update.js?v=20261215" defer></script><script src="/js/pwa-install.js?v=20261228-install" defer></script><link rel="stylesheet" href="/css/customer-support.css?v=20270101-support2"><script src="/js/customer-support.js?v=20270101-support3" defer></script></head><body class="seo-catalog"><header class="seo-catalog-header"><a href="/" aria-label="Mieza home"><img src="/icons/mieza-logo.png" alt="Mieza"></a><nav aria-label="Main navigation">'+a("/","Marketplace")+a("/catalog/","Catalogue")+a("/cart.html","Cart")+'</nav></header><div id="miezaInstallSlot"></div><main class="seo-catalog-main">'+body+'</main><footer class="seo-catalog-footer">'+a("/#contact","Contact Mieza")+a("/customer-terms.html","Customer terms")+a("/track-order.html","Track an order")+'</footer></body></html>\n';
}
function shell(template,m,body,attributes,mainId) {
  // Reuse the existing storefront, including live add-to-cart and reviews.
  let html=template.replace(/<title>[\s\S]*?<\/title>/i,()=> head(m))
    .replace(/<head>/i,'<head><base href="/">')
    .replace(/<body([^>]*)>/i,(_match,attrs)=>'<body'+attrs+' '+attributes+'>')
    // Place the existing loader inside the matching product/shop layout.
    .replace(new RegExp('(<main id="'+mainId+'">)([\\s\\S]*?)(</main>)'),(_match,open,loader,close)=>open+body(loader)+close);
  if(mainId==="shop-container"){
    // Reserve the final header height; search is unavailable until live data.
    html=html.replace('class="shop-search-form" role="search" hidden','class="shop-search-form" role="search"')
      .replace('id="shopProductSearch"','id="shopProductSearch" disabled')
      .replace('type="submit" aria-label="Search this shop"','type="submit" aria-label="Search this shop" disabled id="shopSearchSubmit"');
  }
  return html;
}
const collectionMeta=(title,description,p,schema)=>({title,description,path:p,image:LOGO,schema,type:"website"});
function ensureArray(x,label){if(!Array.isArray(x))throw Error(label+" did not return a catalogue array");return x;}
function validId(v,label){const result=id(v);if(!result)throw Error("Invalid ID in "+label);return result;}
function safeShop(s) {
  if(!s||typeof s!=="object"||!text(s.shopName)||!Array.isArray(s.products))throw Error("Malformed public vendor");
  const shop={_id:validId(s._id,"vendor"),shopName:text(s.shopName),shopLocation:text(s.shopLocation),thumbnail:image(s.thumbnail),currency:"GHS",products:[]};
  const seen=new Set();
  for(const p of s.products){
    if(!p||typeof p!=="object"||!text(p.name)||typeof p.price!=="number"||!Number.isFinite(p.price)||p.price<0)throw Error("Malformed public product");
    const record={...productIdentifiers(p),_id:validId(p._id,"product"),name:text(p.name),description:text(p.description),subcategory:text(p.subcategory),category:text(p.category)==="All"?"Other":text(p.category)||"Other",price:p.price,inStock:p.inStock===undefined?true:typeof p.inStock==="boolean"?p.inStock:null,customPriceEnabled:p.customPriceEnabled===true,image:image(p.image),thumbnail:image(p.thumbnail),images:(Array.isArray(p.images)?p.images:[]).map(image).filter(Boolean)};
    if(seen.has(record._id))throw Error("Duplicate product ID in vendor");seen.add(record._id);shop.products.push(record);
  }
  // Keep the live vendor inventory order so the grid does not jump on hydration.
  return shop;
}
function safeService(s){
  if(!s||typeof s!=="object"||!text(s.title))throw Error("Malformed public service");
  return {_id:validId(s._id,"service"),title:text(s.title),description:text(s.description),category:text(s.category),providerName:text(s.providerName),location:text(s.location),image:image(s.image)};
}
export function normalizeCatalogue(rawShops,rawServices) {
  const shops=ordered(ensureArray(rawShops,"Shops").filter(s=>s?.isApproved!==false&&s?.isActive!==false).map(safeShop),"shopName");
  const services=ordered(ensureArray(rawServices,"Services").filter(s=>s?.isActive!==false).map(safeService),"title");
  if(new Set(shops.map(x=>x._id)).size!==shops.length||new Set(services.map(x=>x._id)).size!==services.length)throw Error("Duplicate public catalogue ID");
  return {shops,services};
}
export function buildCatalogue(rawShops,rawServices,templates){
  const {shops,services}=normalizeCatalogue(rawShops,rawServices);
  const pages=new Map(),groups=new Map(),categories=new Map(),pairs=[];
  const put=(p,h)=>{if(pages.has(p))throw Error("Duplicate page "+p);pages.set(p,h);};
  function addGroup(map,key,entry){if(!key)return;const k=key.toLowerCase();if(!map.has(k))map.set(k,{name:key,items:[]});map.get(k).items.push(entry);}
  for(const s of shops){
    const sp=shopPath(s._id), location=town(s.shopLocation);
    const shopBody=loader=>shopReference(s,loader);
    put(sp,shell(templates.shop,shopMeta(s,sp),shopBody,'data-seo-shop="'+s._id+'" data-seo-snapshot="true"',"shop-container"));
    addGroup(groups,location,{kind:"shop",shop:s});
    for(const p of s.products){
      const pp=productPath(s._id,p._id),m=productMeta(s,p,pp);
      const productBody=loader=>productReference(s,p,loader);
      put(pp,shell(templates.product,m,productBody,'data-seo-shop="'+s._id+'" data-seo-product="'+p._id+'" data-seo-snapshot="true"',"productPage"));
      const pair={kind:"product",shop:s,product:p};pairs.push(pair);addGroup(groups,location,pair);addGroup(categories,p.category,pair);
    }
  }
  for(const s of services){
    const p=servicePath(s._id);
    const wa="https://wa.me/233551836194?text="+encodeURIComponent("Hello Mieza, I would like to enquire about "+s.title+". Please confirm details, availability and cost.");
    put(p,layout(serviceMeta(s,p),'<p>'+a("/catalog/","Catalogue")+' / Services</p><h1>'+esc(s.title)+'</h1>'+pic(image(s.image),s.title,"seo-service-image")+'<p>'+esc(s.description)+'</p><p>'+esc(s.category)+(s.location?" · "+esc(s.location):"")+'</p>'+(s.providerName?'<p>Provider: '+esc(s.providerName)+'</p>':"")+'<p>Confirm availability, service details and pricing with Mieza before booking.</p><a class="seo-btn" href="'+esc(wa)+'">Enquire on WhatsApp</a>'));
    addGroup(groups,town(s.location),{kind:"service",service:s});
  }
  const byProduct=(a,b)=>a.product.name.localeCompare(b.product.name,"en-GH",{sensitivity:"base",numeric:true})||a.shop._id.localeCompare(b.shop._id)||a.product._id.localeCompare(b.product._id);
  const locLinks=[],categoryLinks=[];
  for(const [_,g] of [...groups].sort()) {
    const p=groupPath("location",g.name),ss=g.items.filter(x=>x.kind==="shop"),ps=g.items.filter(x=>x.kind==="product").sort(byProduct),sv=g.items.filter(x=>x.kind==="service");
    locLinks.push(a(p,g.name));
    const name="Shop & find local services in "+g.name+" | Mieza";
    const items=[...ss.map(x=>({path:shopPath(x.shop._id),name:x.shop.shopName})),...ps.map(x=>({path:productPath(x.shop._id,x.product._id),name:x.product.name})),...sv.map(x=>({path:servicePath(x.service._id),name:x.service.title}))];
    put(p,layout(collectionMeta(name,"Explore Mieza vendors, products and services listed in "+g.name+". Confirm delivery at checkout.",p,itemList(items)),
      '<p>'+a("/catalog/","Catalogue")+'</p><h1>Online shopping in '+esc(g.name)+'</h1><p>Browse local listings on Mieza. Actual delivery depends on your address, vendor availability and rider coverage.</p>'+(g.name==="Obuasi"?'<p>Shopping near KNUST Obuasi campus? Enter your actual hostel, campus or home address at checkout to check the delivery fee and availability.</p>':"")+snapshotNote+(ss.length?'<h2>Local vendors</h2>'+grid(ss.map(x=>shopCard(x.shop))):"")+(ps.length?'<h2>Products'+(ps.some(x=>/food|beverage|restaurant|catering/i.test(x.product.category))?" including food and drinks":"")+'</h2>'+grid(ps.map(x=>productCard(x.shop,x.product))):"")+(sv.length?'<h2>Local services</h2>'+grid(sv.map(x=>serviceCard(x.service))):"")));
    // Category + town pages only for meaningful real inventories (not keyword-only pages).
    const byCat=new Map();ps.forEach(x=>addGroup(byCat,x.product.category,x));
    for(const [,cat] of byCat){
      if(cat.items.length<2)continue;
      const cp=groupPath("local-category",g.name+" / "+cat.name),label=cat.name+" in "+g.name;
      const cm=collectionMeta(label+" | Mieza", "Explore "+label+" from local Mieza vendors and check delivery to your address.",cp,itemList(cat.items.map(x=>({path:productPath(x.shop._id,x.product._id),name:x.product.name}))));
      put(cp,layout(cm,'<p>'+a(p,g.name)+'</p><h1>'+esc(label)+'</h1><p>Compare products from local vendors. '+( /food|beverage|restaurant|catering/i.test(cat.name)?"For food delivery, check preparation time and rider availability at checkout.":"Check availability and delivery at checkout.")+'</p>'+snapshotNote+grid(cat.items.map(x=>productCard(x.shop,x.product)))));
      // Add discoverable links to the relevant location hub.
      pages.set(p,pages.get(p).replace("</main>",'<p>'+a(cp,label)+'</p></main>'));
    }
  }
  for(const [_,g] of [...categories].sort()){
    const p=groupPath("category",g.name);g.items.sort(byProduct);categoryLinks.push(a(p,g.name));
    put(p,layout(collectionMeta(g.name+" | Mieza Marketplace","Shop "+g.name+" from local Mieza vendors in Ghana.",p,itemList(g.items.map(x=>({path:productPath(x.shop._id,x.product._id),name:x.product.name})))),'<p>'+a("/catalog/","Catalogue")+'</p><h1>'+esc(g.name)+'</h1><p>Browse '+esc(g.name)+' from local Mieza vendors. Open a product to check its current price and availability.</p>'+snapshotNote+grid(g.items.map(x=>productCard(x.shop,x.product)))));
  }
  const directoryItems=[...shops.map(s=>({path:shopPath(s._id),name:s.shopName})),...services.map(s=>({path:servicePath(s._id),name:s.title}))];
  put("/catalog/",layout(collectionMeta("Products, vendors & local services in Ghana | Mieza","Explore the Mieza catalogue of local shops, products and services. Browse by category or location and check delivery.", "/catalog/",itemList(directoryItems)), '<h1>Explore Mieza’s catalogue</h1><p>Discover products from approved, active vendors and find local services across listed locations in Ghana.</p><a class="seo-btn" href="/">Open live marketplace</a>'+snapshotNote+(locLinks.length?'<h2>Browse by location</h2>'+chips(locLinks):"")+(categoryLinks.length?'<h2>Shop by category</h2>'+chips(categoryLinks):"")+'<h2>Vendors</h2>'+grid(shops.map(shopCard))+(services.length?'<h2>Services</h2>'+grid(services.map(serviceCard)):"")+(shops.length?"":"<p>No vendors currently listed. Check the live marketplace or contact Mieza.</p>")));
  return {pages,counts:{vendors:shops.length,products:pairs.length,services:services.length,locations:groups.size,categories:categories.size}};
}
export function sitemap(paths){
  if(paths.length>50000)throw Error("Sitemap limit reached; split into multiple sitemaps before publishing");
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(p=>"  <url><loc>"+esc(url(p))+"</loc></url>").join("\n")+"\n</urlset>\n";
}
export async function getJSON(endpoint) {
  let error;
  for(let i=0;i<3;i++){
    try{
      const response=await fetch(API_ORIGIN+endpoint,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(100000)});
      if(!response.ok)throw Error(endpoint+" HTTP "+response.status);
      return await response.json();
    }catch(e){error=e;if(i<2)await new Promise(r=>setTimeout(r,5000*(i+1)));}
  }
  throw error;
}
// Public allowlist: never publish the backend, secrets, Git history or Android artifacts.
export async function build(out, {shops,services}={}){
  const target=path.resolve(out);if(![path.join(ROOT,"_site"),path.join(ROOT,"seo-test-output")].includes(target))throw Error("Output must be _site or seo-test-output");
  const product=await fs.readFile(path.join(ROOT,"product.html"),"utf8"),shop=await fs.readFile(path.join(ROOT,"shop.html"),"utf8");
  const catalog=buildCatalogue(shops??await getJSON("/api/shops"),services??await getJSON("/api/services"),{product,shop});
  await fs.rm(target,{recursive:true,force:true});await fs.mkdir(target,{recursive:true});
  for(const name of await fs.readdir(ROOT)){
    if(["admin-delivery-partners.html","admin-delivery-network.html","admin-delivery-integration.html","admin-support.html"].includes(name))continue;
    if(fsSync.lstatSync(path.join(ROOT,name)).isSymbolicLink())continue;
    if(/^[\w.-]+\.html$/.test(name)||["CNAME","robots.txt","sitemap.xml","manifest.json","manifest-checksum.txt","twa-manifest.json","service-worker.js","favicon.ico","favicon.png","favicon-16.png","store_icon.png",".nojekyll"].includes(name))await fs.copyFile(path.join(ROOT,name),path.join(target,name));
  }
  for(const name of ["css","js","images","icons",".well-known"]){
    try{await fs.cp(path.join(ROOT,name),path.join(target,name),{recursive:true,filter:(src)=>{const base=path.basename(src);if(["admin-delivery-partners.js","admin-delivery-partners.css","admin-delivery-network.js","admin-delivery-network.css","admin-delivery-integration.js","admin-delivery-integration.css","admin-support.js","admin-support.css"].includes(base))return false; if(fsSync.lstatSync(src).isSymbolicLink())return false; if(fsSync.lstatSync(src).isDirectory())return !base.startsWith(".")||base===".well-known";return !base.startsWith(".")&&({css:/\.css$/i,js:/\.js$/i,images:/\.(?:png|jpe?g|webp|gif|svg|ico)$/i,icons:/\.(?:png|jpe?g|webp|gif|svg|ico)$/i,".well-known":/^(?:assetlinks\.json|security\.txt|apple-app-site-association)$/}[name]).test(base);}});}catch(e){if(e.code!=="ENOENT")throw e;}
  }
  await fs.writeFile(path.join(target,".nojekyll"),"");
  const fixed=["/","/customer-terms.html","/shop-register.html","/rider-register.html"];
  const hashes={};
  for(const p of fixed){const file=p==="/"?"index.html":p.slice(1);hashes[p]=hash(await fs.readFile(path.join(target,file)));}
  for(const [p,html] of catalog.pages){
    const file=path.join(target,p.slice(1)+(p.endsWith("/")?"index.html":""));await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,html);hashes[p]=hash(html);
  }
  await fs.writeFile(path.join(target,"sitemap.xml"),sitemap(Object.keys(hashes).sort()));
  const status={version:1,generatedAt:new Date().toISOString(),counts:catalog.counts,pages:hashes};
  await fs.writeFile(path.join(target,"catalog/status.json"),JSON.stringify(status));
  await fs.copyFile(path.join(ROOT,"seo/indexnow-key.txt"),path.join(target,(await fs.readFile(path.join(ROOT,"seo/indexnow-key.txt"),"utf8")).trim()+".txt"));
  console.log("Public catalogue:",catalog.counts,"indexable URLs:",Object.keys(hashes).length);
  return status;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  build(process.argv[2]||"_site").catch(e=>{console.error("SEO build failed; existing deployment should be retained:",e.message);process.exitCode=1;});
}
