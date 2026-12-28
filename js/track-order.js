const API_URL =
  "https://mieza.onrender.com/api";

let map;
let riderMarker;
let shopMarker;
let customerMarker;
let trackingInterval;
let currentOrderId = null;

// ======================================
// LOAD MAPBOX TOKEN
// ======================================

async function loadMapboxToken() {

  try {

    const res =
      await fetch(
        `${API_URL}/config/mapbox`
      );

    const data =
      await res.json();

    if (!res.ok || !data.token) {
      throw new Error(
        data.message ||
        "Map token unavailable"
      );
    }

    mapboxgl.accessToken =
      data.token;

    return true;

  } catch (err) {

    console.log(
      "Mapbox token error:",
      err
    );

    return false;

  }

}

// ======================================
// TRACK ORDER
// ======================================

let generation = 0;
let busy = false;
let mapReady;
const terminal = d => ['delivered','cancelled','returned_to_vendor','delivery_failed'].includes(d.status);
async function fetchJson(url,id) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try { const res = await fetch(url, {signal:controller.signal,headers:MiezaOrderAccess.header(id)}); const data = await res.json(); if (!res.ok) {const e=new Error(res.status===403?'Verify your order to continue.':res.status===404?'Order not found. Check your order ID.':'Unable to retrieve order. Please try again.');e.status=res.status;throw e;} return data; } finally { clearTimeout(timeout); }
}
function prepareMap() {
  if (!mapReady) mapReady = (async () => {
    if (!window.mapboxgl) await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.js';script.onload=resolve;script.onerror=()=>{script.remove();reject(new Error('Map unavailable'));};document.head.appendChild(script);});
    return loadMapboxToken();
  })().catch(()=>false).then(ok=>{if(!ok) mapReady=null;return ok;});
  return mapReady;
}
async function trackOrder() {
  const btn=document.getElementById('trackBtn'), input=document.getElementById('orderId'), feedback=document.getElementById('trackingFeedback');
  const id=input.value.trim(); if(busy || !id) return;
  const panel=document.getElementById('orderAccessPanel');panel.hidden=true;panel.replaceChildren();
  if(!MiezaOrderAccess.validId(id)){feedback.textContent='Enter a valid order ID.';return;}
  busy=true; btn.disabled=true; btn.textContent='Tracking…'; feedback.textContent='Retrieving your order…';
  const run=++generation; clearTimeout(trackingInterval); currentOrderId=null;
  document.getElementById('trackingResult').replaceChildren(); document.querySelector('.track-map-card').hidden=true;
  if(map){map.remove();map=null;riderMarker=shopMarker=customerMarker=null;}
  if(!MiezaOrderAccess.get(id)){busy=false;btn.disabled=false;btn.textContent='Track Order';feedback.textContent='Verify the phone used for this order.';MiezaOrderAccess.show(id,panel,()=>{if(input.value.trim()===id)trackOrder();});return;}
  try { const data=await fetchJson(`${API_URL}/tracking/${encodeURIComponent(id)}`,id); currentOrderId=id; renderTrackingResult(data,id); feedback.textContent='Order found.'; if(!terminal(data)) scheduleRefresh(id,run); }
  catch(err){if(err.status===403){MiezaOrderAccess.forget(id);MiezaOrderAccess.show(id,panel,()=>{if(input.value.trim()===id)trackOrder();});}feedback.textContent=err.name==='AbortError'?'The server is taking longer than expected. Please try again.':err.message;}
  finally {busy=false;btn.disabled=false;btn.textContent='Track Order';}
}
function scheduleRefresh(id,run){
  async function tick(){
    if(run!==generation)return;
    try { const data=await fetchJson(`${API_URL}/tracking/${encodeURIComponent(id)}`,id); if(run!==generation)return; renderTrackingResult(data,id); if(terminal(data)){document.querySelector('.track-map-card').hidden=true;return;} } catch(e){if(e.status===403){MiezaOrderAccess.forget(id);trackOrder();return;}console.warn('Status refresh failed',e);}
    if(run!==generation)return;
    if(await prepareMap() && run===generation) await updateLiveTracking(id,run);
    if(run===generation) trackingInterval=setTimeout(tick,10000);
  }
  trackingInterval=setTimeout(tick,0);
}
document.getElementById('trackingForm').addEventListener('submit',e=>{e.preventDefault();trackOrder();});
const params=new URLSearchParams(location.search);const initialId=params.get('orderId')||params.get('id');if(initialId){document.getElementById('orderId').value=initialId;trackOrder();}

// ======================================
// RENDER TRACKING RESULT
// ======================================

function renderTrackingResult(
  data,
  orderId
) {

  const container =
    document.getElementById(
      "trackingResult"
    );

  const notifications =
    Array.isArray(
      data.notifications
    )
      ? data.notifications
      : [];

  const readableStatus =
    String(
      data.status || "pending"
    )
      .replaceAll("_", " ")
      .toUpperCase();

  const stages=[['pending','Order received'],['processing','Preparing your order'],['ready_for_pickup','Ready for pickup'],['assigned_to_rider','Rider assigned'],['out_for_delivery','On the way'],['delivered','Delivered']];
  const stage=stages.findIndex(([key])=>key===data.status); const active=data.status==='awaiting_vendor_confirmation'?0:stage;
  const money=v=>`GH₵${Number(v).toFixed(2)}`;
  container.innerHTML = `

    <div class="tracking-card">

      <h2>
        Status:
        ${escapeHtml(readableStatus)}
      </h2>

      <p>Order ID: ${escapeHtml(orderId)}${data.createdAt?' · '+escapeHtml(new Date(data.createdAt).toLocaleString()):''}</p>
      ${['cancelled','returning_to_vendor','returned_to_vendor','delivery_failed'].includes(data.status)?'<p>Contact Mieza support for assistance with this order.</p>':`<ol class="track-steps">${stages.map(([key,label],i)=>`<li class="${i<=active?'done':''} ${i===active?'current':''}">${i<active?'✓ ':''}${label}</li>`).join('')}</ol>`}
      ${Array.isArray(data.items)?`<h3>Order summary</h3>${data.items.map(item=>`<div class="track-money"><span>${escapeHtml(item.quantity)} × ${escapeHtml(item.name)}</span><span>${money(item.price*item.quantity)}</span></div>`).join('')}`:''}
      ${data.subtotal!=null?`<div class="track-money"><span>Products</span><span>${money(data.subtotal)}</span></div>`:''}
      ${data.deliveryFee!=null?`<div class="track-money"><span>Delivery fee</span><span>${money(data.deliveryFee)}</span></div>`:''}
      ${data.total!=null?`<div class="track-money track-total"><span>Total payable</span><span>${money(data.total)}</span></div>`:''}
      <p><strong>Payment method:</strong> ${data.payOnDelivery?'Pay on Delivery':'Pay Now'}</p>
      ${data.payOnDelivery && !['cancelled','returning_to_vendor','returned_to_vendor','delivery_failed'].includes(data.status) ? `<p><strong>Pay on delivery:</strong> ${data.paymentStatus === 'confirmed' ? 'Vendor payment confirmed.' : `Pay GH₵${Number(data.subtotal).toFixed(2)} to the vendor when the rider arrives. ${escapeHtml(data.vendorPayment?.network || '')} ${escapeHtml(data.vendorPayment?.number || '')} (${escapeHtml(data.vendorPayment?.name || '')}). Wait for vendor confirmation.`}</p>` : ''}
      <h3>
        Notifications
      </h3>

      <div>

        ${
          notifications.length
            ? notifications
                .map(notification => `

                  <div class="tracking-item">

                    <p>
                      ${escapeHtml(
                        notification.message
                      )}
                    </p>

                    <small>
                      ${
                        notification.createdAt
                          ? new Date(
                              notification.createdAt
                            ).toLocaleString()
                          : ""
                      }
                    </small>

                  </div>

                `)
                .join("")
            : `
                <div class="tracking-item">
                  <p>
                    No order updates available yet.
                  </p>
                </div>
              `
        }

      </div>

      ${
        data.status === "delivered"
          ? `
              <div class="tracking-review-box">

                <h3>
                  How was your experience?
                </h3>

                <p>
                  Rate the vendor and rider to help Mieza improve.
                </p>

                <a
                  href="review.html?orderId=${encodeURIComponent(orderId)}"
                  class="review-order-btn"
                >
                  Rate Your Order
                </a>

              </div>
            `
          : ""
      }

      ${
        data.status === "cancelled"
          ? `
              <div class="tracking-cancelled-box">
                <strong>
                  This order has been cancelled.
                </strong>
              </div>
            `
          : ""
      }

    </div>

  `;

}

