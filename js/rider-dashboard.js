function formatRiderMoney(value) { return Number(value || 0).toFixed(1); }

const rider =
JSON.parse(
  localStorage.getItem("rider")
);

const token =
localStorage.getItem(
  "riderToken"
);

window.addEventListener(
  "pageshow",
  () => {

    const currentToken =
      localStorage.getItem(
        "riderToken"
      );

    const currentRider =
      localStorage.getItem(
        "rider"
      );

    if (
      !currentToken ||
      !currentRider
    ) {
      window.location.replace(
        "rider-login.html"
      );
    }

  }
);

if (!rider || !token) {

  window.location.replace(
  "rider-login.html"
);

}

if (
  rider &&
  rider.isApproved === false
) {

  alert(
    "Your rider account is awaiting admin approval."
  );

  localStorage.removeItem("rider");
  localStorage.removeItem("riderToken");

  window.location.replace(
  "rider-login.html"
);

}

// ==============================
// LOAD RIDER EARNINGS
// ==============================

async function loadRiderEarnings() {

  try {

    const res =
      await fetch(
        `https://mieza.onrender.com/api/rider-orders/earnings/${rider._id}`, {headers:{Authorization:"Bearer "+localStorage.getItem("riderToken")}}
      );
    if(!res.ok) throw Error("Unable to load earnings");

    const data =
      await res.json();

    document.getElementById(
      "riderTodayEarnings"
    ).textContent =
      `₵${formatRiderMoney(data.todayEarnings || 0)}`;

    document.getElementById(
      "riderWeekEarnings"
    ).textContent =
      `₵${formatRiderMoney(data.weekEarnings || 0)}`;

    document.getElementById(
      "riderMonthEarnings"
    ).textContent =
      `₵${formatRiderMoney(data.monthEarnings || 0)}`;

    document.getElementById(
  "riderPendingSettlement"
).textContent =
  `₵${Number(data.commissionOwed || 0).toFixed(1)}`;

document.getElementById(
  "riderTotalPaidOut"
).textContent =
  `₵${Number(data.commissionPaid || 0).toFixed(1)}`;

document.getElementById(
  "riderMiezaCommission"
).textContent =
  `₵${Number(data.totalCommissionAccrued || 0).toFixed(1)}`;

  } catch (err) {

    console.log(err);

  }

}

// ==============================
// AVAILABLE ORDERS
// ==============================

async function loadOrders() {

  try {

    const res =
      await fetch(
        "https://mieza.onrender.com/api/rider-orders/available",{headers:{Authorization:"Bearer "+token}}
      );

    const orders =
      await res.json();
    if(!res.ok || !Array.isArray(orders)) throw Error("Unable to load deliveries");
    renderRiderNotices(orders);

    const container =
      document.getElementById(
        "ordersContainer"
      );

    container.innerHTML = "";

    if (!orders.length) {

      container.innerHTML =
        "<p>No deliveries available</p>";

      return;

    }

    orders.forEach(order => {

      container.innerHTML += `

<div class="order-card" id="rider-order-${order._id}">

<h3>
Order #${order._id.slice(-6)}
</h3>
<div style="background:#e8f6ef;color:#152b24;padding:10px;border-radius:8px;margin:8px 0"><strong>Order placed:</strong> ${order.createdAt ? new Date(order.createdAt).toLocaleString("en-GB", {timeZone:"Africa/Accra"}) : "Unavailable"}${order.readyForPickupAt ? `<br><strong>Ready for pickup:</strong> ${new Date(order.readyForPickupAt).toLocaleString("en-GB", {timeZone:"Africa/Accra"})}` : ""}</div>

<p>Customer details are available after accepting the delivery.</p>

<p>
<strong>Distance:</strong>
${order.distanceKm || 0} km
</p>

<p>
<strong>Delivery Fee:</strong>
₵${order.deliveryFee || 0}
</p>

<p>
<strong>Mieza Commission:</strong>
₵${formatRiderMoney(order.deliveryCommission || 0)}
</p>

<p>
<strong>Your Earnings:</strong>
₵${formatRiderMoney(order.riderEarnings || 0)}
</p>



<p>
<strong>Vendor:</strong>
${riderEscape(order.shopId?.shopName || "Vendor")}
</p>

<p>
<strong>Vendor Phone:</strong>
<a href="tel:${riderEscape(order.shopId?.phone || "")}">
${riderEscape(order.shopId?.phone || "Not available")}
</a>
</p>

<button
onclick="acceptOrder('${order._id}')"
>
Accept Delivery
</button>

</div>

`;

    });

  } catch (err) {

    console.log(err);

  }

}

