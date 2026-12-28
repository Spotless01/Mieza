(() => {
 const nav=document.querySelector('.admin-workspace-nav'); if(!nav)return;
 const main=document.querySelector('.admin-main');
 const groups={overview:['#adminBusinessStats','#operatingCountries'],orders:['#ordersTable'],reports:['#deliveryReportsSection'],vendors:['#shopsTable'],riders:['#ridersTable'],drivers:['#rideDriversTable'],rides:['#rideActivitySection'],services:['#serviceManagementSection']};
 const sections=new Map();
 for(const [key,selectors] of Object.entries(groups)) for(const selector of selectors){const el=document.querySelector(selector);const section=el?.closest('section');if(section)sections.set(section,key);}
 function show(key,scroll=true){for(const [section,name] of sections)section.classList.toggle('admin-section-inactive',name!==key);for(const b of nav.querySelectorAll('button')){const active=b.dataset.adminSection===key;b.setAttribute('aria-pressed',String(active));}if(scroll){if(key==='reports')document.getElementById('deliveryReportsSection')?.scrollIntoView({behavior:'instant',block:'start'});else nav.scrollIntoView({block:'start'});}}
 window.showAdminSectionFor=el=>{for(const [section,key] of sections)if(section.contains(el)){show(key,false);break;}};
 nav.addEventListener('click',e=>{const b=e.target.closest('[data-admin-section]');if(b)show(b.dataset.adminSection);});
 document.querySelector('a[href="#serviceManagementSection"]')?.addEventListener('click',e=>{e.preventDefault();show('services');});
 for(const table of main.querySelectorAll('table')){const labels=[...table.querySelectorAll('thead th')].map(x=>x.textContent.trim());if(!labels.length)continue;table.classList.add('admin-responsive-table');const label=()=>{for(const row of table.querySelectorAll('tbody tr'))[...row.cells].forEach((cell,i)=>{if(cell.colSpan===1)cell.dataset.label=labels[i]||'';});};label();const tbody=table.tBodies[0];if(tbody)new MutationObserver(label).observe(tbody,{childList:true,subtree:true});}
 show(location.hash==='#serviceManagementSection'?'services':getComputedStyle(document.getElementById('adminBusinessStats')).display==='none'?'orders':'overview',false);
})();
