/* Advisory only: use this vendor's loaded products, never modify inventory. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  if(root)root.MiezaListingQuality=api;
})(typeof window==="undefined"?null:window,function(){
  "use strict";
  const normalize=value=>String(value??"").normalize("NFKC").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu," ").trim();
  function assess(products,{name,description,editingId}={}){
    const key=normalize(name), detail=normalize(description);
    if(!key)return {duplicates:0,descriptionWeak:false,message:""};
    const duplicates=(Array.isArray(products)?products:[]).filter(p=>p&&
      (editingId==null||String(p._id)!==String(editingId))&&normalize(p.name)===key).length;
    // Common stock phrases convey availability, not product detail.
    const descriptionWeak=!detail||detail===key||/^(?:(?:available|currently available)(?: in stock)?|in stock|out of stock|available now|good quality|quality product)$/.test(detail);
    const notes=[];
    if(duplicates)notes.push(duplicates+" other "+(duplicates===1?"product uses":"products use")+" this name. If these are different items, add their actual size, colour, design, flavour or quantity to distinguish them.");
    if(descriptionWeak)notes.push("Add useful details about the item rather than only its availability.");
    return {duplicates,descriptionWeak,message:notes.join(" ")};
  }
  function show(node,products,fields){
    if(!node)return;
    const assessment=assess(products,fields);
    if(node.textContent!==assessment.message)node.textContent=assessment.message;
    node.hidden=!assessment.message;
    return assessment;
  }
  return {normalize,assess,show};
});
