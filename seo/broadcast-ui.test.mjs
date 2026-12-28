import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const read=f=>fs.readFileSync(new URL("../"+f,import.meta.url),"utf8");
test("one controller owns the Broadcast Centre; switching tabs and closing restore workspace without hiding drafts",async()=>{
 const nodes=new Map(),requests=[],frames=new Map(),scrolls=[];
 let raf=0,restored=null;
 function node(id){
   if(nodes.has(id))return nodes.get(id);
   const attrs={},classes=new Set(),events={};
   const n={id,hidden:false,disabled:false,textContent:"",style:{},children:[],dataset:{},
     classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},
     setAttribute:(k,v)=>attrs[k]=v,getAttribute:k=>attrs[k],
     focus:o=>{n.focused=o;},scrollIntoView:o=>scrolls.push({id,o}),
     append(...items){n.children.push(...items);for(const i of items)if(typeof i==="object")i.parentElement=n;},
     replaceChildren(...items){n.children=[];n.append(...items);},
     addEventListener:(name,fn)=>{(events[name]??=[]).push(fn);},
     fire(name,event){for(const f of events[name]||[])f(event);},
     querySelector:s=>s==="form"?node("form"):null,
     querySelectorAll:()=>tabs,closest:s=>s===".admin-main"?main:null
   };
   nodes.set(id,n);return n;
 }
 const main=node("main"),hub=node("broadcastHub"),open=node("broadcastHubToggle"),sms=node("customerSmsPanel"),push=node("adminPushSection"),vendor=node("vendorBroadcastSection"),nav=node("nav");
 const tabs=["sms","push","vendor"].map(name=>{const x=node("tab-"+name);x.dataset.broadcastTab=name;return x;});
 hub.hidden=true;push.hidden=true;vendor.hidden=true;hub.append(push,vendor);
 node("smsPreferencesLink").href="https://miezadelivery.com/sms-preferences.html";
 const ctx={document:{readyState:"complete",getElementById:node,querySelector:s=>s===".admin-workspace-nav"?nav:null,createElement:s=>node(s+Math.random()),createTextNode:s=>s},
  location:{hostname:"localhost"},sessionStorage:{getItem:()=>"fake"},localStorage:{getItem:()=>"fake"},navigator:{clipboard:{writeText:async()=>{}}},
  requestAnimationFrame:fn=>{frames.set(++raf,fn);return raf;},cancelAnimationFrame:id=>frames.delete(id),
  setInterval:()=>0,window:{showAdminSectionFor:el=>{restored=el;}},console,
  fetch:async(url)=>{requests.push(url);return {ok:true,json:async()=>url.endsWith("/audience")?{total:3,subscribed:1,notSubscribed:1,optedOut:1,eligible:1,recentlyContacted:0}:{enabled:false,campaigns:[]}};}
 };
 vm.runInNewContext(read("js/customer-sms-broadcast.js"),ctx);
 const flush=()=>{const q=[...frames.values()];frames.clear();q.forEach(fn=>fn());};
 open.onclick();flush();
 assert.equal(hub.hidden,false);assert.equal(main.classList.contains("broadcast-open"),true);
 assert.equal(sms.hidden,false);assert.equal(push.hidden,true);assert.equal(vendor.hidden,true);
 assert.equal(scrolls.at(-1).id,"broadcastHub");assert.equal(scrolls.at(-1).o.behavior,"instant");
 await new Promise(r=>setImmediate(r));assert.ok(requests.some(u=>u.endsWith("/audience")));assert.equal(node("smsAudienceMetrics").children.length,6);
 tabs[1].fire("click");flush();assert.equal(push.hidden,false);assert.equal(sms.hidden,true);assert.equal(vendor.hidden,true);
 tabs[2].fire("click");tabs[1].fire("click");flush();assert.equal(push.hidden,false);assert.equal(vendor.hidden,true);
 assert.equal(tabs[1].getAttribute("aria-pressed"),"true");assert.equal(scrolls.at(-1).id,"broadcastHub");
 node("broadcastClose").onclick();assert.equal(hub.hidden,true);assert.equal(main.classList.contains("broadcast-open"),false);assert.ok(open.focused.preventScroll);
 open.onclick();flush();assert.equal(push.hidden,false);
 nav.fire("click",{target:{closest:()=>({})}});flush();assert.equal(hub.hidden,true);assert.equal(main.classList.contains("broadcast-open"),false);
 open.onclick();ctx.window.showAdminSectionFor("order");flush();assert.equal(hub.hidden,true);assert.equal(restored,"order");
 for(const script of ["js/admin-push.js","js/vendor-broadcast.js"]){
   const src=read(script);assert.doesNotMatch(src,/toggle\??\.addEventListener|scrollIntoView/);
 }
 assert.match(read("css/customer-sms.css"),/\.admin-main\.broadcast-open > :not\(#broadcastHub\)\{display:none!important\}/);
});
test("existing customers can open SMS preferences without another purchase",()=>{
 for(const file of ["index.html","track-order.html","sms-preferences.html"])assert.match(read(file),/sms-preferences|No new order needed|do not need to place another order/);
 assert.match(read("sms-preferences.html"),/<input id="smsAgree" type="checkbox">/);
 assert.doesNotMatch(read("sms-preferences.html"),/id="smsAgree"[^>]*checked/);
 assert.match(read("admin-dashboard.html"),/id="smsCopyPreferences"/);
 assert.match(read("admin-dashboard.html"),/id="smsAudienceMetrics"/);
});
