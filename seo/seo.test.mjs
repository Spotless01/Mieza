import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import SEO from "../js/seo.js";
import {buildCatalogue,normalizeCatalogue,build,sitemap} from "./build.mjs";
import {changed} from "./indexnow.mjs";
const a="aaaaaaaaaaaaaaaaaaaaaaaa", b="bbbbbbbbbbbbbbbbbbbbbbbb", c="cccccccccccccccccccccccc", d="dddddddddddddddddddddddd", e="eeeeeeeeeeeeeeeeeeeeeeee";
const sample=[{_id:a,shopName:"Local <Shop>",openingHours:{days:[0,1,2,3,4,5,6],open:"08:00",close:"22:00"},shopLocation:"Nyameso, Obuasi, Ashanti Region, Ghana",thumbnail:"https://media.miezadelivery.com/shop.jpg",email:"private@example.com",phone:"SECRET PHONE",momoNumber:"SECRET MOMO",products:[{_id:b,name:"Rice & Chicken",description:'Good food </script><script>alert(1)</script>',category:"Food & Beverages",price:40,inStock:true,image:"https://media.miezadelivery.com/rice.jpg",privateField:"SECRET PRIVATE"},{_id:c,name:"Fufu",category:"Food & Beverages",price:50,inStock:false},{_id:d,name:"Custom meal",price:10,category:"Food & Beverages",customPriceEnabled:true,inStock:true}]}];
const services=[{_id:e,title:"Phone repair",category:"Repair",description:"Repair your phone",providerName:"Local repair",location:"Obuasi, Ghana",image:"javascript:alert(1)",createdBy:"SECRET ADMIN"}];
const templates={product:await fs.readFile(new URL("../product.html",import.meta.url),"utf8"),shop:await fs.readFile(new URL("../shop.html",import.meta.url),"utf8")};
const {pages,counts}=buildCatalogue(sample,services,templates);
const pp=SEO.productPath(a,b),sp=SEO.shopPath(a);
test("generates one crawlable page per listing, plus directory, category and town",()=>{
 assert.deepEqual(counts,{vendors:1,products:3,services:1,locations:1,categories:1});
 assert.ok(pages.has(pp)&&pages.has(sp)&&pages.has(SEO.servicePath(e))&&pages.has("/catalog/"));
 const html=pages.get(pp);
 assert.match(html,/<h1 class="product-title">Rice &amp; Chicken<\/h1>/);
 assert.match(html,/<base href="\/">/);
 assert.match(html,/data-seo-product="bbbbbbbbbbbbbbbbbbbbbbbb"/);
 assert.match(html,/data-seo-reference="product"/);
 assert.match(html,/Enable JavaScript to check live availability and order/);
 assert.match(html,/js\/product-page.js/);
 assert.ok(pages.get(sp).includes(pp));
 const hub=pages.get("/catalog/");assert.match(hub,/Obuasi/);assert.ok(hub.includes(sp));
 assert.match([...pages.values()].join("\n"),/KNUST Obuasi campus/);
});
test("unique canonical metadata and escape untrusted listing data",()=>{
 const html=pages.get(pp);
 assert.equal((html.match(/rel="canonical"/g)||[]).length,1);
 assert.ok(html.includes("https://miezadelivery.com"+pp));
 assert.ok(!html.includes("</script><script>alert(1)</script>"));
 assert.ok(![...pages.values()].join("").includes("SECRET"));
 assert.ok(![...pages.values()].join("").includes("javascript:alert(1)"));
 const match=html.match(/id="miezaSeoSchema">([\s\S]*?)<\/script>/);
 const schema=JSON.parse(match[1]);assert.equal(schema.name,"Rice & Chicken");assert.equal(schema.offers.price,"40.00");
 assert.equal(SEO.productMeta(sample[0],sample[0].products[1],"/test").schema.offers.availability,"https://schema.org/OutOfStock");
 assert.equal(SEO.productMeta(sample[0],sample[0].products[2],"/test").schema.offers,undefined);
});
test("rejects malformed data; ignores disabled entries and does not publish private fields",()=>{
 assert.throws(()=>normalizeCatalogue({message:"bad"},[]));
 assert.throws(()=>normalizeCatalogue([{_id:"../x",shopName:"shop",products:[]}],[]));
 assert.throws(()=>normalizeCatalogue([{...sample[0],products:[{...sample[0].products[0],price:"bad"}]}],[]));
 assert.equal(normalizeCatalogue([{...sample[0],isActive:false}],services).shops.length,0);
 assert.equal(normalizeCatalogue(sample,[{...services[0],isActive:false}]).services.length,0);
 assert.equal(SEO.image("javascript:alert(1)"),"");
 assert.equal(SEO.town(""),"");
});
test("generated links resolve to published catalogue files and sitemap includes only public canonical URLs",()=>{
 for(const html of pages.values()){
   assert.doesNotMatch(html,/about-mieza\.html/);
   for(const [,href] of html.matchAll(/href="(\/catalog\/[^"]*)"/g))assert.ok(pages.has(href),href);
 }
 const xml=sitemap([...pages.keys()]);assert.ok(xml.includes(SEO.ORIGIN+pp));assert.ok(!xml.includes("/admin"));assert.ok(!xml.includes("product.html?"));
 assert.deepEqual(changed({[pp]:"old","/catalog/removed.html":"gone"},{[pp]:"new","/catalog/":"new"}).sort(),[SEO.ORIGIN+pp,SEO.ORIGIN+"/catalog/removed.html",SEO.ORIGIN+"/catalog/"].sort());
});
test("real build preserves public app files; publishes no production secrets",async()=>{
 const fixtures=["js/__private_test.pem","css/__private_test.json","images/__private_test.bak"];
 for(const file of fixtures)await fs.writeFile(file,"NONSECRET TEST FIXTURE",{flag:"wx"});
 let status;
 try{status=await build("seo-test-output",{shops:sample,services});}
 finally{await Promise.all(fixtures.map(file=>fs.rm(file,{force:true})));}
 const root=path.resolve("seo-test-output");
 try{
   assert.equal(status.counts.products,3);
   for(const file of ["index.html","product.html","shop.html","cart.html","admin-dashboard.html","admin-seo.html","admin-featured.html","js/featured-carousel.js","css/featured-carousel.css","js/homepage-polish.js","css/homepage-polish.css","css/shop-storefront.css","css/storefront-loading.css","css/homepage-loading.css","service-worker.js","manifest.json","robots.txt","sitemap.xml","CNAME","catalog/status.json","js/seo.js"])await fs.access(path.join(root,file));
   for(const name of ["backend",".git",".env","app","seo","upload","build","about-mieza.html","css/mieza-about.css","admin-delivery-partners.html","js/admin-delivery-partners.js","css/admin-delivery-partners.css","admin-delivery-network.html","js/admin-delivery-network.js","css/admin-delivery-network.css","admin-delivery-integration.html","js/admin-delivery-integration.js","css/admin-delivery-integration.css","admin-support.html","js/admin-support.js","css/admin-support.css",...fixtures])await assert.rejects(fs.access(path.join(root,name)));
   const statusText=await fs.readFile(path.join(root,"catalog/status.json"),"utf8");assert.ok(!statusText.includes("SECRET"));
   assert.match(await fs.readFile(path.join(root,"admin-dashboard.html"),"utf8"),/name="robots" content="noindex, follow"/);
   assert.match(await fs.readFile(path.join(root,"admin-featured.html"),"utf8"),/name="robots" content="noindex, follow"/);
   const homepage=await fs.readFile(path.join(root,"index.html"),"utf8");assert.match(homepage,/id="featuredCarousel"/);assert.ok(!homepage.includes('class="hero trust-hero"'));assert.doesNotMatch(homepage,/About Us|About Mieza|Our Mission|Our Vision|about-mieza\.html|mieza-about\.css/);
   assert.match(homepage,/<header[^>]+id="storefrontHeader"[\s\S]*?id="shopSearchInput"[\s\S]*?<\/header>/);
   assert.equal((homepage.match(/id="shopSearchInput"/g)||[]).length,1);
   assert.match(homepage,/href="#footerSocial">Media Handles/);
   assert.match(homepage,/<button type="submit" class="marketplace-search-submit" aria-label="Search products">/);
   assert.match(homepage,/id="footerSocial" aria-labelledby/);
   assert.doesNotMatch(homepage,/Browse product catalogue/i);
   assert.match(homepage,/<footer[\s\S]*?href="\/catalog\/">Browse catalogue<\/a>/);
   assert.ok(Object.hasOwn(status.pages,"/catalog/"));
   assert.ok(!Object.hasOwn(status.pages,"/about-mieza.html"));
   assert.doesNotMatch(await fs.readFile(path.join(root,"catalog","index.html"),"utf8"),/about-mieza\.html/);
   const builtShop=await fs.readFile(path.join(root,sp.slice(1)),"utf8");
   assert.match(builtShop,/css\/storefront-loading\.css/);
   assert.match(builtShop,/<main id="shop-container"><section class="shop-products" data-seo-reference="shop">/);
   assert.match(builtShop,/id="shopLoading"/);
   assert.ok(builtShop.includes(pp));
   const xml=await fs.readFile(path.join(root,"sitemap.xml"),"utf8");assert.ok(xml.includes(SEO.ORIGIN+pp));assert.ok(!xml.includes("admin-"));assert.ok(!xml.includes("about-mieza.html"));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test("browser metadata and links use generated URLs only after publication is confirmed",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/seo.js",import.meta.url),"utf8");
 const createMock=(published)=>{
   const nodes=[],link={href:SEO.ORIGIN+SEO.legacyProduct(a,b),closest:()=>null};
   const make=tag=>({tag,attrs:{},setAttribute(k,v){this.attrs[k]=v;},getAttribute(k){return this.attrs[k];},remove(){nodes.splice(nodes.indexOf(this),1);}});
   const document={title:"",createElement:make,getElementById:n=>nodes.find(x=>x.id===n),querySelectorAll:()=>[link],querySelector:sel=>sel.includes("robots")?nodes.find(x=>x.name==="robots"):null,head:{append(e){nodes.push(e);},querySelector(sel){const m=sel.match(/^meta\[(name|property)="([^"]+)"\]$/);if(m)return nodes.find(x=>x.tag==="meta"&&x.attrs[m[1]]===m[2]);if(sel==='link[rel="canonical"]')return nodes.find(x=>x.tag==="link"&&x.rel==="canonical");}}};
   const location=new URL(SEO.ORIGIN+SEO.legacyProduct(a,b));
   const window={};const ctx={window,document,location,URL,URLSearchParams,AbortSignal,fetch:async()=>({ok:published,json:async()=>({version:1,pages:{[pp]:"hash"}})})};
   vm.runInNewContext(source,ctx);return {api:window.MiezaSEO,document,nodes,link};
 };
 const online=createMock(true);online.api.liveProduct(sample[0],sample[0].products[0]);await online.api.loadPublished();await new Promise(r=>setImmediate(r));
 assert.equal(online.nodes.find(x=>x.rel==="canonical").href,SEO.ORIGIN+pp);assert.equal(online.link.href,pp);assert.match(online.document.title,/Rice & Chicken/);
 const offline=createMock(false);offline.api.liveProduct(sample[0],sample[0].products[0]);await offline.api.loadPublished();await new Promise(r=>setImmediate(r));
 assert.equal(offline.nodes.find(x=>x.rel==="canonical").href,SEO.ORIGIN+SEO.legacyProduct(a,b));assert.equal(offline.link.href,SEO.ORIGIN+SEO.legacyProduct(a,b));
 online.api.noindex();assert.equal(online.nodes.find(x=>x.name==="robots").content,"noindex, follow");
});

test("search layout isolates the submit button from global full-width form styles",async()=>{
 const css=await fs.readFile(new URL("../css/homepage-polish.css",import.meta.url),"utf8");
 const rule=(selector)=>css.split(selector+"{")[1]?.split("}")[0]||"";
 const container=rule(".mieza-homepage .main-header .marketplace-search-wrap");
 const input=rule(".mieza-homepage .main-header #shopSearchInput");
 const button=rule(".mieza-homepage .main-header #marketplaceSearchForm .marketplace-search-submit");
 assert.match(container,/display:grid;grid-template-columns:minmax\(0,1fr\) 44px/);
 assert.match(input,/min-width:0;min-height:44px;width:100%;max-width:100%/);
 assert.match(button,/width:44px;max-width:44px;min-width:44px/);
 assert.match(button,/margin:0;padding:0/);
 for(const file of ["../sitemap.xml","../catalog/index.html"]){
   assert.doesNotMatch(await fs.readFile(new URL(file,import.meta.url),"utf8"),/about-mieza\.html/);
 }
 for(const file of ["../about-mieza.html","../css/mieza-about.css"]){
   await assert.rejects(fs.access(new URL(file,import.meta.url)));
 }
});
test("homepage navigation closes correctly, preserves search access and measures the sticky header",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/homepage-polish.js",import.meta.url),"utf8");
 class Node {
  constructor(){this.attrs={};this.events={};this.classes=new Set();this.classList={toggle:(key,value)=>value?this.classes.add(key):this.classes.delete(key)};this.children=[];}
  setAttribute(key,value){this.attrs[key]=value;}
  getAttribute(key){return this.attrs[key];}
  addEventListener(key,handler){(this.events[key]??=[]).push(handler);}
  fire(key,event={}){for(const handler of this.events[key]||[])handler(event);}
  contains(target){return target===this||this.children.includes(target);}
  querySelector(){return this.children[0];}
  focus(){this.focused=true;this.fire("focus");}
 }
 const ids=["storefrontHeader","navLinks","hamburger","marketplaceSearchForm","shopSearchInput","searchSuggestions"];
 const nodes=Object.fromEntries(ids.map(id=>[id,new Node()]));
 const {storefrontHeader:header,navLinks:menu,hamburger:toggle,marketplaceSearchForm:form,shopSearchInput:search,searchSuggestions:suggestions}=nodes;
 const first=new Node();first.closest=s=>s==="a"?first:null;menu.children=[first];form.children=[search,suggestions];
 header.getBoundingClientRect=()=>({height:108.4});
 const doc=new Node(),media=new Node(),win=new Node();const styles={};
 doc.getElementById=id=>nodes[id];doc.documentElement={style:{setProperty:(k,v)=>styles[k]=v}};
 media.matches=true;win.matchMedia=()=>media;
 let resizeCallback;
 class ResizeObserver{constructor(fn){resizeCallback=fn;}observe(target){assert.equal(target,header);}}
 win.ResizeObserver=ResizeObserver;
 vm.runInNewContext(source,{document:doc,window:win,ResizeObserver});
 assert.equal(styles["--mieza-header-height"],"109px");
 assert.ok(resizeCallback);
 toggle.fire("click",{detail:0});assert.equal(toggle.attrs["aria-expanded"],"true");assert.ok(menu.classes.has("active"));assert.ok(suggestions.hidden);assert.ok(first.focused);
 doc.fire("keydown",{key:"Escape"});assert.equal(toggle.attrs["aria-expanded"],"false");assert.ok(toggle.focused);
 toggle.fire("click",{detail:1});menu.fire("click",{target:first});assert.ok(!menu.classes.has("active"));
 toggle.fire("click",{detail:1});search.fire("focus");assert.ok(!menu.classes.has("active"));
 suggestions.hidden=false;doc.fire("click",{target:new Node()});assert.equal(suggestions.hidden,true);
 toggle.fire("click",{detail:1});media.matches=false;media.fire("change");assert.equal(toggle.attrs["aria-expanded"],"false");
});

test("sticky search submits from anywhere and suggestions follow the same marketplace filters",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/shops.js",import.meta.url),"utf8");
 class Node {
  constructor(){this.events={};this.value="";this.hidden=true;this.innerHTML="";this.textContent="";}
  addEventListener(key,handler){(this.events[key]??=[]).push(handler);}
  fire(key,event={}){for(const handler of this.events[key]||[])handler(event);}
  contains(target){return this===target||target===nodes.shopSearchInput;}
  focus(){doc.activeElement=this;this.focused=true;}
  blur(){this.blurred=true;doc.activeElement=null;}
  scrollIntoView(opts){this.scroll=opts;}
 }
 const ids=["shopsGrid","marketplaceResultsTitle","marketplaceResultsCount","marketplaceActiveFilters","shopSearchInput","searchSuggestions","marketplaceSearchForm","marketplaceCategories"];
 const nodes=Object.fromEntries(ids.map(id=>[id,new Node()]));
 const doc={getElementById:id=>nodes[id]||null,activeElement:nodes.shopSearchInput};
 const products=[{_id:b,shopId:a,name:"Fried rice",category:"Food & Beverages",price:50,shopName:"Local cafe"},{_id:c,shopId:a,name:"Rice bag",category:"Groceries",price:80,shopName:"Local store"}];
 const ctx={window:{MiezaSEO:{loadPublished(){},refreshLinks(){}},matchMedia:()=>({matches:false})},document:doc,fetch:async(url)=>({ok:true,json:async()=>url.endsWith("/marketplace/products")?products:[]}),localStorage:{getItem:()=>"[]"},console,AbortController,setTimeout,clearTimeout};
 vm.runInNewContext(source,ctx);await new Promise(r=>setImmediate(r));
 // Empty Search is a focus action, not a navigation action.
 let prevented=false;const submit=()=>nodes.marketplaceSearchForm.fire("submit",{preventDefault(){prevented=true;}});
 submit();assert.ok(prevented);assert.ok(nodes.shopSearchInput.focused);assert.equal(nodes.marketplaceResultsTitle.scroll,undefined);
 const originalGrid=nodes.shopsGrid.innerHTML;
 nodes.shopSearchInput.fire("focus");assert.equal(nodes.marketplaceResultsTitle.scroll,undefined);
 nodes.shopSearchInput.value="rice";nodes.shopSearchInput.fire("input");
 assert.equal(nodes.shopsGrid.innerHTML,originalGrid);assert.equal(nodes.marketplaceResultsTitle.scroll,undefined);
 assert.equal(nodes.marketplaceResultsTitle.textContent,"All products");
 assert.match(nodes.searchSuggestions.innerHTML,/Fried rice/);assert.match(nodes.searchSuggestions.innerHTML,/Rice bag/);
 assert.equal(nodes.marketplaceResultsCount.textContent,"2 products available");
 nodes.marketplaceCategories.fire("click",{target:{closest:()=>({dataset:{category:"Food & Beverages"}})}});
 nodes.shopSearchInput.fire("input");
 assert.match(nodes.searchSuggestions.innerHTML,/Fried rice/);assert.doesNotMatch(nodes.searchSuggestions.innerHTML,/Rice bag/);
 submit();
 assert.ok(prevented);assert.ok(nodes.shopSearchInput.blurred);assert.ok(nodes.searchSuggestions.hidden);
 assert.equal(nodes.marketplaceResultsTitle.textContent,"Search results");assert.equal(nodes.marketplaceResultsTitle.scroll.block,"start");
 assert.equal(nodes.marketplaceResultsCount.textContent,"1 product available");
 assert.match(nodes.shopsGrid.innerHTML,/Fried rice/);assert.doesNotMatch(nodes.shopsGrid.innerHTML,/Rice bag/);
 assert.match(nodes.marketplaceActiveFilters.innerHTML,/Search: rice/);
 nodes.shopSearchInput.focus();nodes.shopSearchInput.value="milk";nodes.shopSearchInput.fire("input");
 assert.match(nodes.searchSuggestions.innerHTML,/No matching products/);
 assert.match(nodes.marketplaceActiveFilters.innerHTML,/Search: rice/);
 assert.match(nodes.shopsGrid.innerHTML,/Fried rice/);submit();
 assert.match(nodes.shopsGrid.innerHTML,/No products found/);
 nodes.shopSearchInput.value="";submit();assert.equal(nodes.marketplaceResultsTitle.textContent,"Food & Beverages");
});

test("product SEO pages render the real storefront geometry before live verification",()=>{
 const html=pages.get(pp);
 for(const source of [templates.product,html]){
   const headEnd=source.indexOf("</head>");
   assert.ok(source.indexOf('document.documentElement.classList.add("mieza-product-js")')<headEnd);
   assert.match(source,/#productPage \.product-loading \{ display: none; \}/);
   assert.match(source,/html\.mieza-product-js #productPage > \.product-loading \{\s*display: grid/);
   assert.match(source,/html\.mieza-product-js #productPage \.storefront-inline-loading/);
   assert.equal((source.match(/id="productLoading"/g)||[]).length,1);
   assert.doesNotMatch(source,/class="seo-snapshot"|Catalogue reference\./);
 }
 assert.match(html,/<main id="productPage"><section class="product-page" data-seo-reference="product">/);
 assert.match(html,/<div class="product-hero"><div class="product-main-image-box"><img[^>]+class="hero-image"/);
 assert.match(html,/<div class="product-card">[\s\S]*<h1 class="product-title">Rice &amp; Chicken<\/h1>/);
 assert.match(html,/<div class="price-row storefront-reference-price-row">[\s\S]*?id="productLoading"/);
 assert.match(html,/<noscript><span class="seo-published-commerce">Last published price: GH₵40\.00<\/span><\/noscript>/);
 assert.match(html,/Enable JavaScript to check live availability and order/);
 assert.match(html,/data-seo-snapshot="true"/);
 assert.doesNotMatch(pages.get(sp),/mieza-product-js|productLoading/);
});

test("product loader remains while the live API is slow, then renders only the real product",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/product-page.js",import.meta.url),"utf8");
 const bootstrap=templates.product.match(/<script>\s*(document\.documentElement\.classList\.add\("mieza-product-js"\);[\s\S]*?)<\/script>/)[1];
 const liveShop={...sample[0],openingHours:{open:"00:00",close:"23:59"}};
 for(const generated of [true,false]){
   const {context,container,loading,rootClasses,timers,liveCalls,cartCalls,nodes,requests}=setupProductLoadMock(generated,bootstrap,vm);
   assert.ok(rootClasses.has("mieza-product-js"));
   let resolveAPI;
   const pending=new Promise(resolve=>{resolveAPI=resolve;});
   context.fetch=(url,opts)=>{
     requests.push({url,opts});
     if(url.includes("/config/delivery-estimate"))return Promise.resolve({ok:true,json:async()=>({minMinutes:20,maxMinutes:50})});
     return pending;
   };
   const finished=vm.runInContext(source,context);
   await new Promise(r=>setImmediate(r));
   assert.ok(container.innerHTML.includes('id="productLoading"'));
   assert.equal(loading.message.textContent,generated?"Checking price and availability…":"Loading product…");
   assert.equal(requests[0].url,"https://mieza.onrender.com/api/marketplace/products/"+b+"?shopId="+a);
   assert.ok(requests[0].opts.signal);
   assert.equal(liveCalls.length,0);
   resolveAPI({ok:true,json:async()=>({shop:liveShop,product:sample[0].products[0],shopProducts:[sample[0].products[1]]})});
   await finished;await new Promise(r=>setImmediate(r));
   assert.match(container.innerHTML,/class="product-page"/);
   assert.match(container.innerHTML,/Rice &amp; Chicken/);
   assert.match(container.innerHTML,/id="addBtn"/);
   assert.match(container.innerHTML,/Other products from Local &lt;Shop&gt;/);
   assert.doesNotMatch(container.innerHTML,/data-seo-reference|seo-snapshot|productLoading|Check live availability/);
   assert.equal(liveCalls.length,1);
   assert.equal(nodes.addBtn.disabled,undefined);
   nodes.plusQty.onclick();
   assert.match(nodes.addBtn.textContent,/Add 2 Items/);
   nodes.addBtn.onclick();
   assert.equal(cartCalls.length,2);
   assert.equal(cartCalls[0][0],a);
   assert.equal(cartCalls[0][1]._id,b);
   assert.equal(nodes.productDeliveryEstimate.textContent,"Est. delivery: 20–50 min");
   assert.equal(timers.size,0);
 }
});

test("product loader retains read-only listing with retry on temporary failure but clears confirmed removed listings",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/product-page.js",import.meta.url),"utf8");
 const bootstrap=templates.product.match(/<script>\s*(document\.documentElement\.classList\.add\("mieza-product-js"\);[\s\S]*?)<\/script>/)[1];
 // If product-page.js fails to load, the early watchdog must offer a recovery action.
 const stalled=setupProductLoadMock(true,bootstrap,vm);
 [...stalled.timers.values()].find(x=>x.ms===85000).fn();
 assert.equal(stalled.loading.spinner.hidden,true);
 assert.equal(stalled.loading.retry.hidden,false);
 assert.match(stalled.loading.message.textContent,/couldn't load/);
 assert.ok(stalled.rootClasses.has("mieza-product-js"));
 for(const mode of ["offline","timeout","removed"]){
   const {context,container,timers,requests,noindex}=setupProductLoadMock(true,bootstrap,vm);
   context.fetch=(url,opts)=>{
     requests.push({url,opts});
     if(mode==="offline")return Promise.reject(new Error("offline"));
     if(mode==="removed")return Promise.resolve(url.endsWith("/shops")?{ok:true,json:async()=>[]}:{status:404,ok:false});
     return new Promise((_,reject)=>opts.signal.addEventListener("abort",()=>reject(new Error("timeout")),{once:true}));
   };
   const finished=vm.runInContext(source,context);
   if(mode==="timeout"){[...timers.values()].find(x=>x.ms===75000).fn();assert.ok(requests[0].opts.signal.aborted);}
   await finished;
   if(mode==="removed"){
     assert.doesNotMatch(container.innerHTML,/data-seo-reference|seo-snapshot|productLoading/);
     assert.match(container.innerHTML,/Product no longer available/);
     assert.equal(noindex.length,1);
   }else{
     assert.match(container.innerHTML,/data-seo-reference="product"/);
     assert.match(container.innerHTML,/class="product-hero"/);
     assert.doesNotMatch(container.innerHTML,/id="addBtn"|class="quantity-box"/);
     const loading=context.document.getElementById("productLoading");
     assert.match(loading.message.textContent,/couldn't load this product/);
     assert.equal(loading.retry.hidden,false);
     assert.equal(loading.spinner.hidden,true);
     assert.equal(noindex.length,0);
     assert.match(container.innerHTML,/Visit shop/);
   }
   assert.equal(timers.size,0);
 }
});

function setupProductLoadMock(generated,bootstrap,vm){
 const initial=(generated?pages.get(pp):templates.product).match(/<main id="productPage">([\s\S]*?)<\/main>/)[1];
 const container={innerHTML:initial};
 const rootClasses=new Set(),timers=new Map(),requests=[],liveCalls=[],cartCalls=[],noindex=[];
 let timerId=0;
 const loading={spinner:{hidden:false},message:{textContent:generated?"Checking price and availability…":"Loading product…"},retry:{hidden:true}};
 loading.querySelector=key=>({".product-loading-spinner":loading.spinner,".product-loading-message":loading.message,".product-loading-retry":loading.retry})[key];
 const nodes={};
 for(const key of ["mainProductImage","qty","plusQty","minusQty","addBtn","productDeliveryEstimate"]){
   nodes[key]={addEventListener(){},classList:{add(){},remove(){}},textContent:""};
 }
 const doc={
   documentElement:{classList:{add:key=>rootClasses.add(key)}},
   body:{dataset:generated?{seoProduct:b,seoShop:a,seoSnapshot:"true"}:{}},
   getElementById(key){
     if(key==="productPage")return container;
     if(key==="productLoading")return container.innerHTML.includes('id="productLoading"')?loading:null;
     return nodes[key]||null;
   },
   querySelector:()=>null,querySelectorAll:()=>[]
 };
 const window={location:{search:generated?"":"?shopId="+a+"&productId="+b},MiezaSEO:{liveProduct:(...args)=>liveCalls.push(args),noindex:()=>noindex.push(true)}};
 class TestDate extends Date { constructor(...args){super(...(args.length?args:["2026-12-25T12:00:00Z"]));} }
 const context=vm.createContext({document:doc,window,URLSearchParams,AbortController,Date:TestDate,console:{error(){}},addToCart:(...args)=>cartCalls.push(args),setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id)});
 vm.runInContext(bootstrap,context);
 return {context,container,loading,rootClasses,timers,requests,liveCalls,cartCalls,nodes,noindex};
}

test("shop SEO pages use the real storefront grid, reserve the search bar, and never expose stale commerce",()=>{
 const html=pages.get(sp);
 for(const source of [templates.shop,html]){
   const headEnd=source.indexOf("</head>");
   assert.ok(source.indexOf('document.documentElement.classList.add("mieza-shop-js")')<headEnd);
   assert.match(source,/#shop-container \.shop-loading \{ display: none; \}/);
   assert.match(source,/html\.mieza-shop-js #shop-container > \.shop-loading \{\s*display: grid/);
   assert.match(source,/html\.mieza-shop-js #shop-container \.storefront-inline-loading/);
   assert.equal((source.match(/id="shopLoading"/g)||[]).length,1);
   assert.match(source,/js\/shop-page\.js\?v=20270101-reliability/);
   assert.match(source,/css\/shop-storefront\.css/);
   assert.match(source,/id="floatingCart" class="floating-cart hidden"/);
   assert.doesNotMatch(source,/class="seo-snapshot"|Catalogue reference\./);
 }
 assert.match(html,/<main id="shop-container"><section class="shop-products" data-seo-reference="shop">/);
 assert.match(html,/<div class="shop-profile">[\s\S]*?<h1>Local &lt;Shop&gt;<\/h1>/);
 assert.match(html,/<div class="shop-profile-copy">[\s\S]*?id="shopLoading"/);
 assert.match(html,/<div class="shop-product-grid"><article class="shop-product-card">/);
 assert.match(html,/<form id="shopSearchForm" class="shop-search-form" role="search">/);
 assert.match(html,/id="shopProductSearch" disabled/);
 assert.match(html,/aria-label="Search this shop" disabled id="shopSearchSubmit"/);
 assert.ok(html.includes(pp));
 assert.match(html,/Enable JavaScript to check current stock and order/);
 assert.match(html,/data-seo-snapshot="true"/);
 assert.doesNotMatch(pages.get(pp),/mieza-shop-js|shopLoading/);
 assert.doesNotMatch(pages.get("/catalog/"),/mieza-shop-js|shopLoading/);
});

async function setupShopLoadMock(generated,legacySearch="?id="+a){
 const vm=await import("node:vm");
 const source=await fs.readFile(new URL("../js/shop-page.js",import.meta.url),"utf8");
 const bootstrap=templates.shop.match(/<script>\s*(document\.documentElement\.classList\.add\("mieza-shop-js"\);[\s\S]*?)<\/script>/)[1];
 const initial=(generated?pages.get(sp):templates.shop).match(/<main id="shop-container">([\s\S]*?)<\/main>/)[1];
 const container={innerHTML:initial};
 const loading={spinner:{hidden:false},message:{textContent:generated?"Checking shop availability…":"Loading shop…"},retry:{hidden:true}};
 loading.querySelector=sel=>({".shop-loading-spinner":loading.spinner,".shop-loading-message":loading.message,".shop-loading-retry":loading.retry})[sel];
 const rootClasses=new Set(),timers=new Map(),requests=[],liveCalls=[],noindex=[],cartCalls=[],events={};
 let timerId=0;
 const document={
   documentElement:{classList:{add:cls=>rootClasses.add(cls)}},
   body:{dataset:generated?{seoShop:a,seoSnapshot:"true"}:{}},
   getElementById:id=>id==="shop-container"?container:id==="shopLoading"&&container.innerHTML.includes('id="shopLoading"')?loading:null,
   addEventListener:(name,fn)=>{events[name]=fn;}
 };
 const window={location:{search:generated?"":legacySearch},MiezaSEO:{esc:SEO.esc,image:SEO.image,liveShop:(...args)=>liveCalls.push(args),noindex:()=>noindex.push(true)}};
 class NoonDate extends Date { constructor(...args){super(...(args.length?args:["2026-12-25T12:00:00Z"]));} }
 const context=vm.createContext({document,window,URLSearchParams,AbortController,Date:NoonDate,console:{error(){},log(){}},addToCart:(...args)=>{cartCalls.push(args);return true;},getCart:()=>[{qty:cartCalls.length}],setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId;},clearTimeout:id=>timers.delete(id)});
 vm.runInContext(bootstrap,context);
 return {context,source,run:()=>vm.runInContext(source,context),container,loading,rootClasses,timers,requests,liveCalls,noindex,cartCalls,events};
}

test("shop loader remains during slow shop requests and then renders live products, ratings, reviews and cart actions",async()=>{
 for(const generated of [true,false]){
   const m=await setupShopLoadMock(generated);
   let resolveAPI,resolveRating,resolveReviews;
   const shopPromise=new Promise(resolve=>{resolveAPI=resolve;});
   const ratingPromise=new Promise(resolve=>{resolveRating=resolve;});
   const reviewPromise=new Promise(resolve=>{resolveReviews=resolve;});
   m.context.fetch=(url,opts)=>{
     m.requests.push({url,opts});
     if(url.endsWith("/shops"))return shopPromise;
     if(url.includes("/shop-rating/"))return ratingPromise;
     if(url.includes("/reviews/shop/"))return reviewPromise;
     throw Error("Unexpected URL");
   };
   const finished=m.run();
   assert.ok(m.rootClasses.has("mieza-shop-js"));
   assert.match(m.container.innerHTML,/id="shopLoading"/);
   assert.equal(m.loading.message.textContent,generated?"Checking shop availability…":"Loading shop…");
   assert.equal(m.liveCalls.length,0);
   assert.equal(m.requests[0].url,"https://mieza.onrender.com/api/shops");
   assert.equal(m.requests[0].opts.cache,"no-store");
   assert.ok(m.requests[0].opts.signal);
   resolveAPI({ok:true,json:async()=>sample});
   await new Promise(r=>setImmediate(r));
   assert.equal(m.requests.length,3,"Both optional review requests start concurrently");
   assert.match(m.container.innerHTML,/id="shopLoading"/);
   resolveRating({ok:true,json:async()=>({average:"4.5",total:2})});
   resolveReviews({ok:true,json:async()=>[{shopRating:5,shopReview:"Great food",customerName:"Customer"}]});
   await finished;
   assert.match(m.container.innerHTML,/class="shop-products"/);
   assert.match(m.container.innerHTML,/Rice &amp; Chicken/);
   assert.match(m.container.innerHTML,/4\.5 \(2 reviews\)/);
   assert.match(m.container.innerHTML,/Great food/);
   assert.match(m.container.innerHTML,/Add to Cart/);
   assert.match(m.container.innerHTML,/Out of stock/);
   assert.match(m.container.innerHTML,/product\.html\?shopId=aaaaaaaaaaaaaaaaaaaaaaaa&amp;productId=bbbbbbbbbbbbbbbbbbbbbbbb/);
   assert.doesNotMatch(m.container.innerHTML,/data-seo-reference|seo-snapshot|shopLoading|Open live shop/);
   assert.equal(m.liveCalls.length,1);
   const product=sample[0].products[0];
   assert.match(m.container.innerHTML,/GH₵40\.00/);
   assert.match(m.container.innerHTML,/From GH₵10\.00/);
   assert.match(m.container.innerHTML,/Choose amount/);
   assert.match(m.container.innerHTML,/Customer reviews/);
   assert.match(m.container.innerHTML,/<h2 id="shopProductsTitle">Menu<\/h2>/);
   const button={classList:{add(){},remove(){}},dataset:{productId:product._id},closest:selector=>selector===".shop-add-button"?button:null};
   m.events.click({target:button,preventDefault(){}});
   assert.equal(m.cartCalls.length,1);
   assert.equal(m.cartCalls[0][0],a);
   assert.equal(m.cartCalls[0][1]._id,b);
   assert.equal(m.cartCalls[0][1].shopName,sample[0].shopName);
   assert.equal(button.textContent,"✓ Added to cart");
   assert.equal(m.timers.size,1);
   [...m.timers.values()].find(x=>x.ms===1800).fn();
   assert.equal(button.textContent,"Add to Cart");
 }
});

test("shop failures offer retry, missing shops are handled and unavailable review APIs do not block live products",async()=>{
 const stalled=await setupShopLoadMock(true);
 [...stalled.timers.values()].find(x=>x.ms===85000).fn();
 assert.equal(stalled.loading.spinner.hidden,true);
 assert.equal(stalled.loading.retry.hidden,false);
 assert.match(stalled.loading.message.textContent,/couldn't load this shop/);
 assert.ok(stalled.rootClasses.has("mieza-shop-js"));
 for(const mode of ["offline","timeout","removed","missing-id","invalid","invalid-entry","review-timeout"]){
   const m=await setupShopLoadMock(mode!=="missing-id",mode==="missing-id"?"":"?id="+a);
   m.context.fetch=(url,opts)=>{
     m.requests.push({url,opts});
     if(mode==="offline")return Promise.reject(new Error("offline"));
     if(mode==="removed")return Promise.resolve({ok:true,json:async()=>[]});
     if(mode==="invalid")return Promise.resolve({ok:true,json:async()=>({error:"bad response"})});
     if(mode==="invalid-entry")return Promise.resolve({ok:true,json:async()=>[{error:"bad response"}]});
     if(mode==="review-timeout"&&url.endsWith("/shops"))return Promise.resolve({ok:true,json:async()=>sample});
     return new Promise((_,reject)=>opts.signal.addEventListener("abort",()=>reject(new Error("timeout")),{once:true}));
   };
   const finished=m.run();
   if(mode==="timeout"){
     [...m.timers.values()].find(x=>x.ms===75000).fn();
     assert.ok(m.requests[0].opts.signal.aborted);
   }
   if(mode==="review-timeout"){
     await new Promise(r=>setImmediate(r));
     assert.equal(m.requests.length,3);
     [...m.timers.values()].find(x=>x.ms===5000).fn();
     assert.ok(m.requests[1].opts.signal.aborted);
     assert.ok(m.requests[2].opts.signal.aborted);
   }
   await finished;
   if(mode==="review-timeout"){
     assert.doesNotMatch(m.container.innerHTML,/data-seo-reference|seo-snapshot|shopLoading/);
     assert.match(m.container.innerHTML,/Rice &amp; Chicken/);
     assert.match(m.container.innerHTML,/Reviews are temporarily unavailable/);
     assert.match(m.container.innerHTML,/Rating unavailable/);
     assert.equal(m.liveCalls.length,1);
   }else if(mode==="removed"||mode==="missing-id"){
     assert.doesNotMatch(m.container.innerHTML,/data-seo-reference|seo-snapshot|shopLoading/);
     assert.match(m.container.innerHTML,/Shop (no longer available|not found)/);
     assert.equal(m.noindex.length,1);
     if(mode==="missing-id")assert.equal(m.requests.length,0);
   }else{
     assert.match(m.container.innerHTML,/data-seo-reference="shop"/);
     assert.match(m.container.innerHTML,/class="shop-product-grid"/);
     assert.doesNotMatch(m.container.innerHTML,/shop-add-button|shop-choose-amount/);
     assert.match(m.loading.message.textContent,/couldn't load this shop/);
     assert.equal(m.loading.retry.hidden,false);
     assert.equal(m.loading.spinner.hidden,true);
     assert.match(m.container.innerHTML,/View product/);
     assert.equal(m.noindex.length,0);
   }
   assert.equal(m.timers.size,0);
 }
});

test("shop actions enforce opening hours and stock, and distinguish food from other shops",async()=>{
 const m=await setupShopLoadMock(false);
 m.context.fetch=async url=>url.endsWith("/shops")?{ok:true,json:async()=>[{...sample[0],products:[{...sample[0].products[0],category:"Electronics"}]}]}:{ok:true,json:async()=>url.includes("shop-rating")?{average:0,total:0}:[]};
 await m.run();
 assert.match(m.container.innerHTML,/<h2 id="shopProductsTitle">Products<\/h2>/);
 const vm=await import("node:vm");
 assert.equal(vm.runInContext('shopOpenStatus(currentShop.openingHours,new Date("2026-12-25T01:00:00Z"))',m.context),false);
 assert.equal(vm.runInContext('shopOpenStatus(currentShop.openingHours,new Date("2026-12-25T12:00:00Z"))',m.context),true);
 assert.equal(vm.runInContext('shopOpenStatus({})',m.context),null);
 assert.equal(vm.runInContext('shopOpenStatus({days:[4],open:"00:00",close:"23:59"})',m.context),false);
 assert.equal(vm.runInContext('shopProductAction({inStock:false},true)',m.context),"Out of stock");
 assert.equal(vm.runInContext('shopProductAction({customPriceEnabled:true},true)',m.context),"Choose amount");
 vm.runInContext('currentShop.openingHours={open:"01:00",close:"02:00"}',m.context);
 const button={classList:{add(){},remove(){}},dataset:{productId:b},closest:selector=>selector===".shop-add-button"?button:null};
 m.events.click({target:button,preventDefault(){}});
 assert.equal(button.disabled,true);assert.equal(button.textContent,"Shop closed");
 assert.equal(m.cartCalls.length,0);
});

test("live shop uses real cart storage, confirms success only, updates floating counts and filters without touching other shops",async()=>{
 const vm=await import("node:vm");
 const m=await setupShopLoadMock(false);
 const ids={};
 const makeNode=()=>{
   const classes=new Set();
   return {textContent:"",innerHTML:"",hidden:false,value:"",disabled:false,
     classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v),toggle(v,on){if(on)classes.add(v);else classes.delete(v);}},
     events:{},addEventListener(name,fn){this.events[name]=fn;},focus(){this.focused=true;},blur(){this.blurred=true;},scrollIntoView(){this.scrolled=true;}};
 };
 for(const id of ["cartCount","cartCountFloat","floatingCart","shopSearchForm","shopProductSearch","shopProductGrid","shopProductsCount","shopResultsHeading","shopClearSearch","shopCartFeedback","shopOpenStatus"]) ids[id]=makeNode();
 ids.floatingCart.classList.add("hidden");
 const doc=m.context.document;
 const originalGet=doc.getElementById;
 doc.getElementById=id=>ids[id]||originalGet(id);
 doc.querySelectorAll=sel=>sel.startsWith("#")&&ids[sel.slice(1)]?[ids[sel.slice(1)]]:[];
 const data=new Map();
 let failStorage=false;
 m.context.localStorage={getItem:key=>data.get(key)||null,setItem(key,value){if(failStorage)throw Error("Storage unavailable");data.set(key,value);}};
 const otherShop={...sample[0],_id:e,products:[{...sample[0].products[0],name:"Other vendor exclusive product"}]};
 m.context.fetch=async url=>url.endsWith("/shops")?{ok:true,json:async()=>[sample[0],otherShop]}:{ok:true,json:async()=>url.includes("shop-rating")?{average:0,total:0}:[]};
 // Remove stubs before loading the real shared cart implementation.
 delete m.context.addToCart;delete m.context.getCart;
 vm.runInContext(await fs.readFile(new URL("../js/cart.js",import.meta.url),"utf8"),m.context);
 await m.run();
 m.events.DOMContentLoaded();
 assert.equal(ids.cartCount.textContent,0);
 assert.ok(ids.floatingCart.classList.contains("hidden"));
 assert.equal(ids.shopSearchForm.hidden,false);
 const btn=makeNode();
 btn.dataset={productId:b};
 btn.closest=selector=>selector===".shop-add-button"?btn:null;
 const click=()=>m.events.click({target:btn,preventDefault(){}});
 click();
 assert.equal(JSON.parse(data.get("miezaCart"))[0].qty,1);
 assert.equal(ids.cartCount.textContent,1);
 assert.equal(ids.cartCountFloat.textContent,"1 item");
 assert.ok(ids.floatingCart.classList.contains("show"));
 assert.equal(btn.textContent,"✓ Added to cart");
 assert.match(ids.shopCartFeedback.textContent,/Rice & Chicken added · 1 item in cart/);
 click();
 assert.equal(ids.cartCount.textContent,2);
 assert.match(ids.shopCartFeedback.textContent,/2 items in cart/);
 // Search input is non-disruptive until explicitly submitted.
 assert.equal(ids.shopResultsHeading.scrolled,undefined);
 ids.shopProductSearch.value="rice";
 ids.shopSearchForm.events.submit({preventDefault(){}});
 assert.match(ids.shopProductGrid.innerHTML,/Rice &amp; Chicken/);
 assert.doesNotMatch(ids.shopProductGrid.innerHTML,/Fufu|Other vendor/);
 assert.equal(ids.shopProductsCount.textContent,"1 product found");
 assert.ok(ids.shopResultsHeading.scrolled);
 assert.equal(ids.shopProductSearch.blurred,true);
 ids.shopProductSearch.value="other vendor exclusive";
 ids.shopSearchForm.events.submit({preventDefault(){}});
 assert.match(ids.shopProductGrid.innerHTML,/No matching products/);
 m.events.click({target:{closest:sel=>sel==="#shopClearSearch"?ids.shopClearSearch:null}});
 assert.equal(ids.shopProductSearch.value,"");
 assert.match(ids.shopProductGrid.innerHTML,/Fufu/);
 assert.equal(ids.shopClearSearch.hidden,true);
 // A rejected add must not announce that it was saved.
 const item=JSON.parse(data.get("miezaCart"))[0];
 item.qty=100;data.set("miezaCart",JSON.stringify([item]));
 const rejected=makeNode();rejected.dataset={productId:b};
 rejected.closest=selector=>selector===".shop-add-button"?rejected:null;
 m.events.click({target:rejected,preventDefault(){}});
 assert.match(ids.shopCartFeedback.textContent,/Could not add another item/);
 assert.equal(rejected.classList.contains("added"),false);
 item.qty=1;data.set("miezaCart",JSON.stringify([item]));failStorage=true;
 m.events.click({target:rejected,preventDefault(){}});
 assert.match(ids.shopCartFeedback.textContent,/Could not update your cart/);
 assert.equal(rejected.classList.contains("added"),false);
 assert.equal(JSON.parse(data.get("miezaCart"))[0].qty,1);
});

test("canonical link upgrade resolves published product IDs only and never guesses a seller",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/seo.js",import.meta.url),"utf8");
 const pairs=[
   ["/product.html?productId="+b,pp],
   ["/product.html?id="+b+"#details",pp+"#details"],
   ["/product.html?shopId="+a+"&productId="+b,pp],
   ["/product.html?shopId="+c+"&productId="+b,null],
   ["/product.html?productId="+c,null], // ambiguous across two vendors
   ["/product.html?productId="+d,null], // not yet published
   ["/product.html?shopId="+a+"&productId="+b+"&promo=1",null],
   ["/product.html?productId="+b+"&productId="+c,null],
   ["/product.html?shopId=bad&productId="+b,null],
   ["/shop.html?id="+a,sp],
   ["/index.html#vendor-directory","/#vendor-directory"],
   ["/index.html?search=rice",null],
   ["https://example.com/product.html?productId="+b,null],
 ];
 const status={version:1,pages:{[pp]:"hash",[sp]:"hash",[SEO.productPath(a,c)]:"hash",[SEO.productPath(e,c)]:"hash"}};
 const links=pairs.map(([href])=>({href}));
 const window={},location=new URL(SEO.ORIGIN+"/");
 vm.runInNewContext(source,{window,document:{querySelectorAll:()=>links},location,URL,AbortSignal,fetch:async()=>({ok:true,json:async()=>status})});
 await window.MiezaSEO.loadPublished();
 for(let i=0;i<pairs.length;i++)assert.equal(links[i].href,pairs[i][1]??pairs[i][0],pairs[i][0]);
 // Re-rendered links are upgraded too.
 links.push({href:"/product.html?productId="+b});
 window.MiezaSEO.refreshLinks();
 assert.equal(links.at(-1).href,pp);
 const offlineLinks=pairs.map(([href])=>({href})),offlineWindow={};
 vm.runInNewContext(source,{window:offlineWindow,document:{querySelectorAll:()=>offlineLinks},location,URL,AbortSignal,fetch:async()=>{throw Error("offline");}});
 await offlineWindow.MiezaSEO.loadPublished();offlineWindow.MiezaSEO.refreshLinks();
 assert.equal(offlineLinks[0].href,pairs[0][0]);
 assert.equal(offlineLinks[10].href,"/#vendor-directory");
});

test("generated storefronts have canonical links, the same content grid, and safe inline retry only",()=>{
 for(const [p,html] of [[pp,pages.get(pp)],[sp,pages.get(sp)]]){
   const reference=html.match(/<main id="[^"]+">([\s\S]*?)<\/main>/)[1];
   assert.match(reference,/data-seo-reference=/);
   assert.match(reference,/storefront-inline-loading/);
   assert.doesNotMatch(reference,/href="[^"]*(?:product|shop)\.html\?|id="addBtn"|shop-add-button|shop-choose-amount|add-to-cart|quantity-box|Catalogue reference/);
   // Retry is the only button: hidden until a transient failure.
   assert.equal((reference.match(/<button\b/g)||[]).length,1);
   assert.match(reference,/<button[^>]+hidden>Try again<\/button>/);
   const withJS=reference.replace(/<noscript>[\s\S]*?<\/noscript>/g,"");
   assert.doesNotMatch(withJS,/GH₵\d|Last published price|SHOP OPEN|SHOP CLOSED|Out of stock/);
   assert.match(html,new RegExp('rel="canonical" href="'+SEO.ORIGIN+p.replaceAll(".","\\.")+'"'));
 }
 assert.ok(pages.get(pp).includes('class="seo-published-commerce"'));
 assert.match(pages.get(sp),/href="\/catalog\/product-/);
 const grid=pages.get(sp).match(/<div class="shop-product-grid">([\s\S]*?)<\/section>/)[1];
 const links=[...grid.matchAll(/<a class="shop-product-link" href="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(links,sample[0].products.map(p=>SEO.productPath(a,p._id)));
});

test("pending live product prices are removed from structured offers without losing product identity",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/seo.js",import.meta.url),"utf8");
 const schema={textContent:JSON.stringify(SEO.productMeta(sample[0],sample[0].products[0],pp).schema)};
 const window={};vm.runInNewContext(source,{window,document:{getElementById:()=>schema},URL});
 window.MiezaSEO.suspendOffer();
 const value=JSON.parse(schema.textContent);assert.equal(value["@type"],"WebPage");assert.equal(value.offers,undefined);assert.equal(value.name,"Rice & Chicken");assert.equal(value.url,SEO.ORIGIN+pp);
});

test("vendor listing guidance detects repeated normalized names and generic descriptions without blocking sales",async()=>{
 const quality=(await import("../js/vendor-listing-quality.js")).default;
 const products=[{_id:a,name:"Chicken Wings"},{_id:b,name:"Chicken Wings!"},{_id:c,name:"Chicken Wings – 3 Pieces"},{_id:d,name:"Denim shorts"}];
 const warning=quality.assess(products,{name:"  CHICKEN  wings ",description:"Available in stock ✅️"});
 assert.equal(warning.duplicates,2);assert.equal(warning.descriptionWeak,true);assert.match(warning.message,/actual size, colour/);
 assert.equal(quality.assess(products,{name:"Chicken Wings",description:"Five pieces",editingId:a}).duplicates,1);
 assert.equal(quality.assess(products,{name:"Chicken Wings – 3 Pieces",description:"Three pieces",editingId:c}).message,"");
 assert.equal(quality.assess(products,{name:"Chicken Wings – 5 Pieces",description:"Five pieces"}).message,"");
 assert.equal(quality.assess(products,{name:"Denim shorts",description:"",editingId:d}).descriptionWeak,true);
 const node={textContent:"",hidden:true};
 quality.show(node,products,{name:"Chicken Wings",description:""});assert.equal(node.hidden,false);assert.match(node.textContent,/2 other products/);
 quality.show(node,products,{name:"Chicken Wings – 5 Pieces",description:"Five pieces"});assert.equal(node.hidden,true);assert.equal(node.textContent,"");
 const html=await fs.readFile(new URL("../shop-dashboard.html",import.meta.url),"utf8");
 const controller=await fs.readFile(new URL("../js/dashboard.js",import.meta.url),"utf8");
 for(const id of ["vendorAddListingHint","vendorEditListingHint"])assert.match(html,new RegExp('id="'+id+'"[^>]*role="status"'));
 assert.ok(html.indexOf("js/vendor-listing-quality.js")<html.indexOf("js/dashboard.js"));
 assert.match(controller,/quality\.show\(document\.getElementById\('vendorAddListingHint'\),currentShopProducts/);
 assert.match(controller,/description:editField\('Description'\)\?\.value,editingId:vendorEditingId/);
 assert.doesNotMatch(controller,/if\(.*(?:duplicates|descriptionWeak).*\).*return/);
});

test("malformed or mismatched product responses cannot change a canonical listing or mark it removed",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/product-page.js",import.meta.url),"utf8");
 const bootstrap=templates.product.match(/<script>\s*(document\.documentElement\.classList\.add\("mieza-product-js"\);[\s\S]*?)<\/script>/)[1];
 for(const mode of ["wrong-product","wrong-shop","malformed-fallback","wrong-seller-fallback"]){
   const m=setupProductLoadMock(true,bootstrap,vm);
   m.context.fetch=async url=>{
     if(mode==="wrong-product")return {ok:true,json:async()=>({shop:sample[0],product:{...sample[0].products[0],_id:c}})};
     if(mode==="wrong-shop")return {ok:true,json:async()=>({shop:{...sample[0],_id:e},product:sample[0].products[0]})};
     if(!url.endsWith("/shops"))return {ok:false,status:mode==="wrong-seller-fallback"?503:404};
     return {ok:true,json:async()=>mode==="malformed-fallback"?{error:"API unavailable"}:[{...sample[0],_id:e}]};
   };
   await vm.runInContext(source,m.context);
   assert.equal(m.liveCalls.length,0);assert.equal(m.noindex.length,0);
   assert.match(m.container.innerHTML,/data-seo-reference="product"/);
   assert.equal(m.loading.retry.hidden,false);
   assert.doesNotMatch(m.container.innerHTML,/id="addBtn"/);
 }
});

test("homepage first paint has a single spinner, hidden fallback actions and a crawlable catalogue link",async()=>{
 const html=await fs.readFile(new URL("../index.html",import.meta.url),"utf8");
 const css=await fs.readFile(new URL("../css/homepage-loading.css",import.meta.url),"utf8");
 assert.match(html,/id="marketplaceLoadPanel" class="marketplace-load-panel"/);
 assert.match(html,/id="marketplaceLoadSpinner"[^>]*aria-hidden="true"/);
 assert.match(html,/id="marketplaceLoadMessage">Loading products…/);
 assert.match(html,/id="marketplaceLoadActions"[^>]* hidden>/);
 assert.match(html,/id="marketplaceLoadRetry"[^>]* hidden>Try again/);
 assert.match(html,/<noscript><p>Enable JavaScript to load live products.<\/p><a[^>]+href="\/catalog\/">/);
 assert.match(html,/<footer[\s\S]*?href="\/catalog\/">Browse catalogue<\/a>/);
 assert.doesNotMatch(html,/Loading products from Mieza vendors/);
 assert.match(css,/\.marketplace-load-panel \[hidden\]\s*\{\s*display: none !important/);
 assert.match(css,/prefers-reduced-motion:\s*reduce/);
 assert.match(css,/min-height: 44px/);
});

// A deterministic clock and deferred HTTP responses exercise the real
// homepage controller without calling production or waiting 30 seconds.
async function homepageLoadingFixture(){
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/shops.js",import.meta.url),"utf8");
 class Node {
   constructor(){this.events={};this.value="";this.hidden=false;this.textContent="";this._html="";this.children=[];}
   addEventListener(name,handler){(this.events[name]??=[]).push(handler);}
   fire(name,event={}){for(const handler of this.events[name]||[])handler(event);}
   contains(child){return child===this||this.children.includes(child);}
   replaceChildren(...children){this.children=children;this._html="";}
   set innerHTML(value){this.children=[];this._html=value;}
   get innerHTML(){return this._html;}
   focus(){}
   blur(){}
   scrollIntoView(){}
 }
 const ids=["shopsGrid","vendorDirectoryGrid","marketplaceResultsTitle","marketplaceResultsCount","marketplaceActiveFilters","shopSearchInput","searchSuggestions","marketplaceSearchForm","marketplaceCategories","marketplaceSort","clearMarketplaceFilters","marketplaceLoadPanel","marketplaceLoadMessage","marketplaceLoadSpinner","marketplaceLoadActions","marketplaceLoadRetry"];
 const nodes=Object.fromEntries(ids.map(id=>[id,new Node()]));
 const {shopsGrid:grid,marketplaceLoadPanel:panel,marketplaceLoadMessage:message,marketplaceLoadSpinner:spinner,marketplaceLoadActions:actions,marketplaceLoadRetry:retry}=nodes;
 grid.replaceChildren(panel);
 actions.hidden=true;retry.hidden=true;
 const timers=new Map(),requests=[];let tick=0,next=0;
 const setTimer=(fn,delay)=>{const id=++next;timers.set(id,{fn,at:tick+delay});return id;};
 const clearTimer=id=>timers.delete(id);
 function advance(ms){
   const end=tick+ms;
   for(;;){
     const due=[...timers.entries()].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
     if(!due)break;
     tick=due[1].at;timers.delete(due[0]);due[1].fn();
   }
   tick=end;
 }
 const errors=[];
 const fetch=(url,{signal})=>new Promise((resolve,reject)=>requests.push({url,signal,resolve,reject}));
 const document={getElementById:id=>nodes[id]||null,activeElement:null};
 const context={window:{MiezaSEO:{loadPublished(){},refreshLinks(){}},matchMedia:()=>({matches:false})},document,fetch,localStorage:{getItem:()=>"[]"},console:{error:(...args)=>errors.push(args)},AbortController,setTimeout:setTimer,clearTimeout:clearTimer};
 vm.runInNewContext(source,context);
 const product={_id:b,shopId:a,name:"Rice & Chicken",category:"Food & Beverages",price:30,shopName:"Local cafe",openingHours:{days:[0,1,2,3,4,5,6],open:"00:00",close:"23:59"},inStock:true};
 const flush=()=>new Promise(r=>setImmediate(r));
 const respond=async(index,products=[product],shops=[])=>{
   requests[index].resolve({ok:true,json:async()=>products});
   requests[index+1].resolve({ok:true,json:async()=>shops});await flush();
 };
 const clickRetry=()=>grid.fire("click",{target:{closest:selector=>selector==="#marketplaceLoadRetry"?retry:null}});
 const submit=value=>{nodes.shopSearchInput.value=value;nodes.marketplaceSearchForm.fire("submit",{preventDefault(){}});};
 return {nodes,grid,panel,message,spinner,actions,retry,timers,requests,errors,advance,flush,respond,clickRetry,submit};
}

test("fast homepage requests keep fallback hidden and cancel both timers on success",async()=>{
 const f=await homepageLoadingFixture();
 assert.equal(f.requests.length,2);
 assert.ok(f.grid.contains(f.panel));assert.equal(f.actions.hidden,true);
 assert.equal(f.spinner.hidden,false);assert.match(f.message.textContent,/Loading products/);
 f.advance(9999);assert.equal(f.actions.hidden,true);
 await f.respond(0);
 assert.equal(f.timers.size,0);assert.equal(f.grid.contains(f.panel),false);
 assert.match(f.grid.innerHTML,/Rice &amp; Chicken/);assert.match(f.grid.innerHTML,/marketplace-add-btn/);
 f.advance(40000);assert.match(f.grid.innerHTML,/Rice &amp; Chicken/);
 assert.equal(f.nodes.marketplaceResultsCount.textContent,"1 product available");
});

test("slow homepage requests reveal the catalogue after 10 seconds and preserve search intent",async()=>{
 const f=await homepageLoadingFixture();
 f.submit("rice");
 f.nodes.marketplaceSort.fire("change");
 assert.ok(f.grid.contains(f.panel));assert.equal(f.actions.hidden,true);
 f.advance(10000);assert.equal(f.actions.hidden,false);assert.equal(f.retry.hidden,true);
 assert.equal(f.spinner.hidden,false);assert.match(f.message.textContent,/longer to load/);
 await f.respond(0,[{_id:b,shopId:a,name:"Rice",category:"Groceries",price:20},{_id:c,shopId:a,name:"Bread",category:"Groceries",price:10}]);
 assert.match(f.grid.innerHTML,/Rice/);assert.doesNotMatch(f.grid.innerHTML,/Bread/);
 assert.equal(f.nodes.marketplaceResultsTitle.textContent,"Search results");assert.equal(f.timers.size,0);
});

test("homepage failure offers a styled catalogue fallback and retry without duplicate requests",async()=>{
 const f=await homepageLoadingFixture();
 f.requests[0].reject(new Error("offline"));await f.flush();
 assert.equal(f.spinner.hidden,true);assert.equal(f.actions.hidden,false);assert.equal(f.retry.hidden,false);
 assert.match(f.message.textContent,/couldn't load products/);
 f.nodes.clearMarketplaceFilters.fire("click");
 assert.ok(f.grid.contains(f.panel));assert.equal(f.actions.hidden,false);
 f.clickRetry();f.clickRetry();assert.equal(f.requests.length,4);
 assert.equal(f.spinner.hidden,false);assert.equal(f.actions.hidden,true);assert.equal(f.retry.hidden,true);
 await f.respond(2,[]);assert.match(f.grid.innerHTML,/No products found/);
 assert.equal(f.nodes.marketplaceResultsCount.textContent,"0 products available");
 assert.equal(f.timers.size,0);
});

test("timed-out homepage requests cannot overwrite a new attempt even if old responses arrive later",async()=>{
 const f=await homepageLoadingFixture();
 f.advance(75000);await f.flush();
 assert.ok(f.requests.slice(0,2).every(r=>r.signal.aborted));assert.equal(f.retry.hidden,false);
 f.clickRetry();assert.equal(f.requests.length,4);
 await f.respond(2,[{_id:c,shopId:a,name:"Fresh listing",category:"Groceries",price:10}]);
 await f.respond(0,[{_id:b,shopId:a,name:"Old listing",category:"Groceries",price:40}]);
 assert.match(f.grid.innerHTML,/Fresh listing/);assert.doesNotMatch(f.grid.innerHTML,/Old listing/);
 assert.equal(f.timers.size,0);
});

test("malformed homepage responses show retry rather than false empty or purchasable results",async()=>{
 const f=await homepageLoadingFixture();
 await f.respond(0,{message:"Bad response"});
 assert.ok(f.grid.contains(f.panel));assert.equal(f.retry.hidden,false);
 assert.equal(f.nodes.marketplaceResultsCount.textContent,"");assert.equal(f.timers.size,0);
});

test("homepage defaults to alphabetical cross-vendor products, allows shopper-selected sorts and resets to A–Z",async()=>{
 const f=await homepageLoadingFixture();
 const items=[
  {_id:b,shopId:a,name:"Zebra tea",category:"Groceries",price:5,shopName:"First vendor"},
  {_id:c,shopId:a,name:"banana",category:"Groceries",price:20,shopName:"First vendor"},
  {_id:"d".repeat(24),shopId:"e".repeat(24),name:"Apple",category:"Groceries",price:10,shopName:"Second vendor"}
 ];
 const order=(names)=>{const offsets=names.map(n=>f.grid.innerHTML.indexOf(n));assert(offsets.every(i=>i>=0));assert.deepEqual(offsets,[...offsets].sort((x,y)=>x-y));};
 await f.respond(0,items);order(["Apple","banana","Zebra tea"]);
 f.nodes.marketplaceSort.value="price-low";f.nodes.marketplaceSort.fire("change");order(["Zebra tea","Apple","banana"]);
 f.nodes.marketplaceSort.value="name-desc";f.nodes.marketplaceSort.fire("change");order(["Zebra tea","banana","Apple"]);
 f.nodes.clearMarketplaceFilters.fire("click");assert.equal(f.nodes.marketplaceSort.value,"name");order(["Apple","banana","Zebra tea"]);
 const html=await fs.readFile(new URL("../index.html",import.meta.url),"utf8");
 assert.match(html,/<option value="name" selected>Name: A to Z<\/option>/);
});

test("rich result data uses real fixed prices, normal legacy stock, and closed vendor availability; no incomplete Product markup",()=>{
 const shop=sample[0],p={...shop.products[0],brand:"Example",gtin:"036000291452"};
 const old={...p};delete old.inStock;
 const live=SEO.productMeta(shop,old,pp,{orderable:true}).schema;
 assert.equal(live["@type"],"Product");assert.equal(live.offers.price,"40.00");assert.equal(live.offers.priceCurrency,"GHS");
 assert.equal(live.offers.availability,"https://schema.org/InStock");assert.equal(live.gtin12,"036000291452");assert.equal(live.brand.name,"Example");
 assert.equal(SEO.productMeta(shop,old,pp,{orderable:false}).schema.offers.availability,"https://schema.org/OutOfStock");
 assert.equal(SEO.productMeta(shop,{...old,inStock:false},pp,{orderable:true}).schema.offers.availability,"https://schema.org/OutOfStock");
 assert.equal(SEO.productMeta(shop,old,pp).schema.offers.availability,undefined);
 for(const other of [{price:"40"},{price:0},{price:NaN},{price:1.234},{price:1000001},{customPriceEnabled:true},{inStock:"false"}]){
  const result=SEO.productMeta(shop,{...p,...other},pp,{orderable:true}).schema;
  assert.equal(result["@type"],"WebPage");assert.equal(result.name,p.name);assert.equal(result.offers,undefined);
 }
 const noIdentifiers=SEO.productMeta(shop,{...p,brand:"<x>",gtin:"036000291453"},pp).schema;
 assert.equal(noIdentifiers.brand,undefined);assert.equal(noIdentifiers.gtin12,undefined);
 assert.equal(live.aggregateRating,undefined);assert.equal(live.review,undefined);
 assert.equal(live.offers.shippingDetails,undefined);assert.equal(live.offers.hasMerchantReturnPolicy,undefined);
 assert.equal(SEO.org().hasMerchantReturnPolicy.merchantReturnLink,SEO.ORIGIN+"/customer-terms.html");
 const built=buildCatalogue([{...shop,products:[old]}],[],templates);
 assert.match(built.pages.get(pp),/Brand: Example/);assert.match(built.pages.get(pp),/Barcode: 036000291452/);
 assert.match(built.pages.get(pp),/\/customer-terms\.html/);
});

test("legacy product URLs navigate only to exact published product paths, not another vendor or unknown page",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/seo.js",import.meta.url),"utf8");
 const run=async(query,known)=>{
  const redirects=[];const location=new URL(SEO.ORIGIN+"/product.html"+query);location.replace=v=>redirects.push(v);
  const window={},document={querySelectorAll:()=>[]};
  vm.runInNewContext(source,{window,document,location,URL,URLSearchParams,AbortSignal,fetch:async()=>({ok:true,json:async()=>({version:1,pages:known})})});
  return {result:await window.MiezaSEO.redirectPublishedProduct(),redirects};
 };
 assert.deepEqual(await run("?productId="+b,{[pp]:"hash"}),{result:true,redirects:[pp]});
 assert.deepEqual(await run("?shopId="+a+"&productId="+b+"#detail",{[pp]:"hash"}),{result:true,redirects:[pp+"#detail"]});
 for(const [query,known] of [
   ["?shopId="+c+"&productId="+b,{[pp]:"hash"}],
   ["?productId="+b,{[pp]:"hash",[SEO.productPath(c,b)]:"hash"}],
   ["?productId="+b+"&id="+c,{[pp]:"hash"}],
   ["?productId="+b+"&next=https://example.com",{[pp]:"hash"}],
   ["?productId="+b,{}],
   ["?productId=../bad",{[pp]:"hash"}]
 ])assert.deepEqual(await run(query,known),{result:false,redirects:[]});
});

test("read-only Merchant readiness reports eligible fixed offers separately from custom and missing information",async()=>{
 const {auditMerchantReadiness}=await import("./merchant-readiness.mjs");
 const result=auditMerchantReadiness(sample);
 assert.equal(result.products,3);assert.equal(result.fixedPriceMarkup,2);assert.equal(result.flexiblePrice,1);
 assert.equal(result.missingPhoto,2);assert.equal(result.missingDescription,2);
 assert.equal(result.missingBrand,3);assert.equal(result.missingBarcode,3);
});
