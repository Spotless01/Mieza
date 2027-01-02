function formatAdminMoney(value) { return Number(value || 0).toFixed(2); }

const token =
  sessionStorage.getItem(
    "adminToken"
  );

let adminUser = null;
let isOwner = false;
let isCofounder = false;
let isStaff = false;
let canManageProviders = false;

async function initializeAdminDashboard() {

  adminUser =
    await verifyAdminAccess([
      "owner",
      "cofounder",
      "staff"
    ]);

  if (!adminUser) return;
  if(window.initializeMiezaAdminAlerts)window.initializeMiezaAdminAlerts(adminUser);
  else window.addEventListener("DOMContentLoaded",()=>window.initializeMiezaAdminAlerts?.(adminUser),{once:true});
  const countryPanel = document.getElementById("operatingCountries");
  if (countryPanel) {
    fetch("https://mieza.onrender.com/api/admin/operating-countries", {headers:{Authorization:`Bearer ${token}`}})
      .then(r=>{if(!r.ok) throw Error(); return r.json();})
      .then(rows=>{countryPanel.replaceChildren(); if(!rows.length) countryPanel.textContent="No registered shops"; for(const row of rows){const p=document.createElement("p"); p.textContent=`${row._id === "GH" ? "Ghana" : row._id}: ${row.registered} registered shops · ${row.active} active approved shops`; countryPanel.append(p);}})
      .catch(()=>{countryPanel.textContent="Country statistics unavailable.";});
  }

  isOwner =
    adminUser.role === "owner";

  isCofounder =
    adminUser.role === "cofounder";
  isStaff = adminUser.role === "staff";
  canManageProviders = isOwner || isCofounder;

  setupAdminInterface();

  await Promise.all([
    loadStats(),
    loadShops(),
    loadOrders(),
    loadRiders(),
    loadRideDrivers(),
    loadRideActivity(),
    loadAdminNotifications()
]);

  setInterval(
    loadAdminNotifications,
    10000
  );

  // Keep the read-only ride activity view current without a page reload.
  setInterval(loadRideActivity, 15000);

}


function setupAdminInterface() {

  const adminName =
    document.getElementById(
      "loggedInAdmin"
    );

  if (adminName) {

    adminName.textContent =
      `${adminUser.name} — ${
        isOwner
          ? "Founder"
          : isCofounder
            ? "Co-founder"
            : "Staff"
      }`;

  }

  if (!isOwner) {
    document.querySelectorAll(".owner-only").forEach(element => {
      element.style.display = "none";
    });
  }

  const businessStats = document.getElementById("adminBusinessStats");
  if (businessStats) {
    if (isStaff) businessStats.style.display = "none";
    else businessStats.style.visibility = "visible";
  }

  if (isStaff) {
    const restrictedNote = document.getElementById("staffDashboardNotice");
    if (restrictedNote) restrictedNote.hidden = false;
  }
}

let allShops = [];

let allRiders = [];

let allRideDrivers = [];
let allRideActivity = [];

let allOrders = [];
let deliveryReportView = "cases";
let reportOpenKeys = new Set();
let activeHistoryPhone = null;
let ordersReady = false;
let ordersLoadSerial = 0;
const podLiftsInProgress = new Set();
function setDeliveryReportView(view) {
  if (!["cases","customers"].includes(view)) return;
  deliveryReportView = view;
  renderDeliveryReports();
}
function renderDeliveryReports() {
  const $ = id => document.getElementById(id);
  const list = $("deliveryReportList");
  if (!list) return;
  const R = window.MiezaDeliveryReports, e = escapeHtml;
  $("reportCasesTab").setAttribute("aria-pressed",String(deliveryReportView==="cases"));
  $("reportCustomersTab").setAttribute("aria-pressed",String(deliveryReportView==="customers"));
  $("reportCaseFilters").hidden = deliveryReportView!=="cases";
  $("reportCustomerGuidance").hidden = deliveryReportView!=="customers";
  if(list.childElementCount)reportOpenKeys=new Set([...list.querySelectorAll("details[open][data-report-key]")].map(d=>d.dataset.reportKey));
  if (!ordersReady) {
    $("deliveryReportMetrics").replaceChildren();
    $("deliveryReportCount").textContent="";
    list.replaceChildren();
    return;
  }
  const summary=R.summarize(allOrders),search=$("reportSearch").value;
  const metric=(label,value)=>'<div class="reports-metric"><strong>'+value+'</strong>'+label+'</div>';
  $("deliveryReportMetrics").innerHTML=[
    metric("Reported orders",summary.reports.length),metric("Awaiting review",summary.pending),
    metric("Returned to vendor",summary.returned),metric("Restricted phone numbers",summary.customers.length)
  ].join("");
  $("deliveryReportStatus").textContent=summary.invalidRestrictions
    ? summary.invalidRestrictions+" active restriction record(s) have an invalid phone. Review the original report before taking action."
    : "All-time records · updated from orders";
  const openDetails=reportOpenKeys;
  const date=v=>v?e(formatAdminOrderDate(v)):"Date unavailable";
  const button=(label,action,value,secondary=true)=>'<button type="button" class="'+(secondary?'report-secondary':'')+'" data-report-action="'+action+'" data-report-value="'+e(value)+'">'+label+'</button>';
  if(deliveryReportView==="cases"){
    const reports=R.filterReports(summary.reports,{search,status:$("reportStatusFilter").value,review:$("reportReviewFilter").value,restriction:$("reportRestrictionFilter").value});
    $("deliveryReportCount").textContent="Showing "+reports.length+" of "+summary.reports.length+" reports (all time)";
    list.innerHTML=reports.map(o=>{
      const id=String(o._id),key="case-"+id,r=o.failureReview||{},f=o.failedDelivery||{};
      const tag=R.active(o)?'<span class="report-tag restricted">Restriction active</span>':R.lifted(o)?'<span class="report-tag">Restriction lifted</span>':!R.reviewed(o)?'<span class="report-tag warning">Awaiting review</span>':'<span class="report-tag">Reviewed</span>';
      return '<article class="report-card"><header><h4>Order #'+e(id.slice(-6))+'</h4>'+tag+'</header>'+
        '<p><strong>'+e(String(o.status||"unknown").replaceAll("_"," "))+'</strong> · '+date(f.reportedAt||o.createdAt)+'</p>'+
        '<div class="admin-detail-grid"><div class="admin-detail-field"><small>Customer</small><strong>'+e(o.customerName||"Unknown")+'</strong><span>'+e(o.customerPhone||"No phone")+'</span></div>'+
        '<div class="admin-detail-field"><small>Vendor</small><strong>'+e(o.vendorName||"Unknown")+'</strong><span>'+e(o.payOnDelivery?"Pay on Delivery":"Pay Now")+'</span></div></div>'+
        '<p><strong>Reason:</strong> '+e(String(f.reason||"Not recorded").replaceAll("_"," "))+'</p>'+
        '<p><strong>Review:</strong> '+e(r.decision?String(r.decision).replaceAll("_"," "):"Awaiting admin review")+'</p>'+
        '<details class="report-history" data-report-key="'+e(key)+'" '+(openDetails.has(key)?"open":"")+'><summary>Incident details and review</summary>'+renderIncident(o)+'</details>'+
        '<div class="report-actions">'+button("View full order","order",id)+(R.normalizePhone(o.customerPhone)?button("Customer orders","phone",R.normalizePhone(o.customerPhone)):"")+'</div></article>';
    }).join("")||'<p>No delivery reports match these filters.</p>';
  }else{
    const customers=summary.customers.filter(g=>R.customerMatches(g,search));
    $("deliveryReportCount").textContent="Showing "+customers.length+" of "+summary.customers.length+" restricted phone numbers";
    list.innerHTML=customers.map(g=>{
      const id=String(g.activeCases[0]._id),key="phone-"+g.phone;
      const history=g.subsequent.slice(0,5).map(o=>'<li><span>#'+e(String(o._id).slice(-6))+' · '+date(o.deliveredAt)+' · GH₵'+formatAdminMoney(o.totalAmount)+'</span>'+button("View order","order",String(o._id))+'</li>').join("");
      const caseList=g.activeCases.map(o=>'<li><span>#'+e(String(o._id).slice(-6))+' · '+date(o.failureReview?.reviewedAt)+'</span>'+button("View case","order",String(o._id))+'</li>').join("");
      return '<article class="report-card"><header><h4>'+e(g.name)+'</h4><span class="report-tag restricted">Pay on Delivery restricted</span></header>'+
        '<p>'+e(g.phone)+'</p><p><strong>Latest active restriction:</strong> '+(g.since===null?"Date unavailable":date(g.since))+'</p>'+
        '<div class="reports-metrics">'+metric("Active cases",g.activeCases.length)+metric("Total reported orders",g.reportCount)+metric("Verified paid & delivered (Pay Now)",g.paid.length)+metric("Pay Now successes since restriction",g.since===null?"—":g.subsequent.length)+'</div>'+
        '<details class="report-history" data-report-key="'+e(key)+'" '+(openDetails.has(key)?"open":"")+'><summary>Review subsequent Pay Now orders and active cases</summary>'+
        (g.since===null?'<p>Restriction date is missing; subsequent orders cannot be verified from dates.</p>':history?'<ul class="report-order-list">'+history+'</ul>'+(g.subsequent.length>5?'<p>Showing the 5 latest; use Customer orders for the full history.</p>':''):'<p>No qualifying subsequent Pay Now orders yet.</p>')+
        '<h4>Active restriction cases</h4><ul class="report-order-list">'+caseList+'</ul></details>'+
        '<div class="report-actions">'+button("Customer orders","phone",g.phone)+((isOwner||isCofounder)?button("Lift restrictions","lift",id,false):"")+'</div></article>';
    }).join("")||'<p>No active restricted phone numbers match your search.</p>';
  }
}
function handleDeliveryReportClick(event){
  const button=event.target.closest("[data-report-action]");
  if(!button)return;
  const value=button.dataset.reportValue;
  if(button.dataset.reportAction==="phone")showCustomerOrderHistory(value);
  if(button.dataset.reportAction==="order")showDeliveryReportOrder(value);
  if(button.dataset.reportAction==="lift")liftPodRestriction(value,button);
}
function setOrderFilters(search,phone=null){
  activeHistoryPhone=phone;
  document.getElementById("orderSearchInput").value=search;
  document.getElementById("orderStatusFilter").value="all";
  document.getElementById("orderDateFilter").value="all";
  filterOrders();
}
function showCustomerOrderHistory(value){
  const phone=window.MiezaDeliveryReports.normalizePhone(value);
  if(!phone)return;
  setOrderFilters(phone,phone);
  const anchor=document.getElementById("orderSearchInput");
  window.showAdminSectionFor?.(anchor);
  anchor.scrollIntoView({behavior:"instant",block:"start"});
}
function findAdminOrderCard(id){
  let card=document.getElementById("admin-order-"+id);
  if(!card){setOrderFilters(String(id));card=document.getElementById("admin-order-"+id);}
  return card;
}
function showDeliveryReportOrder(id){
  const card=findAdminOrderCard(id);
  if(!card)return;
  window.showAdminSectionFor?.(card);
  const detail=card.querySelector("details");
  if(detail)detail.open=true;
  card.scrollIntoView({behavior:"instant",block:"start"});
}


