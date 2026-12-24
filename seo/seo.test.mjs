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
   for(const file of ["index.html","product.html","shop.html","cart.html","admin-dashboard.html","admin-seo.html","admin-featured.html","js/featured-carousel.js","css/featured-carousel.css","service-worker.js","manifest.json","robots.txt","sitemap.xml","CNAME","catalog/status.json","js/seo.js"])await fs.access(path.join(root,file));
   for(const name of ["backend",".git",".env","app","seo","upload","build"])await assert.rejects(fs.access(path.join(root,name)));
   const statusText=await fs.readFile(path.join(root,"catalog/status.json"),"utf8");assert.ok(!statusText.includes("SECRET"));
   assert.match(await fs.readFile(path.join(root,"admin-dashboard.html"),"utf8"),/name="robots" content="noindex, follow"/);
   assert.match(await fs.readFile(path.join(root,"admin-featured.html"),"utf8"),/name="robots" content="noindex, follow"/);
   const homepage=await fs.readFile(path.join(root,"index.html"),"utf8");assert.match(homepage,/id="featuredCarousel"/);assert.ok(!homepage.includes('class="hero trust-hero"'));assert.match(homepage,/Mieza connects customers in Ghana/);
   const xml=await fs.readFile(path.join(root,"sitemap.xml"),"utf8");assert.ok(xml.includes(SEO.ORIGIN+pp));assert.ok(!xml.includes("admin-"));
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
