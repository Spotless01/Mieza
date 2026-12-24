const test=require("node:test");
const assert=require("node:assert/strict");
const express=require("express");
const {createFeaturedRouter}=require("../routes/featuredProducts");
const A="aaaaaaaaaaaaaaaaaaaaaaaa",B="bbbbbbbbbbbbbbbbbbbbbbbb",C="cccccccccccccccccccccccc";
const ref=(productId)=>({shopId:A,productId});
test("featured API authorizes admins, publishes ordered live products, prevents conflicting writes and hides unavailable items",async()=>{
 let saved=null;
 const shops=[{_id:A,shopName:"Shop",isActive:true,isApproved:true,products:[
   {_id:B,name:"Rice",price:40,inStock:true,image:"https://media.miezadelivery.com/rice.jpg"},
   {_id:C,name:"Fufu",price:50,inStock:true,image:"https://media.miezadelivery.com/fufu.jpg"}]}];
 const query=result=>({select(){return this;},lean:async()=>result});
 const fakeShops={find(filter){return query(shops.filter(s=>s.isApproved&&s.isActive&&(!filter._id||filter._id.$in.includes(s._id))));}};
 const storage={
   findById(){return query(saved);},
   findOneAndUpdate(filter,update,options){
     if(saved&&saved.revision!==filter.revision&&options.upsert){
       const e=Error("duplicate");e.code=11000;return {lean:async()=>{throw e;}};
     }
     if((saved&&saved.revision!==filter.revision)||(!saved&&!options.upsert))return query(null);
     saved={revision:filter.revision+1,items:update.$set.items};
     return query(saved);
   }
 };
 const auth=(req,res,next)=>{if(!req.headers.authorization)return res.sendStatus(401);req.admin={role:req.headers.authorization};next();};
 const app=express();app.use(express.json());app.use("/api/featured-products",createFeaturedRouter({shops:fakeShops,storage,auth}));
 const server=app.listen(0,"127.0.0.1");await new Promise(r=>server.once("listening",r));
 const url="http://127.0.0.1:"+server.address().port+"/api/featured-products";
 const put=(body,auth="owner")=>fetch(url+"/admin",{method:"PUT",headers:{"Content-Type":"application/json",Authorization:auth},body:JSON.stringify(body)});
 try{
   assert.equal((await fetch(url+"/admin")).status,401);
   assert.equal((await put({revision:0,items:[ref(B)]},"vendor")).status,403);
   assert.deepEqual(await (await fetch(url)).json(),{items:[]});
   const initial=await (await fetch(url+"/admin",{headers:{Authorization:"staff"}})).json();assert.equal(initial.revision,0);assert.equal(initial.candidates.length,2);
   assert.equal((await put({revision:0,items:[ref(B),ref(B)]})).status,400);
   const published=await put({revision:0,items:[ref(C),ref(B)]},"cofounder");assert.equal(published.status,200);assert.equal((await published.json()).revision,1);
   let response=await fetch(url);assert.equal(response.headers.get("cache-control"),"no-store");assert.deepEqual((await response.json()).items.map(x=>x.name),["Fufu","Rice"]);
   assert.equal((await put({revision:0,items:[ref(B)]})).status,409);
   shops[0].products[1].inStock=false;shops[0].products[0].price=45;
   response=await fetch(url);const publicItems=(await response.json()).items;assert.deepEqual(publicItems.map(x=>[x.name,x.price]),[["Rice",45]]);
   const current=await (await fetch(url+"/admin",{headers:{Authorization:"owner"}})).json();assert.equal(current.items[0].available,false);
   assert.equal((await put({revision:1,items:[ref(C)]})).status,400);
   assert.equal((await put({revision:1,items:[]})).status,200);
   assert.deepEqual(await (await fetch(url)).json(),{items:[]});
 }finally{server.close();}
});