// =====================
// LOAD STATS
// =====================

async function loadStats() {

  if (isStaff) return;

  const res = await fetch(
  "https://mieza.onrender.com/api/admin/stats",
  {
    headers: {
      Authorization: `Bearer ${token}`
    }
  }
);

  if (!res.ok) {

  alert("Failed to load stats");

  return;
}

const stats = await res.json();

  const statBindings = {
    activeRiders: stats.activeRiders,
    pendingRiders: stats.pendingRiders,
    suspendedRiders: stats.suspendedRiders,
    totalRideDrivers: stats.totalRideDrivers,
    activeRideDrivers: stats.activeRideDrivers,
    totalRides: stats.totalRides,
    completedRides: stats.completedRides
  };
  Object.entries(statBindings).forEach(([id, value]) => {
    const element = document.getElementById(id);
    if (element) element.textContent = Number(value || 0).toLocaleString();
  });
  [
    ["rideRevenue", stats.rideRevenue],
    ["rideCommissionRevenue", stats.rideCommissionRevenue]
  ].forEach(([id, value]) => {
    const element = document.getElementById(id);
    if (element) element.textContent = `₵${Number(value || 0).toFixed(1)}`;
  });

  document.getElementById(
    "totalOrders"
  ).textContent =
    stats.totalOrders;

  document.getElementById(
  "productRevenue"
).textContent =
  `₵${formatAdminMoney(stats.productRevenue)}`;

document.getElementById(
  "deliveryRevenue"
).textContent =
  `₵${formatAdminMoney(stats.deliveryRevenue)}`;

  document.getElementById(
  "deliveryCommission"
).textContent =
  `₵${formatAdminMoney(stats.deliveryCommission || 0)}`;

document.getElementById(
  "riderEarnings"
).textContent =
  `₵${formatAdminMoney(stats.riderEarnings || 0)}`;

document.getElementById(
  "pendingRiderSettlement"
).textContent =
  `₵${Number(
    stats.riderCommissionOwed || 0
  ).toFixed(1)}`;

  const vendorCommissionOwedEl =
  document.getElementById(
    "vendorCommissionOwed"
  );

if (vendorCommissionOwedEl) {
  vendorCommissionOwedEl.textContent =
    `₵${Number(
      stats.vendorCommissionOwed || 0
    ).toFixed(1)}`;
}

const vendorCommissionPaidEl =
  document.getElementById(
    "vendorCommissionPaid"
  );

if (vendorCommissionPaidEl) {
  vendorCommissionPaidEl.textContent =
    `₵${Number(
      stats.vendorCommissionPaid || 0
    ).toFixed(1)}`;
}

const riderCommissionPaidEl =
  document.getElementById(
    "riderCommissionPaid"
  );

if (riderCommissionPaidEl) {
  riderCommissionPaidEl.textContent =
    `₵${Number(
      stats.riderCommissionPaid || 0
    ).toFixed(1)}`;
}

document.getElementById(
  "totalRiders"
).textContent =
  stats.totalRiders || 0;

  document.getElementById(
  "totalVendors"
).textContent =
  stats.totalVendors || 0;

document.getElementById(
  "activeVendors"
).textContent =
  stats.activeVendors || 0;

document.getElementById(
  "pendingVendors"
).textContent =
  stats.pendingVendors || 0;

document.getElementById(
  "suspendedVendors"
).textContent =
  stats.suspendedVendors || 0;

document.getElementById(
  "marketplaceRevenue"
).textContent =
  `₵${formatAdminMoney(stats.totalMarketplaceRevenue)}`;

document.getElementById(
  "vendorRevenue"
).textContent =
  `₵${formatAdminMoney(stats.vendorRevenue)}`;

  const commissionEl =
  document.getElementById(
    "commissionRevenue"
  );

if (commissionEl) {
  commissionEl.textContent =
    `₵${formatAdminMoney(stats.commissionRevenue)}`;
}

document.getElementById(
  "registrationRevenue"
).textContent =
  `₵${formatAdminMoney(stats.registrationRevenue)}`;

document.getElementById(
  "miezaRevenue"
).textContent =
  `₵${formatAdminMoney(stats.miezaRevenue)}`;

}

