// Real Chromium/Chrome/Edge regression check: uses the actual shop HTML, CSS,
// cart.js, SEO generator and shop-page.js, with entirely synthetic API responses.
// Run at repository root: node seo/shop-storefront-check.mjs
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { buildCatalogue } from "./build.mjs";
import SEO from "../js/seo.js";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const run=promisify(execFile);
const browserPaths=[
  process.env.MIEZA_BROWSER,
  ...[process.env["ProgramFiles(x86)"],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean)
    .flatMap(p=>[path.join(p,"Microsoft/Edge/Application/msedge.exe"),path.join(p,"Google/Chrome/Application/chrome.exe")]),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome","/usr/bin/chromium","/usr/bin/chromium-browser"
].filter(Boolean);
let browser;
for (const candidate of browserPaths) { try { await fs.access(candidate);browser=candidate;break; } catch {} }
if(!browser) throw Error("No Chrome/Edge executable found. Set MIEZA_BROWSER to its full path.");

const shopId="aaaaaaaaaaaaaaaaaaaaaaaa";
const products=Array.from({length:16},(_,i)=>({
  _id:(i+1).toString(16).padStart(24,"0"), name:i===0?"Rice & Chicken":i===1?"Custom meal":i===2?"Unavailable meal":i===3?"Extra long product name for mobile wrapping":`Test product ${i}`,
  price:40+i, category:"Food & Beverages",description:i===0?"Fresh chicken and rice":"",inStock:i!==2,customPriceEnabled:i===1
}));
const shop={_id:shopId,shopName:"Example Restaurant and Local Shop",shopLocation:"Obuasi, Ashanti Region, Ghana",openingHours:{days:[0,1,2,3,4,5,6],open:"08:00",close:"22:00"},products};
const templates={shop:await fs.readFile(path.join(root,"shop.html"),"utf8"),product:await fs.readFile(path.join(root,"product.html"),"utf8")};
const {pages}=buildCatalogue([shop],[],templates);
const generatedPath=SEO.shopPath(shopId);
const productPath=SEO.productPath(shopId,products[0]._id);
const publicationStatus={version:1,pages:Object.fromEntries([...pages.keys()].map(k=>[k,"hash"]))};
const scriptFixture=`<script>
  const NativeDate=Date;
  window.Date=class extends NativeDate { constructor(...args){super(...(args.length?args:["2026-12-25T12:00:00Z"]));} };
  window.fetch=async url=>{
    const key=String(url);
    if(key.endsWith("/shops")) return new Response(JSON.stringify(${JSON.stringify([shop])}));
    if(key.includes("shop-rating")) return new Response(JSON.stringify({average:4.5,total:2}));
    if(key.includes("/reviews/shop/")) return new Response(JSON.stringify([{shopRating:5,shopReview:"Good service",customerName:"Test customer"}]));
    if(key.includes("/catalog/status.json")) return new Response(JSON.stringify(${JSON.stringify(publicationStatus)}));
    throw Error("Unexpected external request: "+key);
  };
</script>`;
function fixture(html){
  return html.replace("</head>",scriptFixture+"</head>")
    .replace(/<script[^>]*src="js\/(app-update|analytics)\.js[^"]*"[^>]*><\/script>/g,"");
}

