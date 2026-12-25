const test=require("node:test");
const assert=require("node:assert/strict");
const {MAX_FEATURED,key,candidates,publicProduct,resolveSelection,validateSelection,imageUrl}=require("../utils/featuredProducts");
const Carousel=require("../../js/featured-carousel");
const A="aaaaaaaaaaaaaaaaaaaaaaaa",B="bbbbbbbbbbbbbbbbbbbbbbbb",C="cccccccccccccccccccccccc",D="dddddddddddddddddddddddd",E="eeeeeeeeeeeeeeeeeeeeeeee";
const product=(id=B,name="Rice")=>({_id:id,name,price:40,category:"Food",image:"https://media.miezadelivery.com/rice.jpg",inStock:true,privateField:"SECRET"});
const vendor=(id=A,products=[product()])=>({_id:id,shopName:"Local shop",shopLocation:"Obuasi, Ghana",isApproved:true,isActive:true,currency:"GHS",email:"PRIVATE",products});
const reference=(shopId=A,productId=B)=>({shopId,productId});
test("validate curated product references, limits, uniqueness and revision",()=>{
 assert.deepEqual(validateSelection({revision:0,items:[reference(A.toUpperCase(),B.toUpperCase())]}),{revision:0,items:[reference()]});
 assert.deepEqual(validateSelection({revision:2,items:[]}),{revision:2,items:[]});
 for(const body of [{revision:-1,items:[]},{revision:1.5,items:[]},{revision:0,items:[{shopId:{$ne:null},productId:B}]},{revision:0,items:[reference(),reference()]},{revision:0,items:Array(MAX_FEATURED+1).fill(reference())},{items:[]}])
   assert.throws(()=>validateSelection(body));
});
test("only approved, active, available products with valid images can be featured",()=>{
 const base=vendor();
 assert.ok(publicProduct(base,base.products[0]));
 assert.equal(publicProduct({...base,isApproved:false},base.products[0]),null);
 assert.equal(publicProduct({...base,isActive:false},base.products[0]),null);
 for(const patch of [{inStock:false},{isActive:false},{price:-1},{price:"20"},{image:"javascript:alert(1)"},{image:""},{name:""}])assert.equal(publicProduct(base,{...base.products[0],...patch}),null);
 assert.equal(imageUrl("/uploads/image.png"),"https://mieza.onrender.com/uploads/image.png");
 assert.equal(imageUrl("https://user:pass@example.com/x"),"");
 assert.equal(publicProduct(base,{...product(),image:"",images:["https://media.miezadelivery.com/another.png"]}).image,"https://media.miezadelivery.com/another.png");
});
test("order preserved and stale entries automatically skipped, admin can see stale references",()=>{
 const first=vendor(A,[product(B,"Rice"),{...product(C,"Fufu"),inStock:false}]);
 const second=vendor(D,[{...product(E,"Bag"),price:120,customPriceEnabled:true}]);
 const selected=[reference(D,E),reference(A,C),reference(A,B)];
 const catalogue=candidates([first,second]);
 const publicItems=resolveSelection(selected,catalogue);
 assert.deepEqual(publicItems.map(x=>x.name),["Bag","Rice"]);
 assert.equal(publicItems[0].price,120);
 assert.ok(!JSON.stringify(publicItems).includes("PRIVATE"));
 assert.ok(!JSON.stringify(publicItems).includes("SECRET"));
 const adminItems=resolveSelection(selected,catalogue,true);
 assert.deepEqual(adminItems.map(x=>x.available),[true,false,true]);
 // Vendor changes are reflected without rewriting stored carousel refs.
 second.products[0].price=150;
 assert.equal(resolveSelection(selected,candidates([first,second]))[0].price,150);
});
test("frontend slideshow rejects invalid entries, formats price and wraps navigation",()=>{
 const slide=publicProduct(vendor(),product());
 const valid=Carousel.normalizeSlides([slide,slide,{...slide,productId:C,image:"javascript:alert(1)"},{...slide,productId:D,price:-1}]);
 assert.equal(valid.length,1);
 assert.equal(Carousel.productHref(slide),"/product.html?shopId="+A+"&productId="+B);
 assert.equal(Carousel.priceLabel({...slide,customPriceEnabled:true}),"From GH₵40.00");
 assert.equal(Carousel.nextIndex(0,-1,3),2);assert.equal(Carousel.nextIndex(2,1,3),0);assert.equal(Carousel.nextIndex(0,1,0),0);
 assert.equal(Carousel.INTERVAL,6000);
});
function carouselMock(items){
 class Elem{
  constructor(){this.children=[];this.events={};this.attrs={};this.hidden=false;this.textContent="";this.href="";this.src="";}
  addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
  emit(name,e={}){for(const fn of this.events[name]||[])fn({preventDefault(){},stopPropagation(){},...e});}
  setAttribute(name,value){this.attrs[name]=value;}
  replaceChildren(){this.children=[];}
  append(e){this.children.push(e);}
  contains(e){return Object.values(elems).includes(e);}
  replaceWith(replacement){elems.featuredImage=replacement;}
 }
 const ids=["featuredCarousel","featuredSlide","featuredName","featuredVendor","featuredPrice","featuredDescription","featuredImage","featuredDots","featuredPosition","featuredControls","featuredPrevious","featuredNext","featuredToggle","featuredStatus"];
 const elems=Object.fromEntries(ids.map(id=>[id,new Elem()]));
 elems.featuredCarousel.hidden=true;
 const doc=new Elem();doc.getElementById=id=>elems[id];doc.createElement=()=>new Elem();
 let seq=0,updates=0;
 const timers=new Map(),pictures=[];
 class Image extends Elem{
  constructor(){super();pictures.push(this);this.naturalWidth=0;}
  decode(){return Promise.resolve();}
  ready(){this.naturalWidth=120;this.onload?.();}
  fail(){this.onerror?.();}
 }
 const win={Image,fetch:async()=>({ok:true,json:async()=>({items})}),AbortSignal,matchMedia:()=>({matches:false,addEventListener(){}}),setTimeout:(fn,ms)=>{timers.set(++seq,{fn,ms});return seq;},clearTimeout:id=>timers.delete(id),MiezaSEO:{town:require("../../js/seo").town,refreshLinks:()=>updates++}};
 const advance=()=>{const item=[...timers].find(([,x])=>x.ms===Carousel.INTERVAL);if(item){timers.delete(item[0]);item[1].fn();}};
 const scheduled=()=>[...timers.values()].some(x=>x.ms===Carousel.INTERVAL);
 const settle=()=>new Promise(r=>setImmediate(r));
 Carousel.mount(doc,win);
 return {elems,pictures,timers,advance,scheduled,settle,get updates(){return updates;}};
}
const carouselItems=[
 publicProduct(vendor(),{...product(B,"Rice"),image:"https://media.miezadelivery.com/rice.jpg"}),
 publicProduct(vendor(),{...product(C,"Fufu"),image:"https://media.miezadelivery.com/fufu.jpg"}),
 publicProduct(vendor(),{...product(D,"Bag"),image:"https://media.miezadelivery.com/bag.jpg"})
];
test("mounted carousel waits for photos and keeps previous product through a slow transition",async()=>{
 const mock=carouselMock(carouselItems.slice(0,2));
 const {elems,pictures,advance,scheduled,settle}=mock;
 await settle();
 assert.equal(elems.featuredCarousel.hidden,true);
 assert.equal(pictures.length,1);
 pictures[0].ready();await settle();
 assert.equal(elems.featuredCarousel.hidden,false);assert.equal(elems.featuredName.textContent,"Rice");
 assert.equal(elems.featuredImage,pictures[0]);assert.equal(elems.featuredVendor.textContent,"Local shop · Obuasi");
 assert.equal(elems.featuredPosition.textContent,"1 / 2");
 assert.equal(elems.featuredDots.children.length,2);assert.ok(scheduled());
 assert.equal(pictures.length,2); // just the next photo is preloaded
 advance();await settle();assert.equal(elems.featuredName.textContent,"Rice");assert.equal(elems.featuredImage,pictures[0]);
 pictures[1].ready();await settle();assert.equal(elems.featuredName.textContent,"Fufu");assert.equal(elems.featuredImage,pictures[1]);assert.equal(elems.featuredPosition.textContent,"2 / 2");
 elems.featuredPrevious.emit("click");await settle();assert.equal(elems.featuredName.textContent,"Rice");assert.equal(scheduled(),false);
 assert.equal(elems.featuredToggle.textContent,"Play");elems.featuredToggle.emit("click");assert.ok(scheduled());
 elems.featuredCarousel.emit("pointerenter",{pointerType:"mouse"});assert.equal(scheduled(),false);elems.featuredCarousel.emit("pointerleave");assert.ok(scheduled());
 elems.featuredSlide.emit("touchstart",{touches:[{clientX:150,clientY:10}]});
 elems.featuredSlide.emit("touchend",{changedTouches:[{clientX:30,clientY:12}]});await settle();assert.equal(elems.featuredName.textContent,"Fufu");assert.equal(scheduled(),false);
 assert.equal(elems.featuredImage.alt,"Fufu");assert.equal(pictures.length,2);assert.ok(mock.updates>=4);
});
test("failed feature photos are skipped, and stale image requests cannot overwrite new navigation",async()=>{
 const mock=carouselMock(carouselItems);
 const {elems,pictures,settle}=mock;
 await settle();pictures[0].fail();await settle();
 assert.equal(elems.featuredCarousel.hidden,true);assert.equal(pictures.length,2);
 pictures[1].ready();await settle();assert.equal(elems.featuredName.textContent,"Fufu");
 elems.featuredNext.emit("click");await settle();
 assert.equal(elems.featuredName.textContent,"Fufu");
 elems.featuredPrevious.emit("click");await settle();
 pictures[2].ready();await settle();assert.equal(elems.featuredName.textContent,"Fufu");
 elems.featuredNext.emit("click");await settle();assert.equal(elems.featuredName.textContent,"Bag");
 assert.equal(elems.featuredImage,pictures[2]);
 const broken=carouselMock(carouselItems.slice(0,2));await broken.settle();
 broken.pictures[0].fail();await broken.settle();broken.pictures[1].fail();await broken.settle();
 assert.equal(broken.elems.featuredCarousel.hidden,true);
});
