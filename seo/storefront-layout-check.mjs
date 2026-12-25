// Real-browser geometry check, using the actual homepage header and loaded CSS.
// No dependency installation, live API calls, or personal browser profile needed.
// Run from the repository root: node seo/storefront-layout-check.mjs
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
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
for(const candidate of browserPaths){
  try{await fs.access(candidate);browser=candidate;break;}catch{}
}
if(!browser)throw Error("No Chrome/Edge executable found. Set MIEZA_BROWSER to its full path.");
const html=await fs.readFile(path.join(ROOT,"index.html"),"utf8");
const styles=await Promise.all([...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"?]+)[^"]*"/g)].map(([,file])=>fs.readFile(path.join(ROOT,file),"utf8")));
const logo=(await fs.readFile(path.join(ROOT,"icons/mieza-logo.png"))).toString("base64");
const header=html.match(/<header[^>]*id="storefrontHeader"[\s\S]*?<\/header>/)?.[0];
if(!header)throw Error("Homepage header not found.");
// Replicate the notification control's existing runtime wrapper without requesting
// notification permission or fetching any accounts/data. Include the actual logo.
const fixture='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><style>'+styles.join("\n")+'</style><body class="mieza-homepage mieza-storefront">'+header
  .replace(/src="\/icons\/mieza-logo\.png[^"]*"/,'src="data:image/png;base64,'+logo+'"')
  .replace(/(<a href="cart\.html" class="cart-btn">[\s\S]*?<\/a>)/,'<div class="mieza-header-actions"><button type="button" class="mieza-notification-toggle" aria-label="Notifications">🔕</button>$1</div>')
  +'<main style="height:2400px">Storefront layout fixture</main></body>';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"mieza-layout-"));
try{
 const file=path.join(temp,"layout.html");
 const payload=JSON.stringify(fixture).replace(/</g,"\\u003c");
 const testPage='<!doctype html><meta charset="utf-8"><title>Mieza layout regression</title><pre id="result">PENDING</pre><script>const fixture='+payload+';'+String.raw`
 const result=document.getElementById("result");
 const check=(condition,message)=>{if(!condition)throw new Error(message);};
 async function testWidth(width){
   const frame=document.createElement("iframe");
   frame.style.cssText="display:block;border:0;width:"+width+"px;height:700px";
   const loaded=new Promise(resolve=>frame.onload=resolve);
   frame.srcdoc=fixture;document.body.append(frame);await loaded;
   const win=frame.contentWindow,doc=frame.contentDocument;
   const input=doc.getElementById("shopSearchInput"),form=doc.getElementById("marketplaceSearchForm");
   const button=form.querySelector("button[type=submit]"),head=doc.getElementById("storefrontHeader");
   const row=form.querySelector(".marketplace-search-wrap");
   const rect=()=>[input,button,row].map(e=>e.getBoundingClientRect());
   const [i,b,r]=rect();
   check(i.width>=r.width*.65,"Input is too narrow at "+width+": "+i.width);
   check(b.width>=40&&b.width<=48,"Submit button width at "+width+": "+b.width);
   check(i.right<=b.left&&b.right<=r.right+1&&i.left>=r.left,"Search controls overlap or overflow at "+width);
   check(r.right<=doc.documentElement.clientWidth+1,"Search row exceeds viewport at "+width);
   const hit=doc.elementFromPoint(i.left+i.width/2,i.top+i.height/2);
   check(hit===input,"Search field cannot receive a tap at "+width);
   win.scrollTo({top:600,behavior:"instant"});
   check(win.scrollY>=500&&head.getBoundingClientRect().top<2,"Search is not sticky at "+width);
   const before=win.scrollY;
   input.focus({preventScroll:true});input.value="rice";
   check(doc.activeElement===input&&input.value==="rice"&&win.scrollY===before,"Focus or text moved the page at "+width);
   const [scrolled]=rect();
   check(scrolled.top>=0&&scrolled.bottom<=win.innerHeight,"Search field leaves viewport at "+width);
   if(width<1199){
     const menu=doc.getElementById("navLinks");
     menu.classList.add("active");
     const mr=menu.getBoundingClientRect();
     check(win.getComputedStyle(menu).overflowY==="auto"&&mr.height<=401&&mr.bottom<=win.innerHeight+1,"Menu is not height-limited at "+width);
     check(menu.scrollHeight>menu.clientHeight,"Menu has no scrollable content at "+width);
   }
   frame.remove();
   return width+"px: input "+Math.round(i.width)+"px, search button "+Math.round(b.width)+"px, sticky & focus OK";
 }
 (async()=>{
   try{
     const lines=[];
     for(const width of [320,390,768,1280])lines.push(await testWidth(width));
     result.textContent="MIEZA_LAYOUT_PASS\n"+lines.join("\n");
   }catch(err){result.textContent="MIEZA_LAYOUT_FAIL\n"+err.message;}
 })();
 `+'</script>';
 // The parent file is local, the frames contain only the static test fixture.
 await fs.writeFile(file,testPage);
 let stdout;
 try{
  ({stdout}=await run(browser,["--headless=new","--disable-gpu","--disable-background-networking","--disable-component-update","--no-first-run","--no-default-browser-check", "--user-data-dir="+path.join(temp,"profile"),"--window-size=1440,900","--virtual-time-budget=10000","--dump-dom",pathToFileURL(file).href],{timeout:45000,maxBuffer:8*1024*1024}));
 }catch(err){throw Error("Could not start the browser layout check: "+err.message.split("\n")[0]);}
 const result=stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"No browser result";
 console.log(result);
 if(!result.startsWith("MIEZA_LAYOUT_PASS"))process.exitCode=1;
}finally{
 await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