// =====================
// LOAD SHOPS
// =====================
async function loadShops() {

  const res = await fetch(
    "https://mieza.onrender.com/api/admin/shops",
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  const shops = await res.json();

  if (!res.ok) {
    alert(shops.message);
    return;
  }

  allShops = shops;

  renderShops(shops);

}


function renderShops(shops) {

  const table =
    document.getElementById(
      "shopsTable"
    );

  table.innerHTML = "";

  shops.forEach(shop => {

    table.innerHTML += `

<tr>

<td>
  <a href="#"
     onclick="event.preventDefault(); viewShopDetails('${shop._id}')">
     ${escapeHtml(shop.shopName)}
  </a>
</td>

<td>${escapeHtml(shop.ownerName)}</td>

<td>
${
  !shop.isApproved
    ? "Pending"
    : shop.isActive
      ? "Active"
      : "Suspended"
}
</td>

<td>

${
  !shop.isApproved
    ? `
      <button
        onclick="approveShop('${shop._id}')"
      >
        Approve
      </button>
    `
    : ""
}

${
  canManageProviders &&
  shop.isApproved &&
  shop.isActive
    ? `
      <button
        onclick="suspendShop('${shop._id}')"
      >
        Suspend
      </button>
    `
    : ""
}

${
  canManageProviders &&
  shop.isApproved &&
  !shop.isActive
    ? `
      <button
        onclick="activateShop('${shop._id}')"
      >
        Activate
      </button>
    `
    : ""
}

${
  isOwner
    ? `
      <button
        onclick="deleteShop('${shop._id}')"
        style="
          background:#dc2626;
          margin-left:6px;
        "
      >
        Delete
      </button>
    `
    : ""
}

</td>

</tr>

`;

  });

}

function filterShops() {

  const search =
    document.getElementById(
      "shopSearchInput"
    ).value.toLowerCase();

  const status =
    document.getElementById(
      "shopStatusFilter"
    ).value;

  const filtered =
    allShops.filter(shop => {

      const matchesSearch =
        shop.shopName
          ?.toLowerCase()
          .includes(search) ||
        shop.ownerName
          ?.toLowerCase()
          .includes(search) ||
        shop.phone
          ?.toLowerCase()
          .includes(search) ||
        shop.email
          ?.toLowerCase()
          .includes(search);

      const shopStatus =
        !shop.isApproved
          ? "pending"
          : shop.isActive
            ? "active"
            : "suspended";

      const matchesStatus =
        status === "all" ||
        status === shopStatus;

      return (
        matchesSearch &&
        matchesStatus
      );

    });

  renderShops(filtered);

}

// =====================
// APPROVE SHOP
// =====================

async function approveShop(id) {

const res = await fetch(
  `https://mieza.onrender.com/api/admin/shops/${id}/approve`,
  {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`
    }
  }
);

if (!res.ok) {

  const data = await res.json();

  alert(data.message);

  return;
}

  loadShops();
loadStats();
loadAdminNotifications();

}

// =====================
// SUSPEND SHOP
// =====================

async function suspendShop(id) {

  const res = await fetch(
  `https://mieza.onrender.com/api/admin/shops/${id}/suspend`,
  {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`
    }
  }
);

if (!res.ok) {

  const data = await res.json();

  alert(data.message);

  return;
}

  loadShops();

}

async function activateShop(id) {

  const res = await fetch(
  `https://mieza.onrender.com/api/admin/shops/${id}/activate`,
  {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`
    }
  }
);

if (!res.ok) {

  const data = await res.json();

  alert(data.message);

  return;
}

  loadShops();

}

// =====================
// LOAD ORDERS
// =====================
async function loadOrders() {
  const serial=++ordersLoadSerial;
  const status=document.getElementById("deliveryReportStatus");
  const refresh=document.getElementById("refreshDeliveryReports");
  ordersReady=false;
  if(status)status.textContent="Loading orders and delivery reports…";
  if(refresh)refresh.disabled=true;
  renderDeliveryReports();
  try {
    const res=await fetch("https://mieza.onrender.com/api/admin/orders",{
      cache:"no-store",headers:{Authorization:`Bearer ${token}`}
    });
    const orders=await res.json();
    if(serial!==ordersLoadSerial)return false;
    if(!res.ok||!Array.isArray(orders))throw Error(orders?.message||"Unable to load orders.");
    allOrders=orders.sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0));
    ordersReady=true;
    filterOrders();
    renderDeliveryReports();
    return true;
  }catch(err){
    if(serial!==ordersLoadSerial)return false;
    allOrders=[];
    ordersReady=false;
    renderOrders([]);
    const count=document.getElementById("adminOrdersCount");
    if(count)count.textContent="Unable to load orders. Refresh and try again.";
    if(status)status.textContent="Unable to load delivery reports. Refresh and try again.";
    return false;
  }finally{if(serial===ordersLoadSerial&&refresh)refresh.disabled=false;}
}


function formatAdminOrderDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra", day: "2-digit", month: "short", year: "numeric"
  }).format(date);
}

function formatAdminOrderTime(value) {
  if (!value) return "Time unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra", hour: "2-digit", minute: "2-digit", hour12: true
  }).format(date);
}

function isAdminOrderOnDay(date, offsetDays = 0) {
  if (!date || Number.isNaN(date.getTime())) return false;
  const getDay = input => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Accra", year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(input);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  };
  const target = new Date();
  target.setDate(target.getDate() + offsetDays);
  return getDay(date) === getDay(target);
}

function renderOrders(orders) {
  const count = document.getElementById("adminOrdersCount");
  if (count) count.textContent = `Showing ${orders.length} orders`;
  const e = escapeHtml;
  const field = (label,value) => `<div class="admin-detail-field"><small>${label}</small><strong>${e(value || "N/A")}</strong></div>`;
  const map = (lat,lng,label) => lat != null && lng != null && lat !== "" && lng !== "" && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) ? `<a class="admin-map-link" href="https://www.google.com/maps?q=${Number(lat)},${Number(lng)}" target="_blank" rel="noopener noreferrer">${label}</a>` : "";
  const phone = value => `<a href="tel:${e(String(value || "").replace(/[^+0-9]/g,""))}">${e(value || "N/A")}</a>`;
  const container = document.getElementById("ordersTable");
  const expanded = new Set([...container.querySelectorAll(".admin-order-card > details[open]")].map(x=>x.closest(".admin-order-card").id));
  container.innerHTML = orders.map(order => {
    const id = `admin-order-${order._id}`;
    const status = String(order.status || "pending");
    return `<article class="admin-order-card" id="${e(id)}"><div class="admin-order-card-head"><h4>Order #${e(String(order._id).slice(-6))}</h4><span class="admin-order-status" data-status="${e(status)}">${e(status.replaceAll("_"," "))}</span></div><div class="admin-order-date">${e(formatAdminOrderDate(order.createdAt))} · ${e(formatAdminOrderTime(order.createdAt))}</div><div class="admin-detail-grid">${field("Vendor",order.vendorName)}${field("Customer",order.customerName)}</div><div class="admin-order-total"><small>Order total</small><strong>GH₵${formatAdminMoney(order.totalAmount)}</strong></div><details class="admin-history" ${expanded.has(id)?"open":""}><summary>View full order details</summary><div class="admin-detail-grid">${field("Shop owner",order.vendorOwner)}<div class="admin-detail-field"><small>Shop phone</small>${phone(order.vendorPhone)}</div><div class="admin-detail-field"><small>Customer phone</small>${phone(order.customerPhone)}</div>${field("Customer address",order.customerAddress)}${field("Vendor address",order.vendorLocation)}${field("Distance",`${Number(order.distanceKm || 0).toFixed(2)} km`)}${field("Payment method",order.payOnDelivery?"Pay on Delivery":"Pay Now")}${field("Product payment",order.paymentStatus)}${field("Phone verified",order.customerPhoneVerifiedAt?formatAdminOrderDate(order.customerPhoneVerifiedAt):"Not recorded")}${field("Customer terms",order.customerTermsVersion||"Legacy order")}${field("Delivery fee collected",order.paymentCollection?.recordedAt?"GH₵"+formatAdminMoney(order.paymentCollection.deliveryFeeAmount):"Not recorded")}</div><h4>Products</h4>${(order.items||[]).map(i=>`<p>${e(i.quantity)} × ${e(i.name)} — GH₵${formatAdminMoney(i.price*i.quantity)}</p>`).join("")}${renderIncident(order)}${map(order.vendorLatitude,order.vendorLongitude,"Pickup location")} ${map(order.customerLatitude,order.customerLongitude,"Delivery location")}</details></article>`;
  }).join("") || "<p>No orders match your filters.</p>";
}

function filterOrders() {

  const search =
    document.getElementById(
      "orderSearchInput"
    ).value.toLowerCase();

  const status =
    document.getElementById(
      "orderStatusFilter"
    ).value;

  const dateRange =
    document.getElementById("orderDateFilter")?.value || "all";
  const now = Date.now();

  const R=window.MiezaDeliveryReports;
  if(activeHistoryPhone&&R.normalizePhone(search)!==activeHistoryPhone)activeHistoryPhone=null;
  const filtered=allOrders.filter(order=>{
      const matchesSearch=activeHistoryPhone
        ?R.normalizePhone(order.customerPhone)===activeHistoryPhone
        :R.matchesSearch(order,search);
      const matchesStatus=R.matchesStatus(order,status);

      const orderDate = order.createdAt ? new Date(order.createdAt) : null;
      let matchesDate = true;
      if (dateRange === "today") matchesDate = isAdminOrderOnDay(orderDate, 0);
      else if (dateRange === "yesterday") matchesDate = isAdminOrderOnDay(orderDate, -1);
      else if (dateRange === "7days") matchesDate = orderDate && now - orderDate.getTime() <= 7 * 86400000 && orderDate.getTime() <= now;
      else if (dateRange === "30days") matchesDate = orderDate && now - orderDate.getTime() <= 30 * 86400000 && orderDate.getTime() <= now;

      return (
        matchesSearch &&
        matchesStatus &&
        matchesDate
      );

    });

  renderOrders(filtered);

}

let vendorDetailRequest = 0;
async function viewShopDetails(shopId) {
  const request = ++vendorDetailRequest;
  const dialog = document.getElementById("shopDetailsCard");
  const body = document.getElementById("shopDetails");
  const e = escapeHtml;
  body.textContent = "Loading vendor details…";
  if (!dialog.open) dialog.showModal();
  try {
    const res = await fetch(`https://mieza.onrender.com/api/admin/shops/${encodeURIComponent(shopId)}/details`, {headers:{Authorization:`Bearer ${token}`}});
    const data = await res.json();
    if (!res.ok) throw Error(data.message || "Unable to load vendor details");
    if (request !== vendorDetailRequest || !dialog.open) return;
    const field = (label,value) => `<div class="admin-detail-field"><small>${label}</small><strong>${e(value ?? "Not set")}</strong></div>`;
    const money = value => `GH₵${formatAdminMoney(value)}`;
    const map = (lat,lng,label) => lat != null && lng != null && lat !== "" && lng !== "" && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) ? `<a class="admin-map-link" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q=${Number(lat)},${Number(lng)}">${label}</a>` : "";
    body.innerHTML = `<h3>${e(data.shopName)}</h3><h4>Business information</h4><div class="admin-detail-grid">${field("Owner",data.ownerName)}${field("Email",data.email)}${field("Phone",data.phone)}${field("Location",data.shopLocation)}</div>${map(data.latitude,data.longitude,"Open pickup location")}<h4>Financial overview</h4><div class="admin-detail-grid">${field("Total orders",data.totalOrders)}${field("Product revenue",money(data.productRevenue))}${field("Commission accrued",money(data.commissionRevenue))}${field("Vendor net revenue",money(data.vendorRevenue))}${field("Commission owed",money(data.commissionOwed))}${field("Commission paid",money(data.commissionPaid))}</div><h4>Order history</h4>${(data.orders || []).map(order=>`<details class="admin-history"><summary>${e(order.customerName || "Customer")} · ${money(order.totalAmount)} · ${e(order.status)}</summary><div class="admin-detail-grid">${field("Phone",order.customerPhone)}${field("Address",order.customerAddress)}</div>${map(order.customerLatitude,order.customerLongitude,"Delivery location")}</details>`).join("") || "<p>No orders yet.</p>"}`;
  } catch(error) { if(request === vendorDetailRequest && dialog.open) body.textContent = error.message || "Unable to load vendor details. Try again."; }
}

async function loadRiders() {

  const res =
    await fetch(
      "https://mieza.onrender.com/api/admin/riders",
      {
        headers: {
          Authorization:
            `Bearer ${token}`
        }
      }
    );

  const riders =
    await res.json();

  if (!res.ok) {
    alert(
      riders.message ||
      "Failed to load riders"
    );
    return;
  }

  allRiders = riders;

  renderRiders(riders);

}


// =====================================================
// RENDER DELIVERY RIDERS
// =====================================================

function renderRiders(riders) {

  const table =
    document.getElementById(
      "ridersTable"
    );

  if (!table) return;

  table.innerHTML = "";


  if (!Array.isArray(riders) || !riders.length) {

    table.innerHTML = `

      <tr>

        <td
          colspan="7"
          class="delivery-rider-empty"
        >
          No delivery riders found.
        </td>

      </tr>

    `;

    return;

  }


  riders.forEach(rider => {

    const vehicleName =

      [
        rider.vehicleBrand,
        rider.vehicleModel
      ]
        .filter(Boolean)
        .join(" ")

      ||

      rider.vehicleType

      ||

      "Not provided";


    const status =

      !rider.isApproved

        ? "Pending Approval"

        : rider.isActive

          ? "Active"

          : "Suspended";


    const statusClass =

      !rider.isApproved

        ? "pending"

        : rider.isActive

          ? "active"

          : "suspended";


    const profilePhoto =
      rider.profilePhoto || "";


    table.innerHTML += `

      <tr>

        <!-- RIDER -->

        <td>

          <div class="delivery-rider-table-driver">

            ${
              profilePhoto

                ? `

                  <img
                    src="${escapeHtml(profilePhoto)}"
                    alt="${escapeHtml(
                      rider.fullName ||
                      "Delivery Rider"
                    )}"
                    class="delivery-rider-table-avatar"
                  >

                `

                : `

                  <div
                    class="
                      delivery-rider-table-avatar
                      placeholder
                    "
                  >
                    ${escapeHtml(getRiderInitials(rider.fullName))}
                  </div>

                `
            }


            <div>

              <strong>

                ${escapeHtml(
                  rider.fullName ||
                  "Unnamed Rider"
                )}

              </strong>


              <small>

                ${escapeHtml(
                  rider.email ||
                  "No email"
                )}

              </small>

            </div>

          </div>

        </td>


        <!-- PHONE -->

        <td>

          <a
            href="tel:${escapeHtml(
              rider.phone || ""
            )}"
          >

            ${escapeHtml(
              rider.phone ||
              "N/A"
            )}

          </a>

        </td>


        <!-- VEHICLE -->

        <td>

          <div class="delivery-rider-vehicle-summary">

            <strong>

              ${escapeHtml(
                vehicleName
              )}

            </strong>


            <small>

              ${escapeHtml(
                rider.vehicleColor ||
                rider.vehicleType ||
                "Vehicle details not provided"
              )}

            </small>

          </div>

        </td>


        <!-- STATUS -->

        <td>

          <span
            class="
              delivery-rider-status
              ${statusClass}
            "
          >

            ${status}

          </span>

        </td>


        <!-- EARNINGS -->

        <td>

          ₵${Number(
            rider.totalEarnings || 0
          ).toFixed(1)}

        </td>


        <!-- COMMISSION -->

        <td>

          ₵${Number(
            rider.commissionOwed || 0
          ).toFixed(1)}

        </td>


        <!-- ACTIONS -->

        <td>

          <div class="delivery-rider-actions">

            <button
              type="button"
              class="delivery-rider-view-btn"
              onclick="viewRiderDetails('${rider._id}')"
            >
              View Details
            </button>


            ${
              !rider.isApproved

                ? `

                  <button
                    type="button"
                    onclick="approveRider('${rider._id}')"
                  >
                    Approve
                  </button>

                `

                : ""
            }


            ${
              canManageProviders &&
              rider.isApproved &&
              rider.isActive

                ? `

                  <button
                    type="button"
                    class="delivery-rider-warning-btn"
                    onclick="suspendRider('${rider._id}')"
                  >
                    Suspend
                  </button>

                `

                : ""
            }


            ${
              canManageProviders &&
              rider.isApproved &&
              !rider.isActive

                ? `

                  <button
                    type="button"
                    onclick="activateRider('${rider._id}')"
                  >
                    Activate
                  </button>

                `

                : ""
            }


            ${
              isOwner

                ? `

                  <button
                    type="button"
                    class="delivery-rider-delete-btn"
                    onclick="deleteRider('${rider._id}')"
                  >
                    Delete
                  </button>

                `

                : ""
            }

          </div>

        </td>

      </tr>

    `;

  });

}