const parent='<!doctype html><meta charset="utf-8"><title>Shop regression check</title><pre id="result">PENDING</pre><script>const generated='+JSON.stringify(generatedPath)+';const legacy="/shop.html?id='+shopId+'";const canonicalProduct='+JSON.stringify(productPath)+';'+String.raw`
const result=document.getElementById("result");
const check=(condition,message)=>{if(!condition) throw Error(message);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function testWidth(width,route){
  localStorage.removeItem("miezaCart");
  const frame=document.createElement("iframe");
  frame.style.cssText="display:block;width:"+width+"px;height:760px;border:0";
  const loaded=new Promise(r=>frame.onload=r);
  frame.src=route;document.body.append(frame);await loaded;
  const doc=frame.contentDocument,win=frame.contentWindow;
  for(let t=0;t<40&&!doc.getElementById("shopProductGrid");t++) await sleep(20);
  const header=doc.getElementById("shopStorefrontHeader"),form=doc.getElementById("shopSearchForm"),input=doc.getElementById("shopProductSearch"),grid=doc.getElementById("shopProductGrid"),floating=doc.getElementById("floatingCart"),feedback=doc.getElementById("shopCartFeedback"),count=doc.getElementById("cartCount");
  check(grid,"Live shop never rendered at "+width);
  check(!doc.querySelector(".seo-snapshot"),"Snapshot stayed visible");
  check(grid.children.length===16,"Wrong product count");
  check(!doc.querySelector(".shop-review-panel").open,"Reviews should be collapsed initially");
  doc.querySelector(".shop-review-panel summary").click();
  check(doc.querySelector(".shop-review-panel").open,"Reviews could not open");
  doc.querySelector(".shop-review-panel summary").click();
  check(doc.querySelector(".shop-choose-amount")?.textContent==="Choose amount","Flexible prices have no amount link");
  check(doc.querySelector(".shop-add-button:disabled")?.textContent==="Out of stock","Availability not preserved");
  check(doc.documentElement.scrollWidth<=doc.documentElement.clientWidth+1,"Horizontal overflow");
  check(win.getComputedStyle(grid).gridTemplateColumns.split(" ").length===(width<650?2:width<1000?3:4),"Incorrect grid at "+width);
  const i=input.getBoundingClientRect(),b=form.querySelector("button").getBoundingClientRect();
  check(i.width>=doc.documentElement.clientWidth*.60&&b.width===44&&i.right<=b.left,"Search layout is too narrow or overlapping");
  check(doc.elementFromPoint(i.left+i.width/2,i.top+i.height/2)===input,"Search field not tappable");
  check(win.getComputedStyle(doc.querySelector(".shop-product-link")).textDecorationLine==="none","Legacy underline remains");
  check(win.getComputedStyle(doc.querySelector(".shop-profile h1")).color==="rgb(6, 78, 59)","Legacy heading colour remains");
  check(floating.classList.contains("hidden")&&count.textContent==="0","Empty cart should not show floating bar");
  const buttons=[...doc.querySelectorAll(".shop-add-button:not(:disabled)")];
  const button=buttons[5];
  button.scrollIntoView({block:"center",behavior:"instant"});
  const before=win.scrollY;
  check(before>100&&header.getBoundingClientRect().top<2,"Header is not sticky");
  button.click();
  check(win.scrollY===before,"Add to cart jumped the page");
  check(button.textContent==="✓ Added to cart","Missing button confirmation");
  check(feedback.textContent.includes("1 item in cart"),"Missing confirmation toast");
  check(count.textContent==="1"&&doc.getElementById("cartCountFloat").textContent==="1 item","Cart count not updated");
  check(floating.classList.contains("show")&&!floating.classList.contains("hidden"),"Floating cart didn't appear");
  button.click();
  check(count.textContent==="2"&&feedback.textContent.includes("2 items in cart"),"Repeated taps failed");
  await sleep(1900);
  check(button.textContent==="Add to Cart","Add button did not reset");
  const f=floating.getBoundingClientRect();
  check(f.bottom<=win.innerHeight+1&&f.top>0&&f.width<=doc.documentElement.clientWidth,"Floating cart overflow");
  check(floating.getAttribute("href")==="cart.html","Wrong cart destination");
  win.scrollTo({top:doc.documentElement.scrollHeight,behavior:"instant"});
  check(grid.lastElementChild.getBoundingClientRect().bottom<=floating.getBoundingClientRect().top+1,"Cart covers last product");
  const y=win.scrollY;
  input.focus({preventScroll:true});input.value="rice";
  check(doc.activeElement===input&&win.scrollY===y,"Search focus jumps");
  check(grid.children.length===16,"Typing unexpectedly rebuilt product grid");
  form.requestSubmit();
  check(grid.children.length===1&&grid.textContent.includes("Rice & Chicken"),"Search did not filter the shop");
  await sleep(30);
  check(grid.querySelector("a").getAttribute("href")===canonicalProduct,"Filtered product lost published SEO link");
  input.value="not found";form.requestSubmit();
  check(grid.textContent.includes("No matching products"),"Missing empty-search state");
  doc.getElementById("shopClearSearch").click();
  check(grid.children.length===16&&input.value==="","Clear search failed");
  // Quantity cap is enforced by the real cart helper; do not announce a success.
  const item=JSON.parse(localStorage.getItem("miezaCart"))[0];
  item.qty=100;localStorage.setItem("miezaCart",JSON.stringify([item]));
  const cappedButton=grid.querySelector('[data-product-id="'+item.id+'"]');
  cappedButton.click();
  check(feedback.textContent.includes("Could not add another item")&&!cappedButton.classList.contains("added"),"False success at quantity cap");
  win.dispatchEvent(new win.Event("pageshow"));
  check(count.textContent==="100","Returning to shop did not refresh the cart");
  localStorage.removeItem("miezaCart");
  win.dispatchEvent(new win.Event("pageshow"));
  check(count.textContent==="0"&&floating.classList.contains("hidden"),"Clearing cart left a stale floating bar");
  frame.remove();
  return width+"px ("+(route===generated?"generated SEO URL":"legacy URL")+"): grid, sticky search, reviews, cart feedback and persistence OK";
}
(async()=>{
 try {
  const lines=[];
  for(const width of [320,390,768,1280]) lines.push(await testWidth(width,width===390||width===1280?generated:legacy));
  result.textContent="MIEZA_SHOP_PASS\n"+lines.join("\n");
 }catch(err){result.textContent="MIEZA_SHOP_FAIL\n"+err.message;}
})();
`+'</script>';

const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".png":"image/png",".ico":"image/x-icon"};
const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,"http://localhost").pathname;
  try{
    if(pathname==="/test.html") { res.setHeader("Content-Type",mime[".html"]);res.end(parent);return; }
    if(pathname==="/shop.html"||pathname===generatedPath){
      res.setHeader("Content-Type",mime[".html"]);
      res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self';");
      res.end(fixture(pathname===generatedPath?pages.get(generatedPath):templates.shop));return;
    }
    if(!/^\/(css|js|icons)\/[a-zA-Z0-9._-]+$/.test(pathname)&&!/^\/favicon[\w.-]*$/.test(pathname)){res.writeHead(404).end();return;}
    const body=await fs.readFile(path.join(root,pathname.slice(1)));
    res.setHeader("Content-Type",mime[path.extname(pathname)]||"application/octet-stream");res.end(body);
  }catch{res.writeHead(404).end();}
});
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-shop-check-"));
try{
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  const url="http://127.0.0.1:"+server.address().port;
  const args=["--headless=new","--disable-gpu","--disable-background-networking","--disable-background-timer-throttling","--disable-component-update","--no-first-run","--no-default-browser-check","--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=16000","--dump-dom",url+"/test.html"];
  const {stdout}=await run(browser,args,{timeout:45000,maxBuffer:8*1024*1024});
  const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
  console.log(result);
  if(!result.startsWith("MIEZA_SHOP_PASS")) process.exitCode=1;
}finally{
  await new Promise(resolve=>server.close(resolve));
  await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
