const test=require("node:test");
const assert=require("node:assert/strict");
const express=require("express");
const Shop=require("../models/Shop");
const {publicProduct,publicShop,validGtin,identifiers}=require("../utils/publicProduct");
const A="aaaaaaaaaaaaaaaaaaaaaaaa", B="bbbbbbbbbbbbbbbbbbbbbbbb", C="cccccccccccccccccccccccc";
test("legacy stock default, explicit stock and payment fields; never publish additional private document fields",()=>{
 const old={_id:B,name:"Soap",price:15,description:"100 g",secret:"PRIVATE",brand:"Example",gtin:"4006381333931"};
 const p=publicProduct(old);
 assert.equal(p.inStock,true);assert.equal(p.customPriceEnabled,false);assert.equal(p.nonReturnable,true);
 assert.equal(p.gtin,"4006381333931"); assert.equal(p.brand,"Example"); assert.equal(p.secret,undefined);
 assert.equal(publicProduct({...old,inStock:false}).inStock,false);
 assert.equal(publicProduct({...old,inStock:"false"}).inStock,false);
 assert.equal(publicProduct({...old,gtin:"4006381333932"}).gtin,undefined);
 assert.equal(publicShop({_id:A,shopName:"Vendor",email:"PRIVATE",products:[old]}).email,undefined);
 assert.equal(publicShop({_id:A,products:[old]}).products[0].secret,undefined);
});
test("optional identifiers preserve leading zeroes, enforce check digit, reject injection, coercion and oversized data",()=>{
 assert.deepEqual(identifiers({brand:"  Example  ",gtin:"036000291452",private:"ignore"}),{brand:"Example",gtin:"036000291452"});
 assert.deepEqual(identifiers({}),{});assert.deepEqual(identifiers({brand:"",gtin:""}),{brand:"",gtin:""});
 for(const value of [123,[],{},null,"0".repeat(12),"036000291453","012345678901234","0123 4567","1234","1234567x"])assert.throws(()=>identifiers({gtin:value}));
 for(const value of [123,{},[],null,"<script>","x".repeat(101),"abc\nxyz"])assert.throws(()=>identifiers({brand:value}));
 assert.equal(validGtin("96385074"),true);
 const shop=new Shop({shopName:"Example",ownerName:"Owner",email:"x@example.invalid",phone:"123",password:"not-real",products:[{name:"Soap",price:15,brand:"Brand",gtin:"036000291452"}]});
 assert.equal(shop.products[0].validateSync(),undefined);
 shop.products[0].gtin="036000291453";assert.ok(shop.products[0].validateSync());
});
test("HTTP marketplace returns accurate legacy stock, exact vendor ownership and no leaked product fields",async()=>{
 const old=Shop.find;
 const fixture=[{_id:A,shopName:"Shop",isApproved:true,isActive:true,products:[{_id:B,name:"Soap",price:12,private:"SECRET"}]},
  {_id:C,shopName:"Other",isApproved:true,isActive:true,products:[{_id:B,name:"Other Soap",price:15,inStock:false}]}];
 let lastFilter;
 Shop.find=filter=>{lastFilter=filter;let rows=fixture.filter(s=>(!filter._id||filter._id===s._id)&&(!filter["products._id"]||s.products.some(p=>p._id===filter["products._id"]))&&s.isApproved&&s.isActive);
  return {select(){return this},limit(n){rows=rows.slice(0,n);return this},lean:async()=>rows};};
 const app=express();app.use("/api/marketplace",require("../routes/marketplace"));const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
 const url="http://127.0.0.1:"+server.address().port+"/api/marketplace/products";
 try {
  const list=await (await fetch(url)).json();assert.equal(list.length,2);assert.ok(list.every(p=>!p.private));assert.equal(list.find(p=>p.shopId===A).inStock,true);
  assert.equal((await fetch(url+"/"+B)).status,409);
  let res=await fetch(url+"/"+B+"?shopId="+A);assert.equal(res.status,200);assert.equal(res.headers.get("cache-control"),"no-store");
  const data=await res.json();assert.equal(data.product.inStock,true);assert.equal(data.product.private,undefined);assert.equal(data.shop._id,A);assert.equal(lastFilter.isApproved,true);
  res=await fetch(url+"/"+B+"?shopId="+C);assert.equal((await res.json()).product.inStock,false);
  assert.equal((await fetch(url+"/"+B+"?shopId="+A+"&shopId="+C)).status,400);
  assert.equal((await fetch(url+"/"+B+"?shopId="+B)).status,404);
  assert.equal((await fetch(url+"/invalid")).status,400);
 }finally{Shop.find=old;await new Promise(r=>server.close(r));}
});