function filterRiders() {

  const search =
    document.getElementById(
      "riderSearchInput"
    ).value.toLowerCase();

  const status =
    document.getElementById(
      "riderStatusFilter"
    ).value;

  const filtered =
    allRiders.filter(rider => {

      const matchesSearch =
        rider.fullName
          ?.toLowerCase()
          .includes(search) ||
        rider.phone
          ?.toLowerCase()
          .includes(search) ||
        rider.email
          ?.toLowerCase()
          .includes(search) ||
        rider.vehicleType
          ?.toLowerCase()
          .includes(search);

      const riderStatus =
        !rider.isApproved
          ? "pending"
          : rider.isActive
            ? "active"
            : "suspended";

      const matchesStatus =
        status === "all" ||
        status === riderStatus;

      return (
        matchesSearch &&
        matchesStatus
      );

    });

  renderRiders(filtered);

}


  // =====================================================
// VIEW DELIVERY RIDER DETAILS
// =====================================================

function viewRiderDetails(id) {

  const rider =
    allRiders.find(
      item => item._id === id
    );


  if (!rider) {

    alert(
      "Delivery rider information could not be found."
    );

    return;

  }


  const modal =
    document.getElementById(
      "riderDetailsModal"
    );

  const details =
    document.getElementById(
      "riderDetails"
    );


  if (!modal || !details) {

    console.error(
      "Delivery rider details modal elements are missing."
    );

    return;

  }


  const title =
    document.getElementById(
      "riderModalTitle"
    );


  if (title) {

    title.textContent =
      rider.fullName ||
      "Delivery Rider Details";

  }


  details.innerHTML =
    buildRiderDetails(rider);


  modal.classList.add("show");

  modal.setAttribute(
    "aria-hidden",
    "false"
  );


  document.body.classList.add(
    "delivery-rider-modal-open"
  );

}


// =====================================================
// BUILD DELIVERY RIDER DETAILS
// =====================================================

// Registration stores an address string and separate coordinates. Support the
// older nested shape too, but never invent a map for absent/invalid coordinates.
function riderRegisteredLocation(rider) {
  const saved=rider.currentLocation;
  const nested=saved && typeof saved==="object" && !Array.isArray(saved) ? saved : {};
  const address=typeof saved==="string" ? saved.trim() : typeof nested.address==="string" ? nested.address.trim() : "";
  const asNumber=value=>{
    if(typeof value==="number")return Number.isFinite(value)?value:NaN;
    if(typeof value!=="string"||!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim()))return NaN;
    return Number(value);
  };
  const pair=(a,b)=>{
    const latitude=asNumber(a),longitude=asNumber(b);
    return Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180&&!(latitude===0&&longitude===0)
      ? {latitude,longitude} : null;
  };
  const coords=pair(rider.currentLatitude,rider.currentLongitude)||pair(nested.latitude,nested.longitude);
  return {address,...coords,hasCoordinates:!!coords,
    mapsUrl:coords?`https://www.google.com/maps?q=${encodeURIComponent(coords.latitude)},${encodeURIComponent(coords.longitude)}`:""};
}

function buildRiderDetails(rider) {

  const status =

    !rider.isApproved

      ? "Pending Approval"

      : rider.isActive

        ? "Active"

        : "Suspended";


  const statusClass =

    !rider.isApproved

      ? "pending"

      : rider.isActive

        ? "active"

        : "suspended";


  const currentLocation = riderRegisteredLocation(rider);
  const {hasCoordinates,mapsUrl} = currentLocation;

  const vehiclePhotos =

    Array.isArray(
      rider.vehiclePhotos
    )

      ? rider.vehiclePhotos

      : [];


  return `

    <!-- =========================================
         RIDER PROFILE
    ========================================== -->

    <div class="delivery-rider-profile-section">

      <div class="delivery-rider-profile">

        ${
          rider.profilePhoto

            ? `

              <img
                src="${escapeHtml(
                  rider.profilePhoto
                )}"
                alt="${escapeHtml(
                  rider.fullName ||
                  "Delivery Rider"
                )}"
                class="
                  delivery-rider-profile-photo
                "
                data-photo="${escapeHtml(safeAdminImage(rider.profilePhoto))}" onclick="openRiderImage(this.dataset.photo)"
              >

            `

            : `

              <div
                class="
                  delivery-rider-profile-photo
                  placeholder
                "
              >

                ${escapeHtml(getRiderInitials(rider.fullName))}

              </div>

            `
        }


        <div class="delivery-rider-profile-info">

          <span class="delivery-rider-modal-eyebrow">
            RIDER PROFILE
          </span>


          <h3>

            ${escapeHtml(
              rider.fullName ||
              "Not provided"
            )}

          </h3>


          <p>

            ${escapeHtml(
              rider.email ||
              "No email provided"
            )}

          </p>


          <span
            class="
              delivery-rider-status
              ${statusClass}
            "
          >

            ${status}

          </span>

        </div>

      </div>

    </div>


    <!-- =========================================
         PERSONAL INFORMATION
    ========================================== -->

    <div class="delivery-rider-detail-section">

      <div class="delivery-rider-detail-section-header">

        <h3>
          Personal Information
        </h3>

        <span>
          Identity & contact
        </span>

      </div>


      <div class="delivery-rider-detail-grid">

        ${riderDetail(
          "Full Name",
          rider.fullName
        )}


        ${riderDetail(
          "Phone",
          rider.phone,
          rider.phone
            ? `tel:${rider.phone}`
            : null
        )}


        ${riderDetail(
          "Email",
          rider.email,
          rider.email
            ? `mailto:${rider.email}`
            : null
        )}


        ${riderDetail(
          "Ghana Card / National ID",
          rider.nationalIdNumber
        )}


        ${riderDetail(
          "Driver's Licence Number",
          rider.driverLicenseNumber
        )}


        ${riderDetail(
          "Registration Date",
          formatRiderDate(
            rider.createdAt
          )
        )}

      </div>

    </div>


    <!-- =========================================
         VEHICLE INFORMATION
    ========================================== -->

    <div class="delivery-rider-detail-section">

      <div class="delivery-rider-detail-section-header">

        <h3>
          Vehicle Information
        </h3>

        <span>
          Vehicle verification
        </span>

      </div>


      <div class="delivery-rider-detail-grid">

        ${riderDetail(
          "Vehicle Type",
          rider.vehicleType
        )}


        ${riderDetail(
          "Vehicle Brand",
          rider.vehicleBrand
        )}


        ${riderDetail(
          "Vehicle Model",
          rider.vehicleModel
        )}


        ${riderDetail(
          "Vehicle Color",
          rider.vehicleColor
        )}


        ${riderDetail(
          "Plate Number",
          rider.plateNumber
        )}

      </div>


      ${
        vehiclePhotos.length

          ? `

            <div class="
              delivery-rider-photo-section
            ">

              <h4>
                Vehicle Photos
              </h4>


              <div class="
                delivery-rider-photo-grid
              ">

                ${vehiclePhotos.map(
                  (photo, index) => `

                    <button
                      type="button"
                      class="
                        delivery-rider-photo-card
                      "
                      data-photo="${escapeHtml(safeAdminImage(photo))}" onclick="openRiderImage(this.dataset.photo)"
                    >

                      <img
                        src="${escapeHtml(photo)}"
                        alt="
                          Vehicle photo ${
                            index + 1
                          }
                        "
                      >


                      <span>
                        Photo ${index + 1}
                      </span>

                    </button>

                  `
                ).join("")}

              </div>

            </div>

          `

          : `

            <div class="
              delivery-rider-no-data
            ">

              No vehicle photos uploaded.

            </div>

          `
      }

    </div>


    <!-- =========================================
         CURRENT LOCATION
    ========================================== -->

    <div class="delivery-rider-detail-section">

      <div class="
        delivery-rider-detail-section-header
      ">

        <h3>
          Registered Location
        </h3>

        <span>
          Saved during registration (not live)
        </span>

      </div>


      <div class="
        delivery-rider-location-card
      ">

        <div class="
          delivery-rider-location-icon
        ">
          📍
        </div>


        <div>

          <strong>

            ${
              currentLocation.address

                ? escapeHtml(
                    currentLocation.address
                  )

                : "Address not available"
            }

          </strong>


          ${
            hasCoordinates

              ? `

                <small>

                  Latitude:
                  ${escapeHtml(
                    String(
                      currentLocation.latitude
                    )
                  )}

                  &nbsp; • &nbsp;

                  Longitude:
                  ${escapeHtml(
                    String(
                      currentLocation.longitude
                    )
                  )}

                </small>

              `

              : `

                <small>
                  No saved GPS coordinates.
                </small>

              `
          }

        </div>


        ${
          mapsUrl

            ? `

              <a
                href="${mapsUrl}"
                target="_blank"
                rel="noopener noreferrer"
                class="
                  delivery-rider-map-btn
                "
              >
                Open Map
              </a>

            `

            : ""
        }

      </div>

    </div>


    <!-- =========================================
         PAYOUT INFORMATION
    ========================================== -->

    <div class="delivery-rider-detail-section">

      <div class="
        delivery-rider-detail-section-header
      ">

        <h3>
          Payout Information
        </h3>


        <span>

          ${escapeHtml(
            rider.payoutMethod ||
            "Not specified"
          )}

        </span>

      </div>


      ${
        rider.payoutMethod === "momo"

          ? `

            <div class="
              delivery-rider-detail-grid
            ">

              ${riderDetail(
                "Mobile Money Number",
                rider.momoNumber
              )}


              ${riderDetail(
                "Mobile Money Name",
                rider.momoName
              )}


              ${riderDetail(
                "Network",
                rider.momoNetwork
              )}


              ${riderDetail(
                "MoMo Bank Code",
                rider.momoBankCode
              )}

            </div>

          `

          : `

            <div class="
              delivery-rider-detail-grid
            ">

              ${riderDetail(
                "Bank Name",
                rider.bankName
              )}


              ${riderDetail(
                "Bank Code",
                rider.bankCode
              )}


              ${riderDetail(
                "Account Name",
                rider.accountName
              )}


              ${riderDetail(
                "Account Number",
                rider.accountNumber
              )}

            </div>

          `
      }

    </div>


    <!-- =========================================
         RIDER ACTIVITY
    ========================================== -->

    <div class="delivery-rider-detail-section">

      <div class="
        delivery-rider-detail-section-header
      ">

        <h3>
          Rider Activity
        </h3>

        <span>
          Account status
        </span>

      </div>


      <div class="
        delivery-rider-stat-grid
      ">

        ${riderStat(
          "Approval",
          rider.isApproved
            ? "Approved"
            : "Pending"
        )}


        ${riderStat(
          "Account",
          rider.isActive
            ? "Active"
            : "Suspended"
        )}


        ${riderStat(
          "Online",
          rider.isOnline
            ? "Yes"
            : "No"
        )}


        ${riderStat(
          "Available",
          rider.isAvailable
            ? "Yes"
            : "No"
        )}


        ${riderStat(
          "Total Trips",
          rider.totalTrips ??
          rider.totalDeliveries ??
          0
        )}


        ${riderStat(
          "Total Earnings",
          `₵${Number(
            rider.totalEarnings || 0
          ).toFixed(1)}`
        )}


        ${riderStat(
          "Commission Owed",
          `₵${Number(
            rider.commissionOwed || 0
          ).toFixed(1)}`
        )}


        ${riderStat(
          "Wallet Balance",
          `₵${Number(
            rider.walletBalance || 0
          ).toFixed(1)}`
        )}

      </div>

    </div>


    <!-- =========================================
         REGISTRATION / PAYMENT
    ========================================== -->

    <div class="
      delivery-rider-detail-section
    ">

      <div class="
        delivery-rider-detail-section-header
      ">

        <h3>
          Registration
        </h3>

        <span>
          Payment record
        </span>

      </div>


      <div class="
        delivery-rider-detail-grid
      ">

        ${riderDetail(
          "Registration Fee",
          `₵${Number(
            rider.registrationFee || 0
          ).toFixed(1)}`
        )}


        ${riderDetail(
          "Payment Reference",
          rider.paystackReference ||
          rider.paymentReference
        )}

      </div>

    </div>


    <!-- =========================================
         ACTIONS
    ========================================== -->

    <div class="
      delivery-rider-modal-actions
    ">

      ${
        !rider.isApproved

          ? `

            <button
              type="button"
              onclick="
                approveRider('${rider._id}');
                closeRiderDetails();
              "
            >
              Approve Rider
            </button>

          `

          : ""
      }


      ${
        canManageProviders &&
        rider.isApproved &&
        rider.isActive

          ? `

            <button
              type="button"
              class="
                delivery-rider-warning-btn
              "
              onclick="
                suspendRider('${rider._id}');
                closeRiderDetails();
              "
            >
              Suspend Rider
            </button>

          `

          : ""
      }


      ${
        canManageProviders &&
        rider.isApproved &&
        !rider.isActive

          ? `

            <button
              type="button"
              onclick="
                activateRider('${rider._id}');
                closeRiderDetails();
              "
            >
              Activate Rider
            </button>

          `

          : ""
      }


      <button
        type="button"
        class="
          delivery-rider-secondary-btn
        "
        onclick="closeRiderDetails()"
      >
        Close
      </button>

    </div>

  `;

}


