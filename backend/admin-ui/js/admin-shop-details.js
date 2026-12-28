const adminToken = sessionStorage.getItem("adminToken");
const selectedShopId = localStorage.getItem("selectedShop");
const ADMIN_API = "https://mieza.onrender.com/api";

function adminEscape(value) {
  return String(value ?? "—").replace(/[&<>"']/g, char => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[char]));
}
function adminMoney(value) {
  const amount = Number(value);
  return `GH₵${(Number.isFinite(amount) ? amount : 0).toFixed(2)}`;
}
function adminDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" :
    date.toLocaleString("en-GH", {dateStyle:"medium",timeStyle:"short"});
}
function field(label, value) {
  return `<div class="admin-detail-field"><small>${adminEscape(label)}</small><strong>${adminEscape(value || "—")}</strong></div>`;
}
function showLoadError(targetId, message) {
  const node = document.getElementById(targetId);
  if (node) node.innerHTML = `<div class="admin-detail-empty admin-detail-error">${adminEscape(message)}</div>`;
}

async function loadShopDetails() {
  if (!adminToken || !selectedShopId) {
    location.href = "admin-dashboard.html";
    return;
  }
  try {
    const response = await fetch(`${ADMIN_API}/admin/shops/${encodeURIComponent(selectedShopId)}/details`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const shop = await response.json();
    if (!response.ok) throw new Error(shop.message || "Unable to load vendor details.");

    document.getElementById("shopName").textContent = shop.shopName || "Vendor details";
    const commissionOwed = Number(shop.commissionOwed ?? shop.pendingSettlement ?? 0);
    const commissionPaid = Number(shop.commissionPaid ?? 0);
    const productRevenue = Number(shop.productRevenue ?? 0);
    const commissionRevenue = Number(shop.commissionRevenue ?? 0);
    const vendorRevenue = Number(shop.vendorRevenue ?? 0);

    document.getElementById("shopInfo").innerHTML = `
      <section class="admin-detail-panel">
        <div class="admin-profile-heading">
          <div class="admin-profile-icon">🏪</div>
          <div><span class="admin-detail-eyebrow">VENDOR ACCOUNT</span>
          <h2>${adminEscape(shop.shopName || "Vendor")}</h2>
          <p>${adminEscape(shop.shopLocation || "Location not provided")}</p></div>
        </div>
        <h3>Business information</h3>
        <div class="admin-detail-grid">
          ${field("Owner", shop.ownerName)}
          ${field("Email", shop.email)}
          ${field("Phone", shop.phone)}
          ${field("Location", shop.shopLocation)}
        </div>
        <h3>Financial overview</h3>
        <div class="admin-finance-grid">
          <div class="admin-finance-tile"><small>Product revenue</small><strong>${adminMoney(productRevenue)}</strong></div>
          <div class="admin-finance-tile"><small>Commission generated</small><strong>${adminMoney(commissionRevenue)}</strong></div>
          <div class="admin-finance-tile"><small>Vendor revenue</small><strong>${adminMoney(vendorRevenue)}</strong></div>
          <div class="admin-finance-tile is-warning"><small>Commission outstanding</small><strong>${adminMoney(commissionOwed)}</strong></div>
          <div class="admin-finance-tile is-paid"><small>Commission received</small><strong>${adminMoney(commissionPaid)}</strong></div>
          <div class="admin-finance-tile"><small>Total orders</small><strong>${Number(shop.totalOrders || 0)}</strong></div>
        </div>
        <h3>Payout information</h3>
        <div class="admin-detail-grid">
          ${field("Payout method", shop.payoutMethod)}
          ${field("MoMo name", shop.momoName)}
          ${field("MoMo number", shop.momoNumber)}
          ${field("Network", shop.momoNetwork)}
          ${field("Bank", shop.bankName)}
          ${field("Account name", shop.accountName)}
          ${field("Account number", shop.accountNumber)}
        </div>
        ${shop.latitude != null && shop.longitude != null ?
          `<a class="admin-map-link" href="https://www.google.com/maps?q=${encodeURIComponent(`${shop.latitude},${shop.longitude}`)}" target="_blank" rel="noopener">View shop location on map ↗</a>` : ""}
      </section>`;

    renderOrders(Array.isArray(shop.orders) ? shop.orders : []);
    await loadSettlements();
  } catch (error) {
    showLoadError("shopInfo", error.message || "Unable to load vendor details.");
  }
}

function renderOrders(orders) {
  const container = document.getElementById("ordersContainer");
  if (!container) return;
  if (!orders.length) {
    container.innerHTML = `<div class="admin-detail-empty">No orders have been recorded for this vendor yet.</div>`;
    return;
  }
  container.innerHTML = `<div class="admin-detail-list">${orders.map(order => {
    const status = String(order.status || "unknown").toLowerCase();
    const total = order.totalAmount ?? order.total ?? order.subtotal ?? 0;
    return `<article class="admin-record-card">
      <div class="admin-record-top"><strong>Order #${adminEscape(String(order._id || "").slice(-6).toUpperCase())}</strong>
      <span class="admin-status-pill" data-status="${adminEscape(status)}">${adminEscape(status.replaceAll("_"," "))}</span></div>
      <div class="admin-record-meta">${adminDate(order.createdAt)}</div>
      <div class="admin-record-bottom"><span>Total</span><strong>${adminMoney(total)}</strong></div>
      <div class="admin-record-bottom"><span>Commission status</span><strong>${adminEscape(order.vendorCommissionStatus || "pending")}</strong></div>
    </article>`;
  }).join("")}</div>`;
}

async function loadSettlements() {
  const container = document.getElementById("settlementContainer");
  if (!container) return;
  container.innerHTML = `<div class="admin-detail-empty">Loading settlement history…</div>`;
  try {
    const response = await fetch(`${ADMIN_API}/admin/shops/${encodeURIComponent(selectedShopId)}/settlements`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const records = await response.json();
    if (!response.ok) throw new Error(records.message || "Unable to load settlement history.");
    if (!Array.isArray(records) || !records.length) {
      container.innerHTML = `<div class="admin-detail-empty">No settlement payments have been recorded yet.</div>`;
      return;
    }
    container.innerHTML = `<div class="admin-detail-list">${records.map(item => `
      <article class="admin-record-card">
        <div class="admin-record-top"><strong>${adminEscape(String(item.settlementType || "Commission").replaceAll("_"," "))}</strong>
        <span class="admin-status-pill" data-status="${adminEscape(item.status || "pending")}">${adminEscape(item.status || "pending")}</span></div>
        <div class="admin-record-meta">${adminDate(item.createdAt)}</div>
        <div class="admin-record-bottom"><span>Amount received</span><strong>${adminMoney(item.amountPaid)}</strong></div>
        <div class="admin-record-bottom"><span>Payment reference</span><strong>${adminEscape(item.paystackTransferReference || "—")}</strong></div>
      </article>`).join("")}</div>`;
  } catch (error) {
    showLoadError("settlementContainer", error.message || "Unable to load settlement history.");
  }
}

loadShopDetails();