// ======================================
// LIVE TRACKING
// ======================================

async function updateLiveTracking(
  orderId, run
) {

  try {
    const data = await fetchJson(`${API_URL}/orders/tracking/live/${encodeURIComponent(orderId)}`,orderId);
    if(run!==generation)return;

    if (terminal(data)||data.status==='returning_to_vendor'){document.querySelector('.track-map-card').hidden=true;return;}
    if(data.riderLatitude == null || data.riderLongitude == null) return;
    const riderLat =
      Number(
        data.riderLatitude
      );

    const riderLng =
      Number(
        data.riderLongitude
      );

    if (
      !Number.isFinite(riderLat) ||
      !Number.isFinite(riderLng)
    ) {

      return;

    }

    document.querySelector(".track-map-card").hidden=false;
    updateMap(
      data,
      riderLat,
      riderLng
    );

  } catch (err) {

    console.log(
      "Live tracking error:",
      err
    );

  }

}

// ======================================
// REFRESH STATUS AFTER DELIVERY
// ======================================

async function refreshTrackingDetails(
  orderId
) {

  try {

    const res =
      await fetch(
        `${API_URL}/tracking/${orderId}`, {headers:MiezaOrderAccess.header(orderId)}
      );

    const data =
      await res.json();

    if (!res.ok) return;

    renderTrackingResult(
      data,
      orderId
    );

  } catch (err) {

    console.log(
      "Tracking refresh failed:",
      err
    );

  }

}

// ======================================
// CREATE OR UPDATE MAP
// ======================================

function updateMap(
  data,
  riderLat,
  riderLng
) {

  const mapContainer =
    document.getElementById(
      "map"
    );

  if (!mapContainer) return;

  if (!map) {

    map =
      new mapboxgl.Map({

        container:
          "map",

        style:
          "mapbox://styles/mapbox/streets-v12",

        center: [
          riderLng,
          riderLat
        ],

        zoom:
          14

      });

    const shopLat =
      Number(
        data.shopLatitude
      );

    const shopLng =
      Number(
        data.shopLongitude
      );

    if (
      Number.isFinite(shopLat) &&
      Number.isFinite(shopLng)
    ) {

      shopMarker =
        new mapboxgl.Marker({
          color: "green"
        })
          .setLngLat([
            shopLng,
            shopLat
          ])
          .addTo(map);

    }

    const customerLat =
      Number(
        data.customerLatitude
      );

    const customerLng =
      Number(
        data.customerLongitude
      );

    if (
      Number.isFinite(
        customerLat
      ) &&
      Number.isFinite(
        customerLng
      )
    ) {

      customerMarker =
        new mapboxgl.Marker({
          color: "blue"
        })
          .setLngLat([
            customerLng,
            customerLat
          ])
          .addTo(map);

    }

    riderMarker =
      new mapboxgl.Marker({
        color: "red"
      })
        .setLngLat([
          riderLng,
          riderLat
        ])
        .addTo(map);

  } else {

    if (riderMarker) {

      riderMarker.setLngLat([
        riderLng,
        riderLat
      ]);

    }

    map.flyTo({

      center: [
        riderLng,
        riderLat
      ],

      zoom:
        15,

      speed:
        0.8

    });

  }

}

// ======================================
// HTML SAFETY
// ======================================

function escapeHtml(
  value
) {

  return String(
    value ?? ""
  )
    .replaceAll(
      "&",
      "&amp;"
    )
    .replaceAll(
      "<",
      "&lt;"
    )
    .replaceAll(
      ">",
      "&gt;"
    )
    .replaceAll(
      '"',
      "&quot;"
    )
    .replaceAll(
      "'",
      "&#039;"
    );

}