// =====================================================
// RIDER DETAIL FIELD HELPER
// =====================================================

function riderDetail(
  label,
  value,
  href = null
) {

  const displayValue =

    value !== undefined &&

    value !== null &&

    String(value).trim() !== ""

      ? String(value)

      : "Not provided";


  return `

    <div class="
      delivery-rider-detail-item
    ">

      <span>

        ${escapeHtml(
          label
        )}

      </span>


      ${
        href

          ? `

            <a
              href="${escapeHtml(href)}"
            >
              ${escapeHtml(
                displayValue
              )}
            </a>

          `

          : `

            <strong>

              ${escapeHtml(
                displayValue
              )}

            </strong>

          `
      }

    </div>

  `;

}


// =====================================================
// RIDER STAT HELPER
// =====================================================

function riderStat(
  label,
  value
) {

  return `

    <div class="
      delivery-rider-stat
    ">

      <span>

        ${escapeHtml(
          label
        )}

      </span>


      <strong>

        ${escapeHtml(
          String(value)
        )}

      </strong>

    </div>

  `;

}


// =====================================================
// CLOSE RIDER DETAILS MODAL
// =====================================================

function closeRiderDetails() {

  const modal =
    document.getElementById(
      "riderDetailsModal"
    );


  if (!modal) return;


  modal.classList.remove(
    "show"
  );


  modal.setAttribute(
    "aria-hidden",
    "true"
  );


  document.body.classList.remove(
    "delivery-rider-modal-open"
  );

}


// =====================================================
// OPEN RIDER IMAGE
// =====================================================

function openRiderImage(url) {
  url=safeAdminImage(url);

  const modal =
    document.getElementById(
      "riderImageModal"
    );


  const image =
    document.getElementById(
      "riderPreviewImage"
    );


  if (
    !modal ||
    !image ||
    !url
  ) {

    return;

  }


  image.src = url;


  modal.classList.add(
    "show"
  );


  modal.setAttribute(
    "aria-hidden",
    "false"
  );

}


// =====================================================
// CLOSE RIDER IMAGE
// =====================================================

function closeRiderImage() {

  const modal =
    document.getElementById(
      "riderImageModal"
    );


  const image =
    document.getElementById(
      "riderPreviewImage"
    );


  if (!modal) return;


  modal.classList.remove(
    "show"
  );


  modal.setAttribute(
    "aria-hidden",
    "true"
  );


  if (image) {

    image.src = "";

  }

}


// =====================================================
// RIDER INITIALS
// =====================================================

function getRiderInitials(name) {

  if (!name) return "DR";


  return String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(
      word =>
        word.charAt(0)
    )
    .join("")
    .toUpperCase();

}


// =====================================================
// RIDER DATE FORMAT
// =====================================================

function formatRiderDate(date) {

  if (!date) {

    return "Not available";

  }


  const parsed =
    new Date(date);


  if (
    Number.isNaN(
      parsed.getTime()
    )
  ) {

    return escapeHtml(date);

  }


  return parsed.toLocaleDateString(
    "en-GH",
    {
      day: "2-digit",
      month: "long",
      year: "numeric"
    }
  );

}

async function approveRider(id) {

  const res =
    await fetch(
      `https://mieza.onrender.com/api/admin/riders/${id}/approve`,
      {
        method: "PUT",

        headers: {
          Authorization:
            `Bearer ${token}`
        }
      }
    );

  const data =
    await res.json();

  alert(
    data.message ||
    "Rider approved"
  );

  loadRiders();
  loadStats();
  loadAdminNotifications();

}

async function suspendRider(id) {

  const res =
    await fetch(
      `https://mieza.onrender.com/api/admin/riders/${id}/suspend`,
      {
        method: "PUT",

        headers: {
          Authorization:
            `Bearer ${token}`
        }
      }
    );

  const data =
    await res.json();

  alert(
    data.message ||
    "Rider suspended"
  );

  loadRiders();
  loadAdminNotifications();

}

async function activateRider(id) {

  const res =
    await fetch(
      `https://mieza.onrender.com/api/admin/riders/${id}/activate`,
      {
        method: "PUT",

        headers: {
          Authorization:
            `Bearer ${token}`
        }
      }
    );

  const data =
    await res.json();

  alert(
    data.message ||
    "Rider activated"
  );

  loadRiders();
  loadAdminNotifications();

}

async function deleteShop(id) {

  const confirmDelete =
    confirm(
      "Are you sure you want to permanently delete this shop?"
    );

  if (!confirmDelete) return;

  const res =
    await fetch(
      `https://mieza.onrender.com/api/admin/shops/${id}`,
      {
        method: "DELETE",

        headers: {
          Authorization:
            `Bearer ${token}`
        }
      }
    );

  const data =
    await res.json();

  alert(data.message);

  if (res.ok) {
  loadShops();
  loadStats();
  loadOrders();
  loadAdminNotifications();
}

}


async function deleteRider(id) {

  const confirmDelete =
    confirm(
      "Are you sure you want to permanently delete this rider?"
    );

  if (!confirmDelete) return;

  const res =
    await fetch(
      `https://mieza.onrender.com/api/admin/riders/${id}`,
      {
        method: "DELETE",

        headers: {
          Authorization:
            `Bearer ${token}`
        }
      }
    );

  const data =
    await res.json();

  alert(data.message);

  if (res.ok) {
  loadRiders();
  loadStats();
  loadOrders();
  loadAdminNotifications();
}

}


let adminNotificationsController;
async function loadAdminNotifications() {
  if(!adminUser)return;
  if(!adminNotificationsController){
    const box=document.getElementById("adminNotificationBox");
    box.classList.add("notice-list");
    const url="https://mieza.onrender.com/api/admin/notifications";
    const request=async(path="",options={})=>{
      const res=await fetch(url+path,{...options,cache:"no-store",headers:{Authorization:"Bearer "+token,...options.headers}});
      if(!res.ok)throw Error("Unable to update administrator notifications.");
      return res.json();
    };
    const e=escapeHtml;
    const date=v=>e(v?new Date(v).toLocaleString("en-GB",{timeZone:"Africa/Accra"}):"");
    const jump=el=>{if(!el)throw Error("Details unavailable. The notification remains unread.");window.showAdminSectionFor?.(el);el.scrollIntoView({behavior:"smooth",block:"center"});el.classList.add("notice-target");setTimeout(()=>el.classList.remove("notice-target"),3000);};
    const toRows=data=>{
      const rows=[];
      for(const n of data.orderAlerts||[]){const o=n.order||{};rows.push({id:"order:"+n._id,html:`<strong>${e(n.title)}</strong><span>${e(n.message)}</span><small>${date(n.createdAt)}</small>`,open:async()=>{if(/vendor follow-up/i.test(n.title)&&o.shopId){await viewShopDetails(o.shopId);}else{await loadOrders();jump(findAdminOrderCard(n.orderId));}}});}
      for(const n of data.pendingShops||[])rows.push({id:"shop:"+n.id,html:`<strong>New shop pending approval</strong><span>${e(n.name)}</span><small>${date(n.createdAt)}</small>`,open:async()=>{await viewShopDetails(n.id);}});
      for(const n of data.pendingRiders||[])rows.push({id:"rider:"+n.id,html:`<strong>New rider pending approval</strong><span>${e(n.name)}</span><small>${date(n.createdAt)}</small>`,open:async()=>{await loadRiders();viewRiderDetails(n.id);}});
      for(const n of data.pendingRides||[])rows.push({id:"ride:"+n._id,html:`<strong>New ride request</strong><span>${e(n.pickupLocation)} → ${e(n.destinationLocation)}</span><small>${date(n.createdAt)}</small>`,open:()=>jump(document.getElementById("rideActivitySection"))});
      return rows;
    };
    const legacyStore=MiezaNotice.store("admin:"+(adminUser._id||adminUser.id||adminUser.email));
    adminNotificationsController=MiezaAdminNotifications.create({
      list:document.getElementById("adminNoticeRows"),
      count:document.getElementById("adminNotificationCount"),
      markAll:document.getElementById("adminNoticeMarkAll"),
      status:document.getElementById("adminNoticeStatus"),
      fetchUnread:()=>request(),
      saveRead:async keys=>(await request("/dismiss",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({keys})})).dismissed,
      toRows,
      legacyHas:id=>legacyStore.has(id),
      renderRow:MiezaNotice.row,
      confirmRead:n=>confirm("Mark "+n+" shown notifications as read? This does not resolve any orders or approvals."),
      onClose:()=>{box.style.display="none";}
    });
  }
  return adminNotificationsController.refresh();
}

function toggleAdminNotifications() {
  const box=document.getElementById("adminNotificationBox");
  box.style.display=box.style.display==="none"?"block":"none";
  if(box.style.display==="block")loadAdminNotifications();
}


// =====================
// LOGOUT
// =====================

