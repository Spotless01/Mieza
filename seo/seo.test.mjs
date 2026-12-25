import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import SEO from "../js/seo.js";
import {buildCatalogue,normalizeCatalogue,build,sitemap} from "./build.mjs";
import {changed} from "./indexnow.mjs";
const a="aaaaaaaaaaaaaaaaaaaaaaaa", b="bbbbbbbbbbbbbbbbbbbbbbbb", c="cccccccccccccccccccccccc", d="dddddddddddddddddddddddd", e="eeeeeeeeeeeeeeeeeeeeeeee";
const sample=[{_id:a,shopName:"Local <Shop>",shopLocation:"Nyameso, Obuasi, Ashanti Region, Ghana",thumbnail:"https://media.miezadelivery.com/shop.jpg",email:"private@example.com",phone:"SECRET PHONE",momoNumber:"SECRET MOMO",products:[{_id:b,name:"Rice & Chicken",description:'Good food </script><script>alert(1)</script>',category:"Food & Beverages",price:40,inStock:true,image:"https://media.miezadelivery.com/rice.jpg",privateField:"SECRET PRIVATE"},{_id:c,name:"Fufu",category:"Food & Beverages",price:50,inStock:false},{_id:d,name:"Custom meal",price:10,category:"Food & Beverages",customPriceEnabled:true,inStock:true}]}];
const services=[{_id:e,title:"Phone repair",category:"Repair",description:"Repair your phone",providerName:"Local repair",location:"Obuasi, Ghana",image:"javascript:alert(1)",createdBy:"SECRET ADMIN"}];
const templates={product:await fs.readFile(new URL("../product.html",import.meta.url),"utf8"),shop:await fs.readFile(new URL("../shop.html",import.meta.url),"utf8")};
const {pages,counts}=buildCatalogue(sample,services,templates);
const pp=SEO.productPath(a,b),sp=SEO.shopPath(a);
test("generates one crawlable page per listing, plus directory, category and town",()=>{
 assert.deepEqual(counts,{vendors:1,products:3,services:1,locations:1,categories:1});
 assert.ok(pages.has(pp)&&pages.has(sp)&&pages.has(SEO.servicePath(e))&&pages.has("/catalog/"));
 const html=pages.get(pp);
 assert.match(html,/<h1>Rice &amp; Chicken<\/h1>/);
 assert.match(html,/<base href="\/">/);
 assert.match(html,/data-seo-product="bbbbbbbbbbbbbbbbbbbbbbbb"/);
 assert.match(html,/seo-snapshot/);
 assert.match(html,/Check live availability &amp; order/);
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
 const status=await build("seo-test-output",{shops:sample,services});
 const root=path.resolve("seo-test-output");
 try{
   assert.equal(status.counts.products,3);
   for(const file of ["index.html","product.html","shop.html","cart.html","admin-dashboard.html","admin-seo.html","admin-featured.html","js/featured-carousel.js","css/featured-carousel.css","js/homepage-polish.js","css/homepage-polish.css","service-worker.js","manifest.json","robots.txt","sitemap.xml","CNAME","catalog/status.json","js/seo.js"])await fs.access(path.join(root,file));
   for(const name of ["backend",".git",".env","app","seo","upload","build","about-mieza.html","css/mieza-about.css"])await assert.rejects(fs.access(path.join(root,name)));
   const statusText=await fs.readFile(path.join(root,"catalog/status.json"),"utf8");assert.ok(!statusText.includes("SECRET"));
   assert.match(await fs.readFile(path.join(root,"admin-dashboard.html"),"utf8"),/name="robots" content="noindex, follow"/);
   assert.match(await fs.readFile(path.join(root,"admin-featured.html"),"utf8"),/name="robots" content="noindex, follow"/);
   const homepage=await fs.readFile(path.join(root,"index.html"),"utf8");assert.match(homepage,/id="featuredCarousel"/);assert.ok(!homepage.includes('class="hero trust-hero"'));assert.doesNotMatch(homepage,/About Us|About Mieza|Our Mission|Our Vision|about-mieza\.html|mieza-about\.css/);
   assert.match(homepage,/<header[^>]+id="storefrontHeader"[\s\S]*?id="shopSearchInput"[\s\S]*?<\/header>/);
   assert.equal((homepage.match(/id="shopSearchInput"/g)||[]).length,1);
   assert.match(homepage,/href="#footerSocial">Media Handles/);
   assert.match(homepage,/<button type="submit" class="marketplace-search-submit" aria-label="Search products">/);
   assert.match(homepage,/id="footerSocial" aria-labelledby/);
   assert.ok(!Object.hasOwn(status.pages,"/about-mieza.html"));
   assert.doesNotMatch(await fs.readFile(path.join(root,"catalog","index.html"),"utf8"),/about-mieza\.html/);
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
 const ctx={window:{MiezaSEO:{loadPublished(){},refreshLinks(){}},matchMedia:()=>({matches:false})},document:doc,fetch:async(url)=>({ok:true,json:async()=>url.endsWith("/marketplace/products")?products:[]}),localStorage:{getItem:()=>"[]"},console};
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

test("product SEO pages retain crawlable information and hide the snapshot before first paint",()=>{
 const html=pages.get(pp);
 for(const source of [templates.product,html]){
   const headEnd=source.indexOf("</head>");
   assert.ok(source.indexOf('document.documentElement.classList.add("mieza-product-js")')<headEnd);
   assert.ok(source.indexOf('html.mieza-product-js #productPage > .seo-snapshot { display: none !important; }')<headEnd);
   assert.match(source,/#productPage > \.product-loading \{ display: none; \}/);
   assert.match(source,/html\.mieza-product-js #productPage > \.product-loading \{\s*display: grid/);
   assert.match(source,/<main id="productPage">[\s\S]*?id="productLoading"[\s\S]*?Loading product…[\s\S]*?<\/main>/);
   assert.equal((source.match(/id="productLoading"/g)||[]).length,1);
 }
 assert.match(html,/<main id="productPage"><section class="seo-snapshot">/);
 assert.match(html,/<h1>Rice &amp; Chicken<\/h1>/);
 assert.match(html,/Check live availability &amp; order/);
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
   assert.equal(loading.message.textContent,"Loading product…");
   assert.equal(requests[0].url,"https://mieza.onrender.com/api/marketplace/products/"+b+"?shopId="+a);
   assert.ok(requests[0].opts.signal);
   assert.equal(liveCalls.length,0);
   resolveAPI({ok:true,json:async()=>({shop:liveShop,product:sample[0].products[0],shopProducts:[sample[0].products[1]]})});
   await finished;await new Promise(r=>setImmediate(r));
   assert.match(container.innerHTML,/class="product-page"/);
   assert.match(container.innerHTML,/Rice &amp; Chicken/);
   assert.match(container.innerHTML,/id="addBtn"/);
   assert.match(container.innerHTML,/Other products from Local &lt;Shop&gt;/);
   assert.doesNotMatch(container.innerHTML,/seo-snapshot|productLoading|Check live availability/);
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

test("product loader offers a retry on network failure or timeout and never flashes the snapshot",async()=>{
 const vm=await import("node:vm"),source=await fs.readFile(new URL("../js/product-page.js",import.meta.url),"utf8");
 const bootstrap=templates.product.match(/<script>\s*(document\.documentElement\.classList\.add\("mieza-product-js"\);[\s\S]*?)<\/script>/)[1];
 // If product-page.js fails to load, the early watchdog must offer a recovery action.
 const stalled=setupProductLoadMock(true,bootstrap,vm);
 [...stalled.timers.values()].find(x=>x.ms===25000).fn();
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
   if(mode==="timeout"){[...timers.values()].find(x=>x.ms===18000).fn();assert.ok(requests[0].opts.signal.aborted);}
   await finished;
   assert.doesNotMatch(container.innerHTML,/seo-snapshot|productLoading/);
   if(mode==="removed"){
     assert.match(container.innerHTML,/Product no longer available/);
     assert.equal(noindex.length,1);
   }else{
     assert.match(container.innerHTML,/We couldn't load this product/);
     assert.match(container.innerHTML,/Try again/);
     assert.match(container.innerHTML,/Continue shopping/);
   }
   assert.equal(timers.size,0);
 }
});

function setupProductLoadMock(generated,bootstrap,vm){
 const initial=(generated?pages.get(pp):templates.product).match(/<main id="productPage">([\s\S]*?)<\/main>/)[1];
 const container={innerHTML:initial};
 const rootClasses=new Set(),timers=new Map(),requests=[],liveCalls=[],cartCalls=[],noindex=[];
 let timerId=0;
 const loading={spinner:{hidden:false},message:{textContent:"Loading product…"},retry:{hidden:true}};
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
