(async()=>{
  const admin=await verifyAdminAccess(["owner"]);if(!admin)return;
  document.getElementById("seoAdminContent").hidden=false;
  const status=document.getElementById("seoStatus"), counts=document.getElementById("seoCounts"), last=document.getElementById("seoLastBuild"), button=document.getElementById("seoRefresh");
  async function refresh(){
    button.disabled=true;status.textContent="Checking the published catalogue…";counts.replaceChildren();last.textContent="";
    try{
      const res=await fetch("/catalog/status.json",{cache:"no-store",signal:AbortSignal.timeout(12000)});
      if(!res.ok)throw Error("Not published");
      const data=await res.json(), date=new Date(data.generatedAt);
      if(data.version!==1||!data.counts||!data.pages||!Number.isFinite(date.getTime()))throw Error("Invalid catalogue status");
      for(const [label,value] of Object.entries({"Products":data.counts.products,"Vendors":data.counts.vendors,"Services":data.counts.services,"Locations":data.counts.locations,"Categories":data.counts.categories,"Sitemap URLs":Object.keys(data.pages).length})){
        const card=document.createElement("div"),caption=document.createElement("span"),n=document.createElement("strong");
        caption.textContent=label;n.textContent=Number.isSafeInteger(value)?String(value):"—";card.append(caption,n);counts.append(card);
      }
      const old=Date.now()-date.getTime()>12*60*60*1000;
      status.textContent=old?"Catalogue published, but the last refresh is over 12 hours old. Check GitHub Actions.":"Catalogue published.";
      last.textContent="Last generated: "+new Intl.DateTimeFormat("en-GH",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Accra"}).format(date)+" GMT";
    }catch{status.textContent="Catalogue status is not available yet. Check that the SEO GitHub Pages workflow has deployed successfully.";}
    finally{button.disabled=false;}
  }
  button.addEventListener("click",refresh);await refresh();
})();