async function logoutAdmin() {
  const oldToken=sessionStorage.getItem("adminToken");
  if(oldToken){
    try{
      const res=await fetch("https://mieza.onrender.com/api/admin-auth/logout",{method:"POST",headers:{Authorization:"Bearer "+oldToken},signal:AbortSignal.timeout(8000)});
      if(!res.ok&&res.status!==401&&res.status!==403)throw Error("Sign-out failed");
    }catch{
      alert("Sign-out could not be confirmed. Reconnect and try again; your server session may still be active.");
      return;
    }
  }
  localStorage.removeItem("miezaAdminAlerts");
  sessionStorage.removeItem("adminToken");sessionStorage.removeItem("adminUser");
  window.location.replace("admin-login.html");
}


// =====================================================
// RIDE DRIVERS
// =====================================================

async function loadRideDrivers() {

  try {

    const res = await fetch(
      "https://mieza.onrender.com/api/admin/ride-drivers",
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    const drivers = await res.json();

    if (!res.ok) {

      alert(
        drivers.message ||
        "Failed to load ride drivers."
      );

      return;
    }

    allRideDrivers = Array.isArray(drivers)
      ? drivers
      : [];

    renderRideDrivers(allRideDrivers);

  } catch (error) {

    console.error(
      "LOAD RIDE DRIVERS ERROR:",
      error
    );

    alert(
      "Unable to load ride drivers."
    );

  }

}


// =====================================================
// RENDER RIDE DRIVERS
// =====================================================

function renderRideDrivers(drivers) {

  const table =
    document.getElementById(
      "rideDriversTable"
    );

  if (!table) return;

  table.innerHTML = "";


  if (!drivers.length) {

    table.innerHTML = `
      <tr>
        <td
          colspan="5"
          class="ride-driver-empty"
        >
          No ride drivers found.
        </td>
      </tr>
    `;

    return;
  }


  drivers.forEach(driver => {

    const vehicleName =
      [
        driver.vehicleBrand,
        driver.vehicleModel
      ]
      .filter(Boolean)
      .join(" ") ||
      driver.vehicleType ||
      "Not provided";


    const status =
      !driver.isApproved
        ? "Pending Approval"
        : driver.isActive
          ? "Active"
          : "Suspended";


    const statusClass =
      !driver.isApproved
        ? "pending"
        : driver.isActive
          ? "active"
          : "suspended";


    const profilePhoto =
      driver.profilePhoto ||
      "";


    table.innerHTML += `

      <tr>

        <td>

          <div class="ride-driver-table-driver">

            ${
              profilePhoto
                ? `
                  <img
                    src="${escapeHtml(profilePhoto)}"
                    alt="${escapeHtml(driver.fullName || "Ride Driver")}"
                    class="ride-driver-table-avatar"
                  >
                `
                : `
                  <div class="ride-driver-table-avatar placeholder">
                    ${escapeHtml(getDriverInitials(driver.fullName))}
                  </div>
                `
            }

            <div>

              <strong>
                ${escapeHtml(
                  driver.fullName ||
                  "Unnamed Driver"
                )}
              </strong>

              <small>
                ${escapeHtml(
                  driver.email ||
                  "No email"
                )}
              </small>

            </div>

          </div>

        </td>


        <td>

          <a
            href="tel:${escapeHtml(driver.phone || "")}"
          >
            ${escapeHtml(
              driver.phone ||
              "N/A"
            )}
          </a>

        </td>


        <td>

          <div class="ride-driver-vehicle-summary">

            <strong>
              ${escapeHtml(vehicleName)}
            </strong>

            <small>
              ${escapeHtml(
                driver.vehicleColor ||
                "Color not provided"
              )}
            </small>

          </div>

        </td>


        <td>

          <span
            class="
              ride-driver-status
              ${statusClass}
            "
          >
            ${status}
          </span>

        </td>


        <td>

          <div class="ride-driver-actions">

            <button
              type="button"
              class="ride-driver-view-btn"
              onclick="viewRideDriverDetails('${driver._id}')"
            >
              View Details
            </button>


            ${
              (canManageProviders || isStaff) && !driver.isApproved
                ? `
                  <button
                    type="button"
                    onclick="approveRideDriver('${driver._id}')"
                  >
                    Approve
                  </button>
                `
                : ""
            }


            ${
              canManageProviders &&
              driver.isApproved &&
              driver.isActive
                ? `
                  <button
                    type="button"
                    class="ride-driver-warning-btn"
                    onclick="suspendRideDriver('${driver._id}')"
                  >
                    Suspend
                  </button>
                `
                : ""
            }


            ${
              canManageProviders &&
              driver.isApproved &&
              !driver.isActive
                ? `
                  <button
                    type="button"
                    onclick="activateRideDriver('${driver._id}')"
                  >
                    Activate
                  </button>
                `
                : ""
            }


            ${
              isOwner
                ? `
                  <button
                    type="button"
                    class="ride-driver-delete-btn"
                    onclick="deleteRideDriver('${driver._id}')"
                  >
                    Delete
                  </button>
                `
                : ""
            }

          </div>

        </td>

      </tr>

    `;

  });

}


// =====================================================
// FILTER RIDE DRIVERS
// =====================================================

function filterRideDrivers() {

  const searchInput =
    document.getElementById(
      "rideDriverSearchInput"
    );

  const statusInput =
    document.getElementById(
      "rideDriverStatusFilter"
    );


  const search =
    searchInput
      ? searchInput.value
          .trim()
          .toLowerCase()
      : "";


  const status =
    statusInput
      ? statusInput.value
      : "all";


  const filtered =
    allRideDrivers.filter(driver => {

      const matchesSearch =

        driver.fullName
          ?.toLowerCase()
          .includes(search)

        ||

        driver.phone
          ?.toLowerCase()
          .includes(search)

        ||

        driver.email
          ?.toLowerCase()
          .includes(search)

        ||

        driver.vehicleType
          ?.toLowerCase()
          .includes(search)

        ||

        driver.vehicleBrand
          ?.toLowerCase()
          .includes(search)

        ||

        driver.vehicleModel
          ?.toLowerCase()
          .includes(search)

        ||

        driver.plateNumber
          ?.toLowerCase()
          .includes(search);


      const driverStatus =

        !driver.isApproved
          ? "pending"
          : driver.isActive
            ? "active"
            : "suspended";


      return (

        matchesSearch &&

        (
          status === "all" ||
          status === driverStatus
        )

      );

    });


  renderRideDrivers(filtered);

}


// =====================================================
// VIEW RIDE DRIVER DETAILS
// =====================================================

function viewRideDriverDetails(id) {

  const driver =
    allRideDrivers.find(
      item => item._id === id
    );


  if (!driver) {

    alert(
      "Ride driver information could not be found."
    );

    return;
  }


  const modal =
    document.getElementById(
      "rideDriverDetailsModal"
    );

  const details =
    document.getElementById(
      "rideDriverDetails"
    );


  if (!modal || !details) return;


  document.getElementById(
    "rideDriverModalTitle"
  ).textContent =
    driver.fullName ||
    "Ride Driver Details";


  details.innerHTML =
    buildRideDriverDetails(driver);


  modal.classList.add("show");

  modal.setAttribute(
    "aria-hidden",
    "false"
  );


  document.body.classList.add(
    "ride-driver-modal-open"
  );

}


// =====================================================
// BUILD DRIVER DETAILS
// =====================================================

function buildRideDriverDetails(driver) {

  const status =
    !driver.isApproved
      ? "Pending Approval"
      : driver.isActive
        ? "Active"
        : "Suspended";


  const statusClass =
    !driver.isApproved
      ? "pending"
      : driver.isActive
        ? "active"
        : "suspended";


  const vehiclePhotos =
    Array.isArray(
      driver.vehiclePhotos
    )
      ? driver.vehiclePhotos
      : [];


  const currentLocation =
    driver.currentLocation || {};


  const hasCoordinates =
    currentLocation.latitude !== undefined &&
    currentLocation.longitude !== undefined;


  const mapsUrl =
    hasCoordinates
      ? `https://www.google.com/maps?q=${encodeURIComponent(
          currentLocation.latitude
        )},${encodeURIComponent(
          currentLocation.longitude
        )}`
      : "";


  return `

    <!-- =========================================
         DRIVER PROFILE
    ========================================== -->

    <div class="ride-driver-profile-section">

      <div class="ride-driver-profile">

        ${
          driver.profilePhoto
            ? `
              <img
                src="${escapeHtml(driver.profilePhoto)}"
                alt="${escapeHtml(driver.fullName || "Ride Driver")}"
                class="ride-driver-profile-photo"
                data-photo="${escapeHtml(safeAdminImage(driver.profilePhoto))}" onclick="openRideDriverImage(this.dataset.photo)"
              >
            `
            : `
              <div class="ride-driver-profile-photo placeholder">
                ${escapeHtml(getDriverInitials(driver.fullName))}
              </div>
            `
        }


        <div class="ride-driver-profile-info">

          <span class="ride-driver-modal-eyebrow">
            DRIVER PROFILE
          </span>

          <h3>
            ${escapeHtml(
              driver.fullName ||
              "Not provided"
            )}
          </h3>

          <p>
            ${escapeHtml(
              driver.email ||
              "No email provided"
            )}
          </p>

          <span
            class="
              ride-driver-status
              ${statusClass}
            "
          >
            ${status}
          </span>

        </div>

      </div>

    </div>


    <!-- =========================================
         PERSONAL INFORMATION
    ========================================== -->

    <div class="ride-driver-detail-section">

      <div class="ride-driver-detail-section-header">

        <h3>Personal Information</h3>

        <span>Identity & contact</span>

      </div>


      <div class="ride-driver-detail-grid">

        ${driverDetail(
          "Full Name",
          driver.fullName
        )}

        ${driverDetail(
          "Phone",
          driver.phone,
          driver.phone
            ? `tel:${driver.phone}`
            : null
        )}

        ${driverDetail(
          "Email",
          driver.email,
          driver.email
            ? `mailto:${driver.email}`
            : null
        )}

        ${driverDetail(
          "Ghana Card / National ID",
          driver.nationalIdNumber
        )}

        ${driverDetail(
          "Driver's Licence Number",
          driver.driverLicenseNumber
        )}

        ${driverDetail(
          "Registration Date",
          formatDriverDate(driver.createdAt)
        )}

      </div>

    </div>


    <!-- =========================================
         VEHICLE INFORMATION
    ========================================== -->

    <div class="ride-driver-detail-section">

      <div class="ride-driver-detail-section-header">

        <h3>Vehicle Information</h3>

        <span>Vehicle verification</span>

      </div>


      <div class="ride-driver-detail-grid">

        ${driverDetail(
          "Vehicle Type",
          driver.vehicleType
        )}

        ${driverDetail(
          "Vehicle Brand",
          driver.vehicleBrand
        )}

        ${driverDetail(
          "Vehicle Model",
          driver.vehicleModel
        )}

        ${driverDetail(
          "Vehicle Color",
          driver.vehicleColor
        )}

        ${driverDetail(
          "Plate Number",
          driver.plateNumber
        )}

      </div>


      ${
        vehiclePhotos.length
          ? `

            <div class="ride-driver-photo-section">

              <h4>
                Vehicle Photos
              </h4>

              <div class="ride-driver-photo-grid">

                ${vehiclePhotos.map(
                  (photo, index) => `

                    <button
                      type="button"
                      class="ride-driver-photo-card"
                      data-photo="${escapeHtml(safeAdminImage(photo))}" onclick="openRideDriverImage(this.dataset.photo)"
                    >

                      <img
                        src="${escapeHtml(photo)}"
                        alt="Vehicle photo ${index + 1}"
                      >

                      <span>
                        Photo ${index + 1}
                      </span>

                    </button>

                  `
                ).join("")}

              </div>

            </div>

          `
          : `
            <div class="ride-driver-no-data">
              No vehicle photos uploaded.
            </div>
          `
      }

    </div>


    <!-- =========================================
         LOCATION
    ========================================== -->

    <div class="ride-driver-detail-section">

      <div class="ride-driver-detail-section-header">

        <h3>Current Location</h3>

        <span>Driver location</span>

      </div>


      <div class="ride-driver-location-card">

        <div class="ride-driver-location-icon">
          📍
        </div>

        <div>

          <strong>
            ${
              currentLocation.address
                ? escapeHtml(
                    currentLocation.address
                  )
                : "Address not available"
            }
          </strong>

          ${
            hasCoordinates
              ? `
                <small>
                  Latitude:
                  ${escapeHtml(
                    String(
                      currentLocation.latitude
                    )
                  )}
                  &nbsp; • &nbsp;
                  Longitude:
                  ${escapeHtml(
                    String(
                      currentLocation.longitude
                    )
                  )}
                </small>
              `
              : `
                <small>
                  GPS coordinates not available.
                </small>
              `
          }

        </div>

        ${
          mapsUrl
            ? `
              <a
                href="${mapsUrl}"
                target="_blank"
                rel="noopener noreferrer"
                class="ride-driver-map-btn"
              >
                Open Map
              </a>
            `
            : ""
        }

      </div>

    </div>


    <!-- =========================================
         PAYOUT INFORMATION
    ========================================== -->

    <div class="ride-driver-detail-section">

      <div class="ride-driver-detail-section-header">

        <h3>Payout Information</h3>

        <span>
          ${escapeHtml(
            driver.payoutMethod ||
            "Not specified"
          )}
        </span>

      </div>


      ${
        driver.payoutMethod === "momo"
          ? `

            <div class="ride-driver-detail-grid">

              ${driverDetail(
                "Mobile Money Number",
                driver.momoNumber
              )}

              ${driverDetail(
                "Mobile Money Name",
                driver.momoName
              )}

              ${driverDetail(
                "Network",
                driver.momoNetwork
              )}

              ${driverDetail(
                "MoMo Bank Code",
                driver.momoBankCode
              )}

            </div>

          `
          : `

            <div class="ride-driver-detail-grid">

              ${driverDetail(
                "Bank Name",
                driver.bankName
              )}

              ${driverDetail(
                "Bank Code",
                driver.bankCode
              )}

              ${driverDetail(
                "Account Name",
                driver.accountName
              )}

              ${driverDetail(
                "Account Number",
                driver.accountNumber
              )}

            </div>

          `
      }

    </div>


    <!-- =========================================
         DRIVER ACTIVITY
    ========================================== -->

    <div class="ride-driver-detail-section">

      <div class="ride-driver-detail-section-header">

        <h3>Driver Activity</h3>

        <span>Account status</span>

      </div>


      <div class="ride-driver-stat-grid">

        ${driverStat(
          "Approval",
          driver.isApproved
            ? "Approved"
            : "Pending"
        )}

        ${driverStat(
          "Account",
          driver.isActive
            ? "Active"
            : "Suspended"
        )}

        ${driverStat(
          "Online",
          driver.isOnline
            ? "Yes"
            : "No"
        )}

        ${driverStat(
          "Available",
          driver.isAvailable
            ? "Yes"
            : "No"
        )}

        ${driverStat(
          "Total Trips",
          driver.totalTrips ?? 0
        )}

        ${driverStat(
          "Average Rating",
          driver.averageRating ?? 0
        )}

        ${driverStat(
          "Wallet Balance",
          `₵${Number(
            driver.walletBalance || 0
          ).toFixed(1)}`
        )}

      </div>

    </div>


    <!-- =========================================
         PAYMENT / REGISTRATION
    ========================================== -->

    <div class="ride-driver-detail-section">

      <div class="ride-driver-detail-section-header">

        <h3>Registration</h3>

        <span>Payment record</span>

      </div>


      <div class="ride-driver-detail-grid">

        ${driverDetail(
          "Registration Fee",
          `₵${Number(
            driver.registrationFee || 0
          ).toFixed(1)}`
        )}

        ${driverDetail(
          "Payment Reference",
          driver.paystackReference
        )}

      </div>

    </div>


    <!-- =========================================
         ACTIONS
    ========================================== -->

    <div class="ride-driver-modal-actions">

      ${
        !driver.isApproved
          ? `
            <button
              type="button"
              onclick="approveRideDriver('${driver._id}'); closeRideDriverDetails();"
            >
              Approve Driver
            </button>
          `
          : ""
      }


      ${
        canManageProviders &&
        driver.isApproved &&
        driver.isActive
          ? `
            <button
              type="button"
              class="ride-driver-warning-btn"
              onclick="suspendRideDriver('${driver._id}'); closeRideDriverDetails();"
            >
              Suspend Driver
            </button>
          `
          : ""
      }


      ${
        canManageProviders &&
        driver.isApproved &&
        !driver.isActive
          ? `
            <button
              type="button"
              onclick="activateRideDriver('${driver._id}'); closeRideDriverDetails();"
            >
              Activate Driver
            </button>
          `
          : ""
      }


      <button
        type="button"
        class="ride-driver-secondary-btn"
        onclick="closeRideDriverDetails()"
      >
        Close
      </button>

    </div>

  `;

}


// =====================================================
// DETAIL FIELD HELPER
// =====================================================

function driverDetail(
  label,
  value,
  href = null
) {

  const displayValue =
    value !== undefined &&
    value !== null &&
    String(value).trim() !== ""
      ? String(value)
      : "Not provided";


  return `

    <div class="ride-driver-detail-item">

      <span>
        ${escapeHtml(label)}
      </span>


      ${
        href
          ? `
            <a
              href="${escapeHtml(href)}"
            >
              ${escapeHtml(displayValue)}
            </a>
          `
          : `
            <strong>
              ${escapeHtml(displayValue)}
            </strong>
          `
      }

    </div>

  `;

}


// =====================================================
// STAT HELPER
// =====================================================

function driverStat(
  label,
  value
) {

  return `

    <div class="ride-driver-stat">

      <span>
        ${escapeHtml(label)}
      </span>

      <strong>
        ${escapeHtml(
          String(value)
        )}
      </strong>

    </div>

  `;

}


// =====================================================
// CLOSE DETAILS MODAL
// =====================================================

function closeRideDriverDetails() {

  const modal =
    document.getElementById(
      "rideDriverDetailsModal"
    );


  if (!modal) return;


  modal.classList.remove("show");

  modal.setAttribute(
    "aria-hidden",
    "true"
  );


  document.body.classList.remove(
    "ride-driver-modal-open"
  );

}


// =====================================================
// OPEN IMAGE
// =====================================================

function openRideDriverImage(url) {
  url=safeAdminImage(url);

  const modal =
    document.getElementById(
      "rideDriverImageModal"
    );

  const image =
    document.getElementById(
      "rideDriverPreviewImage"
    );


  if (!modal || !image || !url) {
    return;
  }


  image.src = url;

  modal.classList.add("show");

  modal.setAttribute(
    "aria-hidden",
    "false"
  );

}


// =====================================================
// CLOSE IMAGE
// =====================================================

function closeRideDriverImage() {

  const modal =
    document.getElementById(
      "rideDriverImageModal"
    );

  const image =
    document.getElementById(
      "rideDriverPreviewImage"
    );


  if (!modal) return;


  modal.classList.remove("show");

  modal.setAttribute(
    "aria-hidden",
    "true"
  );


  if (image) {
    image.src = "";
  }

}


// =====================================================
// DRIVER INITIALS
// =====================================================

function getDriverInitials(name) {

  if (!name) return "RD";


  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(
      word =>
        word.charAt(0)
    )
    .join("")
    .toUpperCase();

}


// =====================================================
// DATE FORMAT
// =====================================================

function formatDriverDate(date) {

  if (!date) {
    return "Not available";
  }


  const parsed =
    new Date(date);


  if (Number.isNaN(
    parsed.getTime()
  )) {

    return escapeHtml(date);

  }


  return parsed.toLocaleDateString(
    "en-GH",
    {
      day: "2-digit",
      month: "long",
      year: "numeric"
    }
  );

}


// =====================================================
// HTML ESCAPE
// Prevents driver data from injecting HTML
// =====================================================

function safeAdminImage(value) {
  try {const url=new URL(String(value),location.origin);return url.protocol==="https:"&&!url.username&&!url.password?url.href:"";}catch{return "";}
}
function escapeHtml(value) {

  if (
    value === undefined ||
    value === null
  ) {

    return "";

  }


  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

}


// =====================================================
// JAVASCRIPT STRING ESCAPE
// =====================================================

function escapeJs(value) {

  if (
    value === undefined ||
    value === null
  ) {

    return "";

  }


  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r");

}


// =====================================================
// KEYBOARD SUPPORT
// =====================================================

document.addEventListener(
  "keydown",
  event => {

    if (
      event.key === "Escape"
    ) {

      closeRiderImage();

      closeRiderDetails();

      closeRideDriverImage();

      closeRideDriverDetails();

    }

  }
);

// =====================================================
// APPROVE RIDE DRIVER
// =====================================================

async function approveRideDriver(id) {

  try {

    const res =
      await fetch(
        `https://mieza.onrender.com/api/admin/ride-drivers/${id}/approve`,
        {
          method: "PUT",

          headers: {
            Authorization:
              `Bearer ${token}`
          }

        }
      );


    const data =
      await res.json();


    alert(
      data.message ||
      "Ride driver approved."
    );


    if (res.ok) {

      await loadRideDrivers();

      await loadStats();

      await loadAdminNotifications();

    }

  } catch (error) {

    console.error(
      "APPROVE RIDE DRIVER ERROR:",
      error
    );

    alert(
      "Unable to approve ride driver."
    );

  }

}


// =====================================================
// SUSPEND RIDE DRIVER
// =====================================================

async function suspendRideDriver(id) {

  try {

    const res =
      await fetch(
        `https://mieza.onrender.com/api/admin/ride-drivers/${id}/suspend`,
        {
          method: "PUT",

          headers: {
            Authorization:
              `Bearer ${token}`
          }

        }
      );


    const data =
      await res.json();


    alert(
      data.message ||
      "Ride driver suspended."
    );


    if (res.ok) {

      await loadRideDrivers();

      await loadAdminNotifications();

    }

  } catch (error) {

    console.error(
      "SUSPEND RIDE DRIVER ERROR:",
      error
    );

    alert(
      "Unable to suspend ride driver."
    );

  }

}


// =====================================================
// ACTIVATE RIDE DRIVER
// =====================================================

async function activateRideDriver(id) {

  try {

    const res =
      await fetch(
        `https://mieza.onrender.com/api/admin/ride-drivers/${id}/activate`,
        {
          method: "PUT",

          headers: {
            Authorization:
              `Bearer ${token}`
          }

        }
      );


    const data =
      await res.json();


    alert(
      data.message ||
      "Ride driver activated."
    );


    if (res.ok) {

      await loadRideDrivers();

      await loadAdminNotifications();

    }

  } catch (error) {

    console.error(
      "ACTIVATE RIDE DRIVER ERROR:",
      error
    );

    alert(
      "Unable to activate ride driver."
    );

  }

}


// =====================================================
// DELETE RIDE DRIVER
// =====================================================

async function deleteRideDriver(id) {

  const confirmDelete =
    confirm(
      "Are you sure you want to permanently delete this ride driver?"
    );


  if (!confirmDelete) return;


  try {

    const res =
      await fetch(
        `https://mieza.onrender.com/api/admin/ride-drivers/${id}`,
        {
          method: "DELETE",

          headers: {
            Authorization:
              `Bearer ${token}`
          }

        }
      );


    const data =
      await res.json();


    alert(
      data.message ||
      "Ride driver deleted."
    );


    if (res.ok) {

      closeRideDriverDetails();

      await loadRideDrivers();

      await loadStats();

      await loadAdminNotifications();

    }

  } catch (error) {

    console.error(
      "DELETE RIDE DRIVER ERROR:",
      error
    );

    alert(
      "Unable to delete ride driver."
    );

  }

}


// =====================================================
// TAXI & OKADA RIDE ACTIVITY (READ-ONLY FOR ALL ADMINS)
// =====================================================
async function loadRideActivity() {
  const table = document.getElementById("rideActivityTable");
  if (!table) return;

  const status = document.getElementById("rideActivityStatus")?.value || "all";
  const statusQuery = status !== "all" ? `?status=${encodeURIComponent(status)}&limit=250` : "?limit=250";
  try {
    const res = await fetch(`https://mieza.onrender.com/api/admin/ride-activity${statusQuery}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Unable to load ride activity.");

    allRideActivity = Array.isArray(data.rides) ? data.rides : [];
    updateRideActivitySummary(allRideActivity);
    filterRideActivity();

    const updated = document.getElementById("rideActivityUpdated");
    if (updated) updated.textContent = `Updated ${new Date().toLocaleTimeString()}`;
  } catch (error) {
    console.error("LOAD RIDE ACTIVITY ERROR:", error);
    table.innerHTML = `<tr><td colspan="7">Ride activity could not be loaded. ${escapeHtml(error.message || "")}</td></tr>`;
  }
}

function updateRideActivitySummary(rides) {
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(value);
  };
  set("rideActivityCount", rides.length);
  set("rideSearchingCount", rides.filter(r => r.status === "searching").length);
  set("rideInProgressCount", rides.filter(r => ["accepted", "arrived", "ongoing"].includes(r.status)).length);
  set("rideCompletedCount", rides.filter(r => r.status === "completed").length);
}

function filterRideActivity() {
  const input = document.getElementById("rideActivitySearch");
  const search = (input?.value || "").trim().toLowerCase();
  const filtered = allRideActivity.filter(ride => {
    const customer = ride.customer || (typeof ride.customerId === "object" ? ride.customerId : null) || {};
    const driver = ride.driver || (typeof ride.driverId === "object" ? ride.driverId : null) || {};
    const pickup = ride.pickupLocation?.address || "";
    const destination = ride.destinationLocation?.address || "";
    const text = [
      ride._id, customer.fullName, customer.name, customer.email, customer.phone,
      driver.fullName, driver.email, driver.phone, ride.vehicleType, ride.status,
      pickup, destination
    ].filter(Boolean).join(" ").toLowerCase();
    return text.includes(search);
  });
  renderRideActivity(filtered);
}

function renderRideActivity(rides) {
  const table = document.getElementById("rideActivityTable");
  if (!table) return;
  if (!rides.length) {
    table.innerHTML = `<tr><td colspan="7">No rides match this filter.</td></tr>`;
    return;
  }

  table.innerHTML = rides.map(ride => {
    const customer = ride.customer || (typeof ride.customerId === "object" ? ride.customerId : null) || {};
    const driver = ride.driver || (typeof ride.driverId === "object" ? ride.driverId : null) || {};
    const pickup = ride.pickupLocation?.address || "Pickup not provided";
    const destination = ride.destinationLocation?.address || "Destination not provided";
    const date = ride.createdAt ? new Date(ride.createdAt).toLocaleString() : "—";
    const vehicle = String(ride.vehicleType || "—").toUpperCase();
    const status = String(ride.status || "unknown").replace(/_/g, " ");
    const fare = `₵${Number(ride.rideFare || 0).toFixed(1)}`;
    return `<tr>
      <td><strong>${escapeHtml(String(ride._id || "").slice(-8).toUpperCase())}</strong><br><small>${escapeHtml(date)}</small></td>
      <td>${escapeHtml(customer.fullName || customer.name || "Unknown customer")}<br><small>${escapeHtml(customer.phone || customer.email || "")}</small></td>
      <td>${escapeHtml(pickup)}<br><span aria-hidden="true">↓</span> ${escapeHtml(destination)}</td>
      <td>${escapeHtml(vehicle)}</td>
      <td>${escapeHtml(driver.fullName || (ride.driverId ? "Driver record unavailable" : "Not assigned"))}<br><small>${escapeHtml(driver.phone || "")}</small></td>
      <td>${escapeHtml(fare)}</td>
      <td><span class="status-badge ${escapeHtml(ride.status || "unknown")}">${escapeHtml(status)}</span></td>
    </tr>`;
  }).join("");
}

// INIT

initializeAdminDashboard();
function renderIncident(order){
 const R=window.MiezaDeliveryReports;
 if(!R.isReport(order))return "";
 const e=escapeHtml,f=order.failedDelivery||{},r=order.failureReview||{},id=e(order._id),canReview=(isOwner||isCofounder)&&R.failed.has(order.status);
 const date=v=>e(formatAdminOrderDate(v)+" "+formatAdminOrderTime(v));
 const caseStatus=R.active(order)?"Active":R.lifted(order)?"Lifted on "+date(r.restrictionLiftedAt):"Not active";
 const options=[["","Choose decision"],["customer_fault","Customer responsible"],["no_customer_fault","Customer not responsible"],["inconclusive","Inconclusive"]].map(([v,label])=>`<option value="${v}" ${r.decision===v?"selected":""}>${label}</option>`).join("");
 return `<div class="admin-detail-field"><h4>Unsuccessful delivery</h4><p><strong>Reason:</strong> ${e(String(f.reason||"Not recorded").replaceAll("_"," "))}</p><p><strong>Reported:</strong> ${date(f.reportedAt)}</p><p><strong>Contact attempts:</strong> ${e(f.contactAttempts??"Not recorded")} · ${e(f.waitedMinutes??"Not recorded")} minutes</p><p>${e(f.note||"")}</p><p><strong>Return:</strong> ${e(f.disposition||(f.returnArrivedAt?"Rider arrived, waiting for vendor confirmation":"Return disposition not recorded"))}</p><p><strong>Review:</strong> ${e(r.decision?.replaceAll("_"," ")||"Awaiting admin review")}</p>${r.reviewedAt?`<p><strong>Reviewed:</strong> ${date(r.reviewedAt)}</p>`:""}<p>${e(r.note||"")}</p><p><strong>Pay on Delivery restriction from this case:</strong> ${caseStatus}</p>
 ${!order.payOnDelivery&&!R.active(order)?'<p>Pay Now orders do not trigger a Pay on Delivery restriction under the existing review policy.</p>':""}
 ${canReview?`<details ${r.decision?"":"open"}><summary>${r.decision?"Edit incident review":"Review incident"}</summary><form class="incident-review" data-order-id="${id}" onsubmit="reviewDeliveryIncident(event,this.dataset.orderId)"><label>Review decision<select name="decision" required>${options}</select></label><label>Findings and payment / refund resolution<textarea name="note" maxlength="500" required placeholder="Document evidence, decision and any agreed reimbursement">${e(r.note||"")}</textarea></label>${order.status==="returning_to_vendor"?'<label>Goods disposition (required to close outstanding return)<textarea name="disposition" maxlength="500" required placeholder="What happened to the goods?"></textarea></label>':""}<button type="submit">Save incident review</button></form></details>`:""}
 ${(isOwner||isCofounder)&&R.active(order)&&R.normalizePhone(order.customerPhone)?`<button type="button" data-order-id="${id}" onclick="liftPodRestriction(this.dataset.orderId,this)">Lift Pay on Delivery restrictions for this phone</button>`:""}</div>`;
}
async function reviewDeliveryIncident(event,id){
 event.preventDefault();if(!(isOwner||isCofounder)||!ordersReady)return;
 const form=event.target,data=Object.fromEntries(new FormData(form));if(!confirm("Save this review? Customer fault on a verified Pay on Delivery order can apply or reapply a restriction to the customer's phone."))return;
 const b=form.querySelector("button");b.disabled=true;
 try{const res=await fetch("https://mieza.onrender.com/api/delivery-failures/review/"+encodeURIComponent(id),{method:"PUT",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await res.json();if(!res.ok)throw Error(d.message);alert(d.message);await loadOrders();if(isOwner||isCofounder)await loadStats();}catch(e){alert(e.message);}finally{b.disabled=false;}
}
async function liftPodRestriction(id,button){
 if(!(isOwner||isCofounder)||!ordersReady)return;
 const R=window.MiezaDeliveryReports,o=allOrders.find(x=>String(x._id)===String(id));
 const phone=R.normalizePhone(o?.customerPhone);
 if(!o||!R.active(o)||!phone||podLiftsInProgress.has(phone))return;
 if(!confirm("Lift all active reviewed Pay on Delivery restrictions for "+phone+"? The delivery reports and review findings will be retained. Product and checkout eligibility rules still apply."))return;
 podLiftsInProgress.add(phone);if(button)button.disabled=true;
 try{const res=await fetch("https://mieza.onrender.com/api/delivery-failures/lift-restriction/"+encodeURIComponent(id),{method:"PUT",headers:{Authorization:"Bearer "+token}});const d=await res.json();if(!res.ok)throw Error(d.message);alert(d.message);await loadOrders();}catch(e){alert(e.message);}finally{podLiftsInProgress.delete(phone);if(button)button.disabled=false;}
}
