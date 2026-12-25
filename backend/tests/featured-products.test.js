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
test("mounted carousel advances, pauses, supports manual controls and hides unavailable images",async()=>{
 class Elem{
  constructor(){this.children=[];this.events={};this.attrs={};this.hidden=false;this.textContent="";this.href="";this.src="";}
  addEventListener(name,fn){(this.events[name]??=[]).push(fn);}
  emit(name,e={}){for(const fn of this.events[name]||[])fn({preventDefault(){},stopPropagation(){},...e});}
  setAttribute(name,value){this.attrs[name]=value;}
  replaceChildren(){this.children=[];}
  append(e){this.children.push(e);}
  contains(e){return Object.values(elems).includes(e);}
 }
 const ids=["featuredCarousel","featuredSlide","featuredName","featuredVendor","featuredPrice","featuredDescription","featuredImage","featuredDots","featuredPosition","featuredControls","featuredPrevious","featuredNext","featuredToggle","featuredStatus"];
 const elems=Object.fromEntries(ids.map(id=>[id,new Elem()]));
 elems.featuredCarousel.hidden=true;
 const doc=new Elem();doc.getElementById=id=>elems[id];doc.createElement=()=>new Elem();
 let timer=null,updates=0;
 const items=[publicProduct(vendor(),product(B,"Rice")),publicProduct(vendor(),product(C,"Fufu"))];
 const win={fetch:async()=>({ok:true,json:async()=>({items})}),AbortSignal,matchMedia:()=>({matches:false,addEventListener(){}}),setTimeout:fn=>{timer=fn;return 1;},clearTimeout:()=>timer=null,MiezaSEO:{town:require("../../js/seo").town,refreshLinks:()=>updates++}};
 Carousel.mount(doc,win);await new Promise(r=>setImmediate(r));
 assert.equal(elems.featuredCarousel.hidden,false);assert.equal(elems.featuredName.textContent,"Rice");
 assert.equal(elems.featuredVendor.textContent,"Local shop · Obuasi");
 assert.equal(elems.featuredPosition.textContent,"1 / 2");
 assert.equal(elems.featuredDots.children.length,2);assert.ok(timer);
 timer();assert.equal(elems.featuredName.textContent,"Fufu");assert.equal(elems.featuredPosition.textContent,"2 / 2");
 elems.featuredPrevious.emit("click");assert.equal(elems.featuredName.textContent,"Rice");assert.equal(timer,null);
 assert.equal(elems.featuredToggle.textContent,"Play");elems.featuredToggle.emit("click");assert.ok(timer);
 elems.featuredCarousel.emit("pointerenter",{pointerType:"mouse"});assert.equal(timer,null);elems.featuredCarousel.emit("pointerleave");assert.ok(timer);
 elems.featuredSlide.emit("touchstart",{touches:[{clientX:150,clientY:10}]});
 elems.featuredSlide.emit("touchend",{changedTouches:[{clientX:30,clientY:12}]});assert.equal(elems.featuredName.textContent,"Fufu");assert.equal(timer,null);
 elems.featuredImage.emit("error");assert.equal(elems.featuredName.textContent,"Rice");assert.equal(elems.featuredControls.hidden,true);
 elems.featuredImage.emit("error");assert.equal(elems.featuredCarousel.hidden,true);assert.ok(updates>=4);
});
