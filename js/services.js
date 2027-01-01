(() => {
  const API = "https://mieza.onrender.com/api/services";
  const grid = document.getElementById("miezaServicesGrid");
  if (!grid) return;
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const makeWhatsApp = service => {
    const message = `Hello Mieza, I would like to enquire about this service:\nService: ${service.title}\nCategory: ${service.category}\nLocation: ${service.location || "Please advise"}\nPlease explain availability, the price and payment process.`;
    return `https://wa.me/233551836194?text=${encodeURIComponent(message)}`;
  };
  let active=false;
  async function load() {
    if(active)return;active=true;
    const controller=new AbortController();let slow,deadline;
    grid.innerHTML='<div class="mieza-services-empty" data-nosnippet><p role="status">Loading services…</p><a href="/catalog/">Browse the catalogue</a></div>';
    slow=setTimeout(()=>{const p=grid.querySelector('[role="status"]');if(p)p.textContent="Services are taking a little longer to load…";},10000);
    try {
      const request=(async()=>{
        const response=await fetch(API,{signal:controller.signal});
        if(!response.ok)throw Error("Services could not be loaded");
        const data=await response.json();
        if(!Array.isArray(data)||data.some(s=>!s||typeof s.title!=="string"))throw Error("Invalid services response");
        return data;
      })();
      const timeout=new Promise((_,reject)=>{deadline=setTimeout(()=>{controller.abort();reject(Error("Services request timed out"));},75000);});
      const services=await Promise.race([request,timeout]);
      if (!services.length) {
        grid.innerHTML = '<div class="mieza-services-empty" data-nosnippet><h3>No services listed right now</h3><p>Contact Mieza for help finding the service you need.</p><a href="https://wa.me/233551836194" target="_blank" rel="noopener">Ask Mieza on WhatsApp</a></div>';
        return;
      }
      grid.innerHTML = services.map(service => `
        <article class="mieza-service-card">
          ${service.image ? `<img src="${escapeHtml(service.image)}" alt="${escapeHtml(service.title)}" loading="lazy">` : `<div class="mieza-service-placeholder" aria-hidden="true">✦</div>`}
          <div class="mieza-service-card-copy">
            <span class="mieza-service-category">${escapeHtml(service.category)}</span>
            <h3>${escapeHtml(service.title)}</h3>
            <p>${escapeHtml(service.description)}</p>
            <small>${escapeHtml(service.location || "Location confirmed by Mieza")}</small>
            <a href="${makeWhatsApp(service)}" target="_blank" rel="noopener">Enquire / Book this service</a>
          </div>
        </article>`).join("");
    } catch {
      controller.abort();
      grid.innerHTML = '<div class="mieza-services-empty" data-nosnippet><h3>Could not load the service listings</h3><p>Try again to reconnect, or browse the catalogue.</p><button type="button" class="marketplace-load-button" id="retryMiezaServices">Try again</button> <a href="/catalog/">Browse the catalogue</a></div>';
      grid.querySelector("#retryMiezaServices").addEventListener("click",load);
    } finally {active=false;clearTimeout(slow);clearTimeout(deadline);}
  }
  load();
})();
