(function(root){
  "use strict";
  const KEY=/^(order|shop|rider|ride):[a-f0-9]{24}$/;
  const MAX_BATCH=100;
  function create({list,count,markAll,status,fetchUnread,saveRead,toRows,legacyHas=()=>false,renderRow,confirmRead,onClose}){
    let rows=[],loading=false,busy=false,revision=0,migrated=false;
    const message=text=>{status.textContent=text;};
    function updateButton(){markAll.disabled=busy||!rows.length;}
    function render(){
      const retained=list.scrollTop;
      list.replaceChildren();
      count.textContent=String(rows.length);
      for(const row of rows){
        renderRow(list,row.html,()=>open(row),()=>dismiss([row.id]));
      }
      if(!rows.length)list.textContent="No new notifications";
      list.scrollTop=retained;
      updateButton();
    }
    function remove(ids){
      const saved=new Set(ids);
      rows=rows.filter(r=>!saved.has(r.id));
      render();
    }
    async function persist(ids){
      for(let i=0;i<ids.length;i+=MAX_BATCH){
        const batch=ids.slice(i,i+MAX_BATCH);
        const result=await saveRead(batch);
        if(!Array.isArray(result)||result.some(k=>!batch.includes(k)))throw Error("Read status could not be confirmed.");
        remove(result);
      }
    }
    async function refresh(){
      if(loading||busy)return;
      loading=true;
      const epoch=++revision;
      try{
        const data=await fetchUnread();
        if(epoch!==revision||busy)return;
        const seen=new Set();
        rows=toRows(data).filter(r=>KEY.test(r.id)&&!seen.has(r.id)&&seen.add(r.id));
        // Previous same-origin dismissals are migrated once. The API is authoritative;
        // an old local value never hides an alert unless the server saves its receipt.
        if(!migrated){
          migrated=true;
          const legacy=rows.filter(r=>{try{return legacyHas(r.id);}catch{return false;}}).map(r=>r.id);
          if(legacy.length){
            busy=true;
            try{await persist(legacy);}
            catch{message("Some previously read notifications could not be synced. Use Mark all shown as read to retry.");}
            finally{busy=false;}
          }
        }
        render();
        if(!status.textContent.startsWith("Some previously read"))message("");
      }catch{
        message("Unable to refresh notifications. Please try again.");
      }finally{loading=false;updateButton();}
    }
    async function dismiss(ids){
      if(busy||!ids.length)return false;
      busy=true;revision++;updateButton();message("Saving read status…");
      let success=false;
      try{
        await persist(ids);
        success=true;
        message("");
      }catch{
        message("Read status could not be saved. Please retry.");
      }finally{busy=false;updateButton();}
      if(success)await refresh();
      return success;
    }
    async function open(row){
      if(busy)return;
      // Opening an alert does not resolve the underlying order or approval.
      try{
        await row.open();
        if(await dismiss([row.id]))onClose?.();
      }catch(e){
        message(e?.message||"Details unavailable. The notification has not been marked as read.");
      }
    }
    markAll.onclick=async()=>{
      if(busy||!rows.length)return;
      // Capture the IDs before the network operation so new alerts stay unread.
      const ids=rows.map(row=>row.id);
      if(confirmRead?.(ids.length)===false)return;
      await dismiss(ids);
    };
    updateButton();
    return {refresh,dismiss};
  }
  const api={create};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.MiezaAdminNotifications=api;
})(typeof window!=="undefined"?window:globalThis);