// ==============================
// ACCEPT ORDER
// ==============================

let accepting = false;
async function acceptOrder(orderId) {
 if(accepting)return; accepting=true;

  try {

    const res =
      await fetch(
        `https://mieza.onrender.com/api/rider-orders/accept/${orderId}`,
        {
          method: "PUT",

          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          }
        }
      );

    const data =
      await res.json();

    if (!res.ok) {
      alert(data.message || "Failed to accept delivery");
      return;
    }

    window.location.href = `rider-delivery.html?orderId=${encodeURIComponent(orderId)}`;

  } catch (err) {

    console.log(err);

    alert("Server error");

  } finally { accepting=false; }

}

// ==============================
// MY ORDERS
// ==============================

async function loadMyOrders() {

  try {


    const savedPins = {};

document
  .querySelectorAll(
    ".delivery-pin-box input"
  )
  .forEach(input => {

    const orderId =
      input.id.replace("pin-", "");

    savedPins[orderId] =
      input.value;

  });

    const res =
      await fetch(
        `https://mieza.onrender.com/api/rider-orders/my-orders/${rider._id}`,{headers:{Authorization:"Bearer "+token}}
      );

    const orders =
      await res.json();

    const container =
      document.getElementById(
        "myOrdersContainer"
      );

    container.innerHTML = "";

    if (!orders.length) {

      container.innerHTML =
        "<p>No assigned deliveries</p>";

      return;

    }

    orders.forEach(order => {

      container.innerHTML += `

<div class="order-card" data-delivery-status="${order.status}">

<h3>
Order #${order._id.slice(-6)}
</h3>
<div style="background:#e8f6ef;color:#152b24;padding:10px;border-radius:8px;margin:8px 0"><strong>Order placed:</strong> ${order.createdAt ? new Date(order.createdAt).toLocaleString("en-GB", {timeZone:"Africa/Accra"}) : "Unavailable"}${order.readyForPickupAt ? `<br><strong>Ready for pickup:</strong> ${new Date(order.readyForPickupAt).toLocaleString("en-GB", {timeZone:"Africa/Accra"})}` : ""}</div>

<p>
<strong>Customer:</strong>
${riderEscape(order.customerName)}
</p>

<p>
<strong>Status:</strong>
${order.status.replaceAll("_"," ")}
${order.paymentCollection?.recordedAt?`<p>Delivery fee recorded: GH₵${formatRiderMoney(order.paymentCollection.deliveryFeeAmount)}</p>`:""}
</p>
${order.payOnDelivery ? `<p><strong>Pay on delivery:</strong> Customer pays GH₵${formatRiderMoney(order.subtotal)} directly to vendor by MoMo. ${order.paymentStatus === "confirmed" ? "Payment confirmed." : "Wait for vendor confirmation before completing delivery."}</p>` : ""}

<p>
<strong>Distance:</strong>
${order.distanceKm || 0} km
</p>

<p>
<strong>Delivery Fee:</strong>
₵${order.deliveryFee || 0}
</p>

<p>
<strong>Mieza Commission:</strong>
₵${formatRiderMoney(order.deliveryCommission || 0)}
</p>

<p>
<strong>Your Earnings:</strong>
₵${formatRiderMoney(order.riderEarnings || 0)}
</p>

<p>
<strong>Customer Phone:</strong>
<a href="tel:${riderEscape(order.customerPhone)}">
${riderEscape(order.customerPhone)}
</a>
</p>

<p>
<strong>Vendor:</strong>
${riderEscape(order.shopId?.shopName || "Vendor")}
</p>

<p>
<strong>Vendor Phone:</strong>
<a href="tel:${riderEscape(order.shopId?.phone || "")}">
${riderEscape(order.shopId?.phone || "Not available")}
</a>
</p>

${
  order.status === "assigned_to_rider"
    ? `
      <button
        onclick="startDelivery('${order._id}')"
      >
        Open delivery
      </button>
    `
    : ""
}

${
  ["out_for_delivery","returning_to_vendor"].includes(order.status)
    ? `
      <button onclick="startDelivery('${order._id}')">${order.status==="returning_to_vendor"?"Open return journey":"Continue delivery"}</button>
    `
    : ""
}

${
  order.status === "delivered"
    ? `
      <p class="delivery-completed-label">
        ✅ Delivery completed
      </p>
    `
    : ""
}

</div>

`;

    });

    applyRiderTab();
    Object.entries(savedPins)
  .forEach(([orderId, pin]) => {

    const input =
      document.getElementById(
        `pin-${orderId}`
      );

    if (input) {
      input.value = pin;
    }

  });

  } catch (err) {

    console.log(err);

  }

}

// ==============================
// START DELIVERY
// ==============================

function startDelivery(orderId) { window.location.href = `rider-delivery.html?orderId=${encodeURIComponent(orderId)}`; }

// COMPLETE DELIVERY
// ==============================

async function completeDelivery(orderId) {

  try {

    const pinInput =
      document.getElementById(
        `pin-${orderId}`
      );

    const deliveryPin =
      pinInput?.value.trim();

    if (!deliveryPin) {
      alert(
        "Please enter the delivery PIN from the customer."
      );
      return;
    }

    const res =
      await fetch(
        `https://mieza.onrender.com/api/rider-orders/complete/${orderId}`,
        {
          method: "PUT",

          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },

          body: JSON.stringify({
            deliveryPin
          })
        }
      );

    const data =
      await res.json();

    if (!res.ok) {
      alert(
        data.message ||
        "Failed to complete delivery"
      );
      return;
    }

    alert(
      data.message ||
      "Delivery completed successfully"
    );

    loadMyOrders();
    loadRiderEarnings();

  } catch (err) {

    console.log(err);

    alert("Server error");

  }

}

// ==============================
// LOGOUT
// ==============================

function logout() {
  localStorage.removeItem(
    "riderToken"
  );

  localStorage.removeItem(
    "rider"
  );

  window.location.replace(
    "rider-login.html"
  );
}

// ==============================
// INIT
// ==============================

let riderTab = new URLSearchParams(location.search).get("tab") === "active" ? "active" : "available";
function applyRiderTab(){document.getElementById("availablePanel").hidden=riderTab!=="available";document.getElementById("activePanel").hidden=!["active","history"].includes(riderTab);document.querySelector(".rider-earnings-grid").hidden=riderTab!=="earnings";document.querySelector(".rider-grid").hidden=riderTab==="earnings";document.querySelectorAll("[data-delivery-status]").forEach(el=>el.hidden=riderTab==="history"?!["delivered","cancelled","returned_to_vendor","delivery_failed"].includes(el.dataset.deliveryStatus):["delivered","cancelled","returned_to_vendor","delivery_failed"].includes(el.dataset.deliveryStatus));document.querySelectorAll("[data-ride-tab]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.rideTab===riderTab)));}
document.querySelectorAll("[data-ride-tab]").forEach(el=>el.onclick=()=>{riderTab=el.dataset.rideTab;applyRiderTab()});applyRiderTab();
loadRiderEarnings();

loadOrders();

loadMyOrders();

setInterval(() => {

  loadOrders();
  loadRiderEarnings();

  const activeElement =
    document.activeElement;

  const riderTypingPin =
    activeElement &&
    activeElement.matches(
      ".delivery-pin-box input"
    );

  if (!riderTypingPin) {
    loadMyOrders();
  }

}, 15000);
function renderRiderNotices(orders){const box=document.getElementById("riderNoticeList");if(!box||!rider)return;const store=MiezaNotice.store("rider:"+rider._id);const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));const visible=orders.filter(o=>!store.has(o._id));const scroll=box.scrollTop;box.replaceChildren();document.getElementById("riderNoticeCount").textContent=visible.length;for(const o of visible){const dismiss=()=>{store.dismiss(o._id);renderRiderNotices(orders)};MiezaNotice.row(box,`<strong>Delivery available</strong><span>Pickup: ${e(o.shopId?.shopName||o.vendorName||"Vendor")}</span><span>${e(o.customerName)} · ${e((o.items||[]).map(i=>`${i.quantity} × ${i.name}`).join(", "))}</span><span>Delivery fee: GH₵${Number(o.deliveryFee||0).toFixed(2)}</span><small>${e(new Date(o.readyForPickupAt||o.createdAt).toLocaleString("en-GB",{timeZone:"Africa/Accra"}))}</small>`,()=>{const target=document.getElementById("rider-order-"+o._id);if(!target)return;riderTab="available";applyRiderTab();box.hidden=true;document.getElementById("riderNoticeToggle").setAttribute("aria-expanded","false");target.scrollIntoView({behavior:"smooth",block:"center"});target.classList.add("notice-target");setTimeout(()=>target.classList.remove("notice-target"),3000);dismiss()},dismiss)}if(!visible.length)box.textContent="No new delivery notifications";box.scrollTop=scroll;}
document.getElementById("riderNoticeToggle")?.addEventListener("click",()=>{const box=document.getElementById("riderNoticeList");box.hidden=!box.hidden;document.getElementById("riderNoticeToggle").setAttribute("aria-expanded",String(!box.hidden));});

function riderEscape(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
