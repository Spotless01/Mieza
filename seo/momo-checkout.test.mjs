import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {webcrypto} from "node:crypto";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");
const source=read("js/checkout.js");
const momo="a".repeat(24),bank="b".repeat(24);
const productId="c".repeat(24);
function fixture(shopIds=[momo]){
 const nodes=new Map(),calls=[],alerts=[],storage=new Map(),paymentCards=[],transactionInputs=[];
 const cart=shopIds.map(shopId=>({shopId,id:productId,name:"Fixture item",price:25,qty:1}));
 storage.set("miezaCart",JSON.stringify(cart));
 const makeNode=()=>({value:"",textContent:"",checked:false,hidden:false,disabled:false,required:false,children:[],style:{},classList:{add(){},remove(){}},addEventListener(type,fn){this[type]=fn;},focus(){},scrollIntoView(){},appendChild(n){this.children.push(n);},append(n){this.children.push(n);},replaceChildren(){this.children=[];}});
 const byId=id=>{if(!nodes.has(id)){if(id.startsWith("transaction-"))return null;nodes.set(id,makeNode());}return nodes.get(id);};
 const bySelector=selector=>byId("selector:"+selector);
 const form=byId("checkout-form");form.querySelector=bySelector;form.querySelectorAll=selector=>selector===".vendor-transaction-input"?transactionInputs:selector===".vendor-payment-amount"?paymentCards.map(c=>c.amount):[];form.reset=()=>{};
 const success=byId("order-success");success.querySelector=selector=>byId("success:"+selector);
 const timing=byId("paymentTiming");timing.options=[{},{}];timing.value="now";
 const container=byId("vendorPaymentDetails");
 Object.defineProperty(container,"innerHTML",{set(value){this.html=value;paymentCards.length=0;transactionInputs.length=0;for(const id of [...nodes.keys()])if(id.startsWith("transaction-"))nodes.delete(id);}});
 container.appendChild=block=>paymentCards.push(block);
 byId("checkoutPhone").value="0241234567";byId("checkoutCode").value="123456";
 byId("latitude").value="6.21";byId("longitude").value="-1.66";byId("location").value="Fixture location";
 const window={crypto:webcrypto,MiezaLocation:{mount(config){window.locationConfig=config;return {ready:()=>true};}},MiezaOrderAccess:{remember(){}}};
 const fetch=async(url,options={})=>{
  const u=new URL(url),path=u.pathname;
  const body=options.body?JSON.parse(options.body):{};
  if(path.endsWith("/config/payment-options"))return reply({payOnDelivery:true});
  if(path.endsWith("/verify-code"))return reply({token:"a".repeat(64),restricted:false,expiresIn:1800});
  if(path.endsWith("/delivery/calculate"))return reply({deliveryFee:10,quoteToken:"fixture-quote-token-1234567890",quoteExpiresAt:Date.now()+120000});
  if(path.endsWith("/payment-details")){const isBank=path.includes(bank);return reply({shopName:isBank?"Fixture Bank":"Fixture MoMo",payoutMethod:isBank?"bank":"momo",bankName:"Demo",accountName:"Sample",accountNumber:"Demo",momoNetwork:"Demo",momoName:"Sample",momoNumber:"Demo"});}
  if(path.includes("/marketplace/products/"))return reply({product:{price:25,payOnDeliveryEnabled:true,nonReturnable:false,category:"Electronics",inStock:true},shop:{openingHours:{days:[0,1,2,3,4,5,6]}}});
  if(path.endsWith("/orders")){calls.push(body);return reply({_id:String(calls.length).padStart(24,"0"),accessToken:"test-only"});}
  throw Error("Unexpected request in test");
 };
 function reply(data){return {ok:true,json:async()=>data};}
 const document={getElementById:byId,querySelector:bySelector,addEventListener(n,fn){if(n==="DOMContentLoaded")this.init=fn;},createElement(tag){
  const n=makeNode();n.amount={firstChild:{textContent:""}};
  if(tag==="div")Object.defineProperty(n,"innerHTML",{set(value){this.html=value;const match=value.match(/id="(transaction-[a-f0-9]+)"/);if(match){const field=makeNode();nodes.set(match[1],field);transactionInputs.push(field);}}});
  return n;
 }};
 const ctx={window,document,fetch,AbortController,AbortSignal,URL,Uint8Array,setTimeout,clearTimeout,console,alert:m=>alerts.push(m),localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},FormData:class{get(k){return({name:"Fixture customer",phone:"0241234567",email:"fixture@example.test",location:"Fixture location"})[k]||"";}},updateSummary(){},renderCartItems(){},updateAllCartCounts(){}};
 vm.runInNewContext(source,ctx);document.init();
 async function setup(){
  await byId("verifyCheckoutCode").onclick();
  await window.locationConfig.onCommit(6.21,-1.66);
  await new Promise(resolve=>setImmediate(resolve));
  byId("customerTerms").checked=true;byId("confirmOrder").checked=true;
 }
 const submit=()=>form.submit({preventDefault(){}});
 return {setup,submit,byId,window,alerts,calls,cart,paymentCards,transactionInputs,storage};
}
test("real checkout renders no MoMo transaction ID and submits only after customer declaration",async()=>{
 const f=fixture();await f.setup();
 assert.equal(f.transactionInputs.length,0);assert.equal(f.byId("transaction-"+momo),null);
 assert.match(f.paymentCards[0].html,/Keep your MoMo receipt/);assert.doesNotMatch(f.paymentCards[0].html,/transaction ID|vendor-transaction-input/);
 await f.submit();assert.equal(f.calls.length,0);assert.match(f.alerts.at(-1),/confirm that you have paid/);
 f.byId("confirmVendorPayment").checked=true;
 await f.submit();assert.equal(f.calls.length,1);
 const body=f.calls[0];assert.equal(body.paymentReference,"");assert.equal(body.vendorPaymentDeclared,true);assert.equal(body.paymentMethod,"vendor_direct_momo");assert.equal(body.paymentStatus,undefined);assert.equal(body.status,undefined);
 assert.match(body.paymentInstructionReference,/^MZ-AAAA-[A-F0-9]{8}$/);
 assert.equal(f.storage.has("miezaCart"),false);
});
test("mixed-vendor checkout requests only the bank reference and submits both payments correctly",async()=>{
 const f=fixture([momo,bank]);await f.setup();
 assert.equal(f.transactionInputs.length,1);
 assert.match(f.paymentCards[1].html,/Bank transaction ID/);
 f.byId("confirmVendorPayment").checked=true;
 await f.submit();assert.equal(f.calls.length,0);assert.match(f.alerts.at(-1),/bank transaction ID/);
 f.byId("transaction-"+bank).value="   BANK-123   ";
 await f.submit();assert.equal(f.calls.length,2);
 assert.equal(f.calls.find(x=>x.shopId===momo).paymentReference,"");
 assert.equal(f.calls.find(x=>x.shopId===bank).paymentReference,"BANK-123");
});
test("quote refresh preserves instruction reference but requires fresh payment acknowledgement",async()=>{
 const f=fixture();await f.setup();
 const original=f.window.shopPaymentDetails[momo].paymentReference;
 f.byId("confirmVendorPayment").checked=true;
 await f.window.locationConfig.onCommit(6.21,-1.66);
 assert.equal(f.window.shopPaymentDetails[momo].paymentReference,original);
 assert.equal(f.byId("confirmVendorPayment").checked,false);
});
test("pay on delivery disables payment acknowledgement and submits no reference or declaration",async()=>{
 const f=fixture();await f.setup();
 f.byId("confirmVendorPayment").checked=true;f.byId("paymentTiming").value="delivery";f.byId("paymentTiming").change();
 assert.equal(f.byId("paymentTiming").value,"delivery");assert.equal(f.byId("confirmVendorPayment").disabled,true);assert.equal(f.byId("confirmVendorPayment").required,false);assert.equal(f.byId("confirmVendorPayment").checked,false);
 f.byId("podConsent").checked=true;await f.submit();assert.equal(f.calls.length,1);assert.equal(f.calls[0].payOnDelivery,true);assert.equal(f.calls[0].vendorPaymentDeclared,false);assert.equal(f.calls[0].paymentReference,"");
});
test("both pages load current versions; vendor checks actual receipt not submitted ID",()=>{
 assert.match(read("cart.html"),/checkout\.js\?v=20270101-momo-no-id/);
 assert.match(read("shop-dashboard.html"),/dashboard\.js\?v=20270101-momo-no-id/);
 assert.match(read("js/dashboard.js"),/receipt belongs to this order/);
 assert.match(read("js/dashboard.js"),/MoMo checkout does not require a transaction ID/);
});
