// Loopback-only preview of the real checkout. No production API, database,
// payment provider, SMS or push calls. Sample payment details are non-payable.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const momo="a".repeat(24),bank="b".repeat(24),productId="c".repeat(24);
const assets=new Map([
 ...["style.css","mieza-unified-theme.css","storefront-refresh.css","customer-support.css","location-picker.css"].map(n=>["/css/"+n,"text/css; charset=utf-8"]),
 ...["cart.js","checkout.js","location-picker.js"].map(n=>["/js/"+n,"application/javascript; charset=utf-8"])
]);
const banner=`<div style="background:#fff7df;color:#583a06;border:1px solid #d6a23d;border-radius:10px;padding:14px;max-width:960px;margin:14px auto;line-height:1.5"><strong>Local checkout test — do not send money</strong><p style="margin:6px 0">Sample products and payment details only. Use the demo SMS code <strong>123456</strong>, capture the sample location, then confirm payment and submit. No real order is placed.</p><nav><a href="/?kind=momo">MoMo checkout</a> · <a href="/?kind=mixed">MoMo + bank</a> · <a href="/?kind=bank">Bank checkout</a></nav></div>`;
const template=await fs.readFile(path.join(root,"cart.html"),"utf8");
function page(kind){
 const ids=kind==="mixed"?[momo,bank]:kind==="bank"?[bank]:[momo];
 const sample=ids.map(shopId=>({shopId,id:productId,name:shopId===bank?"Sample bank-transfer item":"Sample MoMo item",shopName:shopId===bank?"Sample bank vendor":"Sample MoMo vendor",qty:1,price:25,category:"Electronics",image:"/sample.svg"}));
 const fixture=`<script>
const fixtureMomo=${JSON.stringify(momo)},fixtureBank=${JSON.stringify(bank)},fixtureCart=${JSON.stringify(sample)};
localStorage.setItem("miezaCart",JSON.stringify(fixtureCart));
window.previewOrderRequests=[];
Object.defineProperty(navigator,"geolocation",{configurable:true,value:{getCurrentPosition(ok){ok({coords:{latitude:6.21,longitude:-1.66,accuracy:12}});}}});
window.fetch=async(url,options={})=>{
 const pathname=new URL(url,location.href).pathname;
 const body=options.body?JSON.parse(options.body):{};
 const reply=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
 if(pathname.endsWith("/config/payment-options"))return reply({payOnDelivery:true});
 if(pathname.endsWith("/checkout-verification/send-code"))return reply({message:"Demo only: enter 123456. No SMS was sent."});
 if(pathname.endsWith("/checkout-verification/verify-code"))return body.code==="123456"?reply({token:"a".repeat(64),restricted:false,expiresIn:1800}):reply({message:"Enter demo code 123456."},400);
 if(pathname.endsWith("/config/location-label"))return reply({label:"Sample location, Obuasi (preview)"});
 if(pathname.endsWith("/delivery/calculate"))return reply({deliveryFee:10,quoteToken:"preview-signed-quote-not-valid-on-production",quoteExpiresAt:Date.now()+1200000});
 if(pathname.endsWith("/payment-details")){
  const isBank=pathname.includes(fixtureBank);
  return reply({shopName:isBank?"Sample Bank Vendor":"Sample MoMo Vendor",payoutMethod:isBank?"bank":"momo",bankName:"Demonstration bank",accountName:"Test vendor only",accountNumber:"DEMO — DO NOT PAY",momoNetwork:"Example network",momoName:"Test vendor only",momoNumber:"DEMO — DO NOT PAY"});
 }
 if(pathname.includes("/marketplace/products/"))return reply({product:{price:25,inStock:true,category:"Electronics",nonReturnable:false,payOnDeliveryEnabled:true},shop:{openingHours:{days:[0,1,2,3,4,5,6]}}});
 if(pathname.endsWith("/orders")){
  if(!body.payOnDelivery&&body.vendorPaymentDeclared!==true)return reply({message:"Confirm demo payment first."},400);
  if(body.paymentMethod==="vendor_direct_bank"&&!body.paymentReference?.trim())return reply({message:"Enter a demo bank transaction ID."},400);
  window.previewOrderRequests.push(body);
  return reply({_id:String(window.previewOrderRequests.length).padStart(24,"0"),status:body.payOnDelivery?"processing":"awaiting_vendor_confirmation",accessToken:"preview-only"},201);
 }
 if(pathname.endsWith("/sms-preferences/preference"))return reply({subscribed:true});
 throw Error("External request blocked in the local preview.");
};
document.addEventListener("DOMContentLoaded",()=>{
 document.querySelector('[name="name"]').value="Sample Customer";
 document.getElementById("checkoutPhone").value="0240000000";
 document.querySelector('[name="email"]').value="demo@example.test";
 document.getElementById("checkoutBtn").click();
});
</script><script src="/js/cart.js"></script><script src="/js/location-picker.js"></script><script src="/js/checkout.js"></script>`;
 return template.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"")
  .replace('<main class="checkout-container">',banner+'<main class="checkout-container">')
  .replace("</body>",fixture+"</body>");
}
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,"http://127.0.0.1");
  res.setHeader("Cache-Control","no-store");res.setHeader("X-Robots-Tag","noindex, nofollow");
  res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  if(req.method!=="GET"){res.writeHead(405).end();return;}
  if(assets.has(url.pathname)){res.setHeader("Content-Type",assets.get(url.pathname));res.end(await fs.readFile(path.join(root,url.pathname.slice(1))));return;}
  if(url.pathname==="/sample.svg"){res.setHeader("Content-Type","image/svg+xml");res.end('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" rx="12" fill="#e8f6ef"/><path d="M23 32h34l-4 30H27z M31 32v-5a9 9 0 0 1 18 0v5" fill="none" stroke="#086b4a" stroke-width="3" stroke-linejoin="round"/></svg>');return;}
  if(url.pathname==="/"||url.pathname==="/cart.html"){res.setHeader("Content-Type","text/html; charset=utf-8");res.end(page(url.searchParams.get("kind")));return;}
  res.writeHead(404).end("Local preview only. Return to / to start another test.");
 }catch{res.writeHead(500).end("Preview failed");}
});
server.listen(4181,"127.0.0.1",()=>console.log("MIEZA LOCAL CHECKOUT PREVIEW — no real payments, SMS or orders\nMoMo: http://127.0.0.1:4181/?kind=momo\nMixed: http://127.0.0.1:4181/?kind=mixed\nBank: http://127.0.0.1:4181/?kind=bank\nStop with Ctrl+C."));
