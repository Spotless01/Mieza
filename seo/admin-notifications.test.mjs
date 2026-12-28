import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import NotificationUI from "../js/admin-notifications.js";
const keys=["order:"+"a".repeat(24),"shop:"+"b".repeat(24),"ride:"+"c".repeat(24),"order:"+"d".repeat(24)];
const node=()=>({textContent:"",scrollTop:0,children:[],replaceChildren(){this.children=[];this.textContent="";}});
function fixture({legacy=[],rows=keys.slice(0,3),db=new Set(),save,fetchUnread,confirmRead=()=>true,open}={}){
 const list=node(),count=node(),markAll=node(),status=node(),calls=[];
 let available=rows.slice(),closed=0;
 const ui=NotificationUI.create({
  list,count,markAll,status,fetchUnread:fetchUnread|| (async()=>available.filter(k=>!db.has(k))),
  saveRead:async ids=>{calls.push(ids.slice());if(save)return save(ids,db);for(const id of ids)db.add(id);return ids;},
  toRows:data=>data.map(id=>({id,html:id,open:()=>open?.(id)})),
  legacyHas:id=>legacy.includes(id),renderRow(parent,html,open,dismiss){parent.children.push({html,open,dismiss});},
  confirmRead,onClose:()=>closed++
 });
 return {ui,list,count,markAll,status,calls,db,add:k=>available.push(k),closed:()=>closed};
}
test("mark all shown persists the snapshot, keeps subsequently arriving alerts unread, and survives a new browser session",async()=>{
 const f=fixture({save:async(ids,db)=>{for(const id of ids)db.add(id);f.add(keys[3]);return ids;}});
 await f.ui.refresh();assert.equal(f.count.textContent,"3");
 await f.markAll.onclick();assert.deepEqual(f.calls,[keys.slice(0,3)]);assert.equal(f.count.textContent,"1");
 assert.equal(f.list.children[0].html,keys[3]);
 const fresh=fixture({rows:keys,db:f.db});await fresh.ui.refresh();assert.equal(fresh.count.textContent,"1");
});
test("opening and dismissing individual alerts saves individual receipts before removal; failed navigation does not acknowledge",async()=>{
 const f=fixture({open:id=>{if(id===keys[0])throw Error("Details unavailable");}});
 await f.ui.refresh();await f.list.children[0].open();assert.equal(f.db.size,0);assert.match(f.status.textContent,/Details unavailable/);
 await f.list.children[1].open();assert.equal(f.db.has(keys[1]),true);assert.equal(f.closed(),1);assert.equal(f.count.textContent,"2");
 await f.list.children[0].dismiss();assert.equal(f.db.has(keys[0]),true);assert.equal(f.count.textContent,"1");
});
test("failed saves do not hide unread notifications or report success",async()=>{
 const f=fixture({save:async()=>{throw Error("offline");}});
 await f.ui.refresh();await f.markAll.onclick();assert.equal(f.count.textContent,"3");assert.match(f.status.textContent,/could not be saved/);assert.equal(f.markAll.disabled,false);
});
test("legacy local dismissals migrate to server on the same browser origin, and failure never silently hides alerts",async()=>{
 const f=fixture({legacy:[keys[0],keys[2]]});await f.ui.refresh();
 assert.deepEqual(f.calls,[[keys[0],keys[2]]]);assert.equal(f.count.textContent,"1");
 const failed=fixture({legacy:[keys[0]],save:async()=>{throw Error("offline");}});await failed.ui.refresh();
 assert.equal(failed.count.textContent,"3");assert.match(failed.status.textContent,/could not be synced/);
});
test("an in-flight poll cannot resurrect a notification after it has been read",async()=>{
 let unblock;let first=true;
 const f=fixture({fetchUnread:async()=>{if(first){first=false;return keys.slice(0,3);}return new Promise(r=>{unblock=r;});}});
 await f.ui.refresh();
 const old=f.ui.refresh();
 await f.list.children[0].dismiss();
 assert.equal(f.count.textContent,"2");unblock(keys.slice(0,3));await old;
 assert.equal(f.count.textContent,"2");
});
test("bulk read uses at most 100 keys per request, cancel changes nothing, and both portal copies include the new controller",async()=>{
 const rows=Array.from({length:205},(_,i)=>"order:"+i.toString(16).padStart(24,"0"));
 const f=fixture({rows});await f.ui.refresh();await f.markAll.onclick();
 assert.deepEqual(f.calls.map(a=>a.length),[100,100,5]);assert.equal(f.count.textContent,"0");assert.equal(f.markAll.disabled,true);
 const cancelled=fixture({confirmRead:()=>false});await cancelled.ui.refresh();await cancelled.markAll.onclick();assert.equal(cancelled.calls.length,0);
 for(const prefix of ["","backend/admin-ui/"]){
  const html=fs.readFileSync(new URL("../"+prefix+"admin-dashboard.html",import.meta.url),"utf8");
  assert.match(html,/id="adminNoticeMarkAll"/);assert.match(html,/js\/admin-notifications\.js/);
 }
 const source=fs.readFileSync(new URL("../js/admin-notifications.js",import.meta.url),"utf8");
 assert.equal(source,fs.readFileSync(new URL("../backend/admin-ui/js/admin-notifications.js",import.meta.url),"utf8"));
});
