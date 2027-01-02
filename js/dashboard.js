function formatVendorMoney(value) { return Number(value || 0).toFixed(1); }

function vendorEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function vendorLabel(value) { return vendorEscape(String(value || "pending").replace(/_/g, " ").replace(/^./, c => c.toUpperCase())); }
function vendorMoney(value) { return "GH₵" + Number(value || 0).toFixed(2); }

const token =
  localStorage.getItem("shopToken");

const shop =
  JSON.parse(
    localStorage.getItem("shop")
  );

  let currentShopProducts = [];
  let allShopOrders = [];

  window.addEventListener(
  "pageshow",
  () => {

    const currentToken =
      localStorage.getItem(
        "shopToken"
      );

    const currentShop =
      localStorage.getItem(
        "shop"
      );

    if (
      !currentToken ||
      !currentShop
    ) {
      window.location.replace(
        "shop-login.html"
      );
    }

  }
);

// NOT LOGGED IN
if (!token || !shop) {

  window.location.replace(
  "shop-login.html"
);
}

// DISPLAY SHOP NAME
document.getElementById(
  "shopName"
).textContent = shop.shopName;

// ==========================
// LOAD NOTIFICATIONS
// ==========================

async function loadNotifications() {

  try {

    const res = await fetch(
      "https://mieza.onrender.com/api/notifications/shop",
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    const notifications =
      await res.json();

    const dropdown =
      document.getElementById(
        "notificationDropdown"
      );

    const badge =
      document.getElementById(
        "notificationCount"
      );

    if (!res.ok || !Array.isArray(notifications)) throw new Error("Unable to load notifications");
    dropdown.innerHTML = "";

    badge.textContent =
      notifications.length;

    if (!notifications.length) {

      dropdown.innerHTML =
        "<p>No notifications</p>";

      return;
    }

    notifications.forEach(n => {
      const order = n.orderSummary;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "notification-item vendor-notification";
      button.innerHTML = `<strong>${vendorEscape(n.title || "New notification")}</strong>
        ${order ? `<span>Customer: ${vendorEscape(order.customerName)}</span>
          <span>${(order.items || []).slice(0, 3).map(item => `${vendorEscape(item.quantity)} × ${vendorEscape(item.name)}`).join("<br>")}${order.items?.length > 3 ? `<br>+ ${order.items.length - 3} more products` : ""}</span>
          <strong>${vendorMoney(order.subtotal)}</strong><span>${order.payOnDelivery ? "Pay on Delivery" : "Pay Now"}</span>` : `<span>${vendorEscape(n.message)}</span>`}
        <small>${formatMiezaOrderDate(order?.createdAt || n.createdAt)} · ${formatMiezaOrderTime(order?.createdAt || n.createdAt)}</small>
        ${n.orderId ? '<span class="vendor-notification-link">View order →</span>' : ''}`;
      button.addEventListener("click", () => openNotification(n._id, n.orderId || ""));
      const row = document.createElement("div"); row.className="notice-row";
      const dismiss = async()=>{try{const r=await fetch(`https://mieza.onrender.com/api/notifications/${n._id}/read`,{method:"PUT",headers:{Authorization:`Bearer ${token}`}});if(!r.ok)throw Error("Unable to dismiss");await loadNotifications();}catch(e){alert(e.message)}};
      const close=document.createElement("button");close.type="button";close.className="notice-dismiss";close.textContent="×";close.setAttribute("aria-label","Dismiss notification");close.onclick=dismiss;row.append(button,close);MiezaNotice.swipe(row,dismiss);dropdown.append(row);
    });

  } catch (err) {

    console.log(err);

  }

}

// ==========================
// TOGGLE NOTIFICATIONS
// ==========================

function setVendorNotifications(open) {
  const dropdown = document.getElementById("notificationDropdown");
  dropdown.style.display = open ? "block" : "none";
  document.getElementById("notificationBtn").setAttribute("aria-expanded", String(open));
}
function toggleNotifications() {
  setVendorNotifications(document.getElementById("notificationDropdown").style.display !== "block");
}
document.addEventListener("click", event => {
  if (!event.target.closest(".notification-wrapper")) setVendorNotifications(false);
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape") setVendorNotifications(false);
});

// ==========================
// ADD PRODUCT
// ==========================
async function addProduct() {

  const nameInput =
    document.getElementById(
      "productName"
    );

  const priceInput =
    document.getElementById(
      "productPrice"
    );

  const descriptionInput =
    document.getElementById(
      "productDescription"
    );

  const categoryInput =
    document.getElementById("productCategory");

  const subcategoryInput =
    document.getElementById("productSubcategory");

  const imageInput =
    document.getElementById(
      "productImage"
    );

  const uploadBtn =
    document.getElementById(
      "uploadProductBtn"
    );

  const name =
    nameInput.value.trim();

  const price =
    priceInput.value.trim();

  const description =
    descriptionInput.value.trim();

  const category =
    categoryInput?.value || "";

  const subcategory =
    subcategoryInput?.value.trim() || "";

  const images =
    Array.from(
      imageInput.files || []
    );

  if (!name || !price || !category) {

    alert(
      "Please enter the product name, price and select a category."
    );

    return;
  }

  if (
    !Number.isFinite(
      Number(price)
    ) ||
    Number(price) <= 0
  ) {

    alert(
      "Product price must be greater than zero."
    );

    return;
  }

  if (images.length > 8) {

    alert(
      "You can upload a maximum of 8 product images."
    );

    return;
  }

  if (uploadBtn?.disabled) {
    return;
  }

  uploadBtn.disabled = true;

  uploadBtn.textContent =
    "Uploading Product...";

  const formData =
    new FormData();

  formData.append(
    "name",
    name
  );

  formData.append(
    "price",
    price
  );

  formData.append(
    "description",
    description
  );

  formData.append("nonReturnable",String(document.getElementById("nonReturnable").checked));
  formData.append("payOnDeliveryEnabled",String(document.getElementById("payOnDeliveryEnabled").checked));
  formData.append("customPriceEnabled", String(document.getElementById("customPriceEnabled").checked));
  formData.append("brand",document.getElementById("productBrand").value.trim());
  formData.append("gtin",document.getElementById("productGtin").value.trim());
  formData.append("category", category);
  formData.append("subcategory", subcategory);

  images.forEach(image => {

    formData.append(
      "images",
      image
    );

  });

  try {

    const res =
      await fetch(
        "https://mieza.onrender.com/api/shops/products",
        {
          method: "POST",

          headers: {
            Authorization:
              `Bearer ${token}`
          },

          body:
            formData
        }
      );

    const data =
      await res.json();

    if (!res.ok) {

      alert(
        data.message ||
        "Product upload failed"
      );

      return;
    }

    alert(
      "Product uploaded successfully."
    );

    nameInput.value = "";
    priceInput.value = "";
    document.getElementById("customPriceEnabled").checked = false;
    document.getElementById("nonReturnable").checked=true;document.getElementById("payOnDeliveryEnabled").checked=false;syncVendorPod();
    descriptionInput.value = "";
    document.getElementById("productBrand").value="";
    document.getElementById("productGtin").value="";
    if (categoryInput) categoryInput.value = "";
    if (subcategoryInput) subcategoryInput.value = "";
    imageInput.value = "";

    await loadProducts();

    if (vendorTab === "products") toggleVendorAdd(false);

  } catch (err) {

    console.log(
      "Product upload error:",
      err
    );

    alert(
      "Unable to upload product. Please try again."
    );

  } finally {

    uploadBtn.disabled = false;

    uploadBtn.textContent =
      "Upload Product";

  }

}

// ==========================
// LOAD PRODUCTS
// ==========================
async function loadProducts() {

  try {

    const res =
      await fetch(
        "https://mieza.onrender.com/api/shops/my-shop",
        {
          headers: {
            Authorization:
              `Bearer ${token}`
          }
        }
      );

    const currentShop =
      await res.json();

    if (!res.ok) {

      alert(
        currentShop.message ||
        "Unable to load products"
      );

      return;
    }

    currentShopProducts =
      Array.isArray(
        currentShop.products
      )
        ? currentShop.products
        : [];

    refreshVendorListingHints();
    const container =
      document.getElementById(
        "products"
      );

    container.innerHTML = "";

    if (
      currentShopProducts.length === 0
    ) {

      container.innerHTML =
        "<p>No products uploaded yet</p>";

      return;
    }

    currentShopProducts.forEach(
      product => {

        const productCard =
          document.createElement(
            "div"
          );

        productCard.className =
          "product-card";

        productCard.innerHTML = `

          <img
            src="${
              (
  Array.isArray(product.images) &&
  product.images.length
    ? product.images[0]
    : product.image
) ||
"images/default-product.png"
            }"
            class="product-image"
            alt="${escapeProductHtml(
              product.name
            )}"
          >

          <h4>
            ${escapeProductHtml(
              product.name
            )}
          </h4>

          <p>
            ₵${Number(
              product.price || 0
            ).toFixed(1)}
          </p>

          <p>
            ${escapeProductHtml(
              product.description ||
              "No description"
            )}
          </p>

          <p class="vendor-product-category">
            Category: ${escapeProductHtml(product.category || "Other")}
            ${product.subcategory ? ` · ${escapeProductHtml(product.subcategory)}` : ""}
          </p>

          <p>${product.customPriceEnabled ? "Flexible price enabled" : "Fixed price"}</p>
          <button type="button" class="flex-price-toggle" data-id="${product._id}" data-enable="${!product.customPriceEnabled}">${product.customPriceEnabled ? "Disable flexible price" : "Enable flexible price"}</button>
          <p><strong>${product.payOnDeliveryEnabled===true&&product.nonReturnable===false?"Pay on Delivery allowed":"Advance payment required"}</strong></p>
          <p>${product.inStock === false ? "Out of stock" : "Available"}</p>
          <button type="button" class="stock-toggle" data-id="${product._id}" data-stock="${product.inStock === false}">${product.inStock === false ? "Mark available" : "Mark out of stock"}</button>
          <div class="product-actions">

            <button
              type="button"
              class="edit-product-btn"
              data-product-id="${product._id}"
            >
              Edit
            </button>

            <button
              type="button"
              class="delete-product-btn"
              data-product-id="${product._id}"
            >
              Delete
            </button>

          </div>

        `;

        container.appendChild(
          productCard
        );

      }
    );
    filterVendorProducts();

  } catch (err) {

    console.log(
      "Product loading error:",
      err
    );

    alert(
      "Unable to load products."
    );

  }

}

document.addEventListener(
  "click",
  event => {

    const editButton =
      event.target.closest(
        ".edit-product-btn"
      );

    if (editButton) {

      editProduct(
        editButton.dataset.productId
      );

      return;

    }

    const deleteButton =
      event.target.closest(
        ".delete-product-btn"
      );

    if (deleteButton) {

      deleteProduct(
        deleteButton.dataset.productId
      );

    }

  }
);


async function deleteProduct(productId) {

  const confirmDelete =
    confirm("Delete this product?");

  if (!confirmDelete) return;

  try {

    const res = await fetch(
      `https://mieza.onrender.com/api/shops/products/${productId}`,
      {
        method: "DELETE",

        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    const data = await res.json();

    if (!res.ok) {
      alert(data.message);
      return;
    }

    alert("✅ Product deleted");

    loadProducts();

  } catch (err) {

    console.log(err);

    alert("Delete failed");
  }
}


let vendorTab = "orders", vendorEditingId = null, vendorPreviewUrls = [];
function selectVendorTab(tab) {
  vendorTab = tab;
  document.querySelectorAll('[data-vendor-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.vendorTab===tab)));
  document.querySelectorAll('[data-vendor-panel]').forEach(p=>p.hidden=p.dataset.vendorPanel!==tab || p.id==='vendorAddProduct');
  window.scrollTo({top:0,behavior:'auto'});
}
function toggleVendorAdd(open) {
  document.getElementById('vendorAddProduct').hidden=!open;
  document.querySelector('.products-list').hidden=open;
  if(open) { refreshVendorListingHints(); document.getElementById('productName').focus(); }
}
document.querySelectorAll('[data-vendor-tab]').forEach(b=>b.addEventListener('click',()=>selectVendorTab(b.dataset.vendorTab)));
function filterVendorProducts(){const q=document.getElementById('vendorProductSearch').value.trim().toLowerCase();document.querySelectorAll('#products .product-card').forEach(c=>c.hidden=!c.textContent.toLowerCase().includes(q));}
document.getElementById('vendorProductSearch').addEventListener('input',filterVendorProducts);
const editor = document.getElementById('vendorEditor');
const editField = key=>document.getElementById('vendorEdit'+key);
function refreshVendorListingHints(){
  const quality=window.MiezaListingQuality;
  if(!quality)return;
  quality.show(document.getElementById('vendorAddListingHint'),currentShopProducts,{
    name:document.getElementById('productName')?.value,description:document.getElementById('productDescription')?.value
  });
  quality.show(editField('ListingHint'),currentShopProducts,{
    name:editField('Name')?.value,description:editField('Description')?.value,editingId:vendorEditingId
  });
}
for(const id of ['productName','productDescription','vendorEditName','vendorEditDescription']){
  document.getElementById(id)?.addEventListener('input',refreshVendorListingHints);
}
function previewVendorImages(urls){const box=editField('Images');box.replaceChildren();urls.forEach(url=>{const img=document.createElement('img');img.src=url;img.alt='Product image preview';box.append(img);});}
function releaseVendorPreviews(){vendorPreviewUrls.forEach(u=>URL.revokeObjectURL(u));vendorPreviewUrls=[];}
function editProduct(productId){
 const product=currentShopProducts.find(p=>String(p._id)===String(productId));if(!product)return alert('Product not found.');
 vendorEditingId=productId;editField('Form').reset();editField('Message').textContent='';
 editField('Category').replaceChildren(...Array.from(document.getElementById('productCategory').options,o=>o.cloneNode(true)));
 for(const [key,value] of Object.entries({Name:product.name,Price:product.price,Category:product.category||'Other',Subcategory:product.subcategory,Description:product.description,Brand:product.brand,Gtin:product.gtin}))editField(key).value=value??'';
 if(!editField('Category').value)editField('Category').value='Other';
 editField('NonReturnable').checked=product.nonReturnable!==false;editField('Pod').checked=product.payOnDeliveryEnabled===true;syncVendorPod();editField('Stock').checked=product.inStock!==false;editField('Flexible').checked=!!product.customPriceEnabled;
 previewVendorImages(product.images?.length?product.images:product.image?[product.image]:[]);refreshVendorListingHints();editor.showModal();
}
editField('Close').onclick=()=>editor.close();editor.addEventListener('cancel',e=>{if(editField('Save').disabled)e.preventDefault();});editor.addEventListener('close',releaseVendorPreviews);
function refreshVendorPreview(){releaseVendorPreviews();const files=Array.from(editField('Files').files);const url=editField('Url').value.trim();const product=currentShopProducts.find(p=>String(p._id)===String(vendorEditingId));if(files.length){vendorPreviewUrls=files.slice(0,8).map(f=>URL.createObjectURL(f));previewVendorImages(vendorPreviewUrls);}else if(/^https:\/\//i.test(url)){previewVendorImages([url]);}else{previewVendorImages(product?.images?.length?product.images:product?.image?[product.image]:[]);}}
editField('Files').addEventListener('change',()=>{if(editField('Files').files.length)editField('Url').value='';refreshVendorPreview();});editField('Url').addEventListener('input',()=>{if(editField('Url').value)editField('Files').value='';refreshVendorPreview();});
editField('Form').addEventListener('submit',async e=>{e.preventDefault();const save=editField('Save'),msg=editField('Message');if(save.disabled)return;const files=Array.from(editField('Files').files),url=editField('Url').value.trim();if(files.length>8||files.some(f=>f.size>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(f.type))){msg.textContent='Choose up to 8 JPG, PNG or WEBP images, each under 10 MB.';return;}if(url&&!/^https:\/\//i.test(url)){msg.textContent='Use an HTTPS image link.';return;}const body={name:editField('Name').value.trim(),price:Number(editField('Price').value),category:editField('Category').value,subcategory:editField('Subcategory').value.trim(),description:editField('Description').value.trim(),brand:editField('Brand').value.trim(),gtin:editField('Gtin').value.trim(),inStock:editField('Stock').checked,customPriceEnabled:editField('Flexible').checked,nonReturnable:editField('NonReturnable').checked,payOnDeliveryEnabled:editField('Pod').checked};if(!body.name){msg.textContent='Enter a product name.';return;}let headers={Authorization:`Bearer ${token}`},payload;if(files.length){payload=new FormData();Object.entries(body).forEach(([k,v])=>payload.append(k,String(v)));files.forEach(f=>payload.append('images',f));}else{if(url)body.imageUrl=url;headers['Content-Type']='application/json';payload=JSON.stringify(body);}save.disabled=true;editField('Close').disabled=true;save.textContent='Saving…';msg.textContent='';try{const r=await fetch(`https://mieza.onrender.com/api/shops/products/${encodeURIComponent(vendorEditingId)}`,{method:'PUT',headers,body:payload});const data=await r.json();if(!r.ok)throw Error(data.message||'Unable to save product');editor.close();await loadProducts();}catch(err){msg.textContent=err.message||'Unable to save. Try again.';}finally{save.disabled=false;editField('Close').disabled=false;save.textContent='Save changes';}});

// ==========================
// LOAD SHOP ORDERS
// ==========================

async function loadOrders() {

  try {

    const res = await fetch(
      "https://mieza.onrender.com/api/orders/shop",
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    const orders = await res.json();
    allShopOrders = Array.isArray(orders) ? orders : [];
    renderShopOrders();

  } catch (err) {

    console.log(err);
  }
}


function getMiezaOrderDate(order) {
  const value = order.createdAt || order.updatedAt;
  return value ? new Date(value) : null;
}

function formatMiezaOrderDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    day: "2-digit", month: "short", year: "numeric"
  }).format(date);
}

function formatMiezaOrderTime(value) {
  if (!value) return "Time unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    hour: "2-digit", minute: "2-digit", hour12: true
  }).format(date);
}

function isMiezaOrderOnDay(date, offsetDays = 0) {
  if (!date || Number.isNaN(date.getTime())) return false;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Accra", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const orderDay = `${values.year}-${values.month}-${values.day}`;
  const target = new Date();
  target.setDate(target.getDate() + offsetDays);
  const targetParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Accra", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(target);
  const targetValues = Object.fromEntries(targetParts.map(part => [part.type, part.value]));
  return orderDay === `${targetValues.year}-${targetValues.month}-${targetValues.day}`;
}

function filterShopOrders() {
  renderShopOrders();
}

function renderShopOrders() {
    const range = document.getElementById("vendorOrderDateFilter")?.value || "all";
    const now = Date.now();
    const filteredOrders = allShopOrders.filter(order => {
      const date = getMiezaOrderDate(order);
      if (range === "today") return isMiezaOrderOnDay(date, 0);
      if (range === "yesterday") return isMiezaOrderOnDay(date, -1);
      if (range === "7days") return date && now - date.getTime() <= 7 * 86400000 && date.getTime() <= now;
      if (range === "30days") return date && now - date.getTime() <= 30 * 86400000 && date.getTime() <= now;
      return true;
    });
    const orders = filteredOrders;

    const count = document.getElementById("vendorOrderCount");
    if (count) count.textContent = `Showing ${orders.length} of ${allShopOrders.length} orders`;

    const container =
      document.getElementById(
        "ordersContainer"
      );

    container.innerHTML = "";

    if (!orders.length) {

      container.innerHTML =
        "<p>No orders yet</p>";

      return;
    }

    orders.forEach(order => {

      container.innerHTML += `

        <div
          class="order-card"
          id="order-${order._id}"
        >

          <div class="vendor-order-heading"><h4>Order #${vendorEscape(order._id.slice(-6))}</h4><span class="vendor-order-status">${vendorLabel(order.status)}</span></div>
          <div class="order-created-at"><span>📅 ${formatMiezaOrderDate(order.createdAt)}</span><span>🕒 ${formatMiezaOrderTime(order.createdAt)}</span></div>
          <div class="vendor-order-customer"><small>Customer</small><strong>${vendorEscape(order.customerName)}</strong><span>Phone: ${vendorEscape(order.customerPhone)}</span></div>
          <h5 class="vendor-order-section-title">Ordered products</h5>
          <div class="order-products">

            ${(order.items || []).map(item => `

              <div class="order-product">

                <img
                  src="${vendorEscape(item.image)}"
                  alt="" loading="lazy" width="60"
                >

                <div>
                  <p>${vendorEscape(item.name)}</p>
                  <small>
                    Qty: ${vendorEscape(item.quantity)} × ${vendorMoney(item.price)} ${item.customPrice ? "(custom amount per portion)" : ""}
                  </small>
                </div>

              </div>

            `).join("")}

          </div>

          <div class="vendor-order-finances">
            <div><span>Product total</span><strong>${vendorMoney(order.subtotal)}</strong></div>
            <div><span>${order.status==="delivered"?"Mieza commission":"Estimated commission"}</span><span>${vendorMoney(order.status==="delivered"?order.commissionRevenue:0)}</span></div>
            <div class="vendor-net"><strong>${order.status==="delivered"?"Your net revenue":"Completed revenue"}</strong><strong>${vendorMoney(order.status==="delivered"?order.vendorRevenue:0)}</strong></div>
            <small>Commission: ${vendorLabel(order.vendorCommissionStatus)}</small>
          </div>
          ${order.failedDelivery?.reason? `<div class="vendor-order-payment"><strong>Unsuccessful delivery</strong><p>${vendorLabel(order.failedDelivery.reason)} — ${vendorEscape(order.failedDelivery.note)}</p><p>${order.failedDelivery.disposition?vendorEscape(order.failedDelivery.disposition):"Return / admin review pending"}</p>${order.status==="returning_to_vendor"&&order.failedDelivery.returnArrivedAt?`<button type="button" onclick="confirmVendorReturn('${order._id}')">Confirm order returned</button>`:""}</div>`:""}
          <div class="vendor-order-payment"><strong>${order.payOnDelivery ? "Pay on Delivery" : "Pay Now"}</strong><span>Payment: ${vendorLabel(order.paymentStatus || "awaiting_vendor_confirmation")}</span></div>
          <details class="vendor-order-references"><summary>Payment references</summary>${order.paymentReference? `<p>Customer transaction ID: ${vendorEscape(order.paymentReference)}</p>`:!order.payOnDelivery&&order.paymentMethod==="vendor_direct_momo"?"<p>MoMo checkout does not require a transaction ID.</p>":""}<p>Mieza reference: ${vendorEscape(order.paymentInstructionReference || "Not available")}</p></details>
          ${
  (order.paymentStatus ===
  "awaiting_vendor_confirmation" && !order.payOnDelivery) || (order.payOnDelivery && order.paymentStatus === "awaiting_customer_payment" && order.status === "out_for_delivery")
    ? `
      <div class="vendor-payment-actions">

        <p class="payment-check-notice">
          Check your MoMo or bank account for the exact product amount. Confirm only after checking the receipt belongs to this order and has not already been used for another order.
        </p>

        <button
          class="confirm-payment-btn"
          onclick="confirmCustomerPayment(
            '${order._id}',
            'confirm'
          )"
        >
          Confirm Customer Payment
        </button>

        ${order.payOnDelivery ? "" : `<button
          class="reject-payment-btn"
          onclick="confirmCustomerPayment(
            '${order._id}',
            'reject'
          )"
        >
          Payment Not Received
        </button>`}

      </div>
    `
    : ""
}

${
  order.paymentStatus === "confirmed"
    ? `
      <p class="payment-confirmed-label">
        ✅ Customer payment confirmed
      </p>
    `
    : ""
}

${
  order.paymentStatus === "rejected"
    ? `
      <p class="payment-rejected-label">
        ❌ Customer payment rejected
      </p>
    `
    : ""
}

          ${
  (order.paymentStatus === "confirmed" || order.payOnDelivery) &&
  (!order.payOnDelivery || ["processing","awaiting_vendor_confirmation","ready_for_pickup"].includes(order.status)) &&
  !["delivered","cancelled","assigned_to_rider","out_for_delivery","returning_to_vendor","returned_to_vendor","delivery_failed"].includes(order.status)
    ? `
      <select
        onchange="updateOrderStatus(
          '${order._id}',
          this.value
        )"
      >

        <option value="">
          Update Order Status
        </option>

        <option value="processing">
          Processing
        </option>

        <option value="ready_for_pickup">
          Ready For Pickup
        </option>

        <option value="cancelled">
          Cancel Order
        </option>

      </select>
    `
    : ""
}

          ${order.status === "ready_for_pickup"
? `

`
: ""}

        </div>
      `;
    });

}


// ==========================
// UPDATE ORDER STATUS
// ==========================

async function updateOrderStatus(
  orderId,
  status
) {

  if (!status) return;

  try {

    const res = await fetch(
      `https://mieza.onrender.com/api/orders/${orderId}`,
      {

        method: "PUT",

        headers: {
          "Content-Type": "application/json",

          Authorization:
            `Bearer ${token}`
        },

        body: JSON.stringify({
          status
        })
      }
    );

    const data = await res.json();

    if (!res.ok) {

      alert(data.message);
      return;
    }

    alert("✅ Order updated");

    loadOrders();

  } catch (err) {

    console.log(err);

    alert("Update failed");
  }
}

async function confirmCustomerPayment(
  orderId,
  action
) {

  const message =
    action === "confirm"
      ? "Have you checked your MoMo or bank account and verified that the exact product payment belongs to this order and has not been used for another order?"
      : "Are you sure the payment was not received? This will cancel the order.";

  const confirmed =
    confirm(message);

  if (!confirmed) return;

  try {

    const res =
      await fetch(
        `https://mieza.onrender.com/api/orders/${orderId}/payment-confirmation`,
        {
          method: "PUT",

          headers: {
            "Content-Type":
              "application/json",

            Authorization:
              `Bearer ${token}`
          },

          body: JSON.stringify({
            action
          })
        }
      );

    const data =
      await res.json();

    if (!res.ok) {

      alert(
        data.message ||
        "Unable to update payment"
      );

      return;
    }

    alert(data.message);

    await loadOrders();

    await loadEarnings();

  } catch (err) {

    console.log(err);

    alert(
      "Server error. Please try again."
    );

  }

}

async function openNotification(
  notificationId,
  orderId
) {

  try {

    if (orderId) {
      selectVendorTab("orders");
      await loadOrders();
      const filter = document.getElementById("vendorOrderDateFilter");
      if (!document.getElementById(`order-${orderId}`) && filter) {
        filter.value = "all";
        renderShopOrders();
      }
      if (!document.getElementById(`order-${orderId}`)) {
        alert("Unable to find this order. Please refresh and try again.");
        return;
      }
    }
    const response = await fetch(`https://mieza.onrender.com/api/notifications/${notificationId}/read`, {
      method: "PUT", headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) throw new Error("Unable to mark notification as read");
    await loadNotifications();
    setVendorNotifications(false);
    const orderCard = document.getElementById(`order-${orderId}`);

    if (orderCard) {

      orderCard.scrollIntoView({

        behavior: "smooth",

        block: "start",
        inline: "nearest"

      });

      orderCard.style.border =
        "3px solid orange";

      setTimeout(() => {

        orderCard.style.border = "";

      }, 3000);

    }

  } catch (err) {

    console.log(err);

  }

}

async function updateShopThumbnail() {

  const fileInput =
    document.getElementById("shopThumbnailFile");

  const urlInput =
    document.getElementById("shopThumbnailUrl");

  const file =
    fileInput.files[0];

  const thumbnailUrl =
    urlInput.value.trim();

  if (!file && !thumbnailUrl) {
    alert("Please upload an image or paste an image URL.");
    return;
  }

  const formData =
    new FormData();

  if (file) {
    formData.append("thumbnail", file);
  }

  if (thumbnailUrl) {
    formData.append("thumbnailUrl", thumbnailUrl);
  }

  try {

    const res =
      await fetch(
        "https://mieza.onrender.com/api/shops/thumbnail",
        {
          method: "PUT",
          headers: {
            Authorization:
              `Bearer ${token}`
          },
          body: formData
        }
      );

    const data =
      await res.json();

    if (!res.ok) {
      alert(data.message || "Thumbnail update failed");
      return;
    }

    alert("Thumbnail updated successfully");

    document.getElementById(
      "currentShopThumbnail"
    ).src = data.thumbnail;

    document.getElementById(
      "currentShopThumbnail"
    ).style.display = "block";

    fileInput.value = "";
    urlInput.value = "";

  } catch (err) {

    console.log(err);
    alert("Server error");

  }

}

function escapeProductHtml(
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

// ==========================
// Logout
// ==========================
function logout() {
  localStorage.removeItem(
    "shopToken"
  );

  localStorage.removeItem(
    "shop"
  );

  localStorage.removeItem(
    "shopData"
  );

  window.location.replace(
    "shop-login.html"
  );
}


async function loadEarnings() {

  try {

    const res =
      await fetch(
        "https://mieza.onrender.com/api/orders/earnings/summary",
        {
          headers: {
            Authorization:
              `Bearer ${token}`
          }
        }
      );

    const data =
      await res.json();

    if (!res.ok) {

      console.log(
        data.message ||
        "Earnings request failed"
      );

      return;
    }

    document.getElementById(
      "todaySales"
    ).textContent =
      `₵${Number(
        data.todaySales || 0
      ).toFixed(1)}`;

    document.getElementById(
      "monthSales"
    ).textContent =
      `₵${Number(
        data.monthSales || 0
      ).toFixed(1)}`;

    document.getElementById(
      "pendingSettlement"
    ).textContent =
      `₵${Number(
        data.commissionOwed || 0
      ).toFixed(1)}`;

    document.getElementById(
      "totalPaidOut"
    ).textContent =
      `₵${Number(
        data.commissionPaid || 0
      ).toFixed(1)}`;

    document.getElementById(
      "totalCommission"
    ).textContent =
      `₵${Number(
        data.totalCommissionAccrued || 0
      ).toFixed(1)}`;

  } catch (err) {

    console.log(
      "Earnings load error:",
      err
    );

  }

}

async function loadShopProfile() {

  try {

    const res = await fetch(
      "https://mieza.onrender.com/api/shops/my-shop",
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    const currentShop = await res.json();

    if (!res.ok) {
      console.log(currentShop.message);
      return;
    }

    if (currentShop.thumbnail) {

      const img =
        document.getElementById("currentShopThumbnail");

      if (img) {
        img.src = currentShop.thumbnail;
        img.style.display = "block";
      }

    }

    document.querySelectorAll("[name=openingDay]").forEach(x => x.checked = (currentShop.openingHours?.days ?? [0,1,2,3,4,5,6]).includes(Number(x.value)));
    if (currentShop.openingHours) {

      const openInput =
        document.getElementById("dashboardOpeningTime");

      const closeInput =
        document.getElementById("dashboardClosingTime");

      if (openInput) {
        openInput.value =
          currentShop.openingHours.open || "08:00";
      }

      if (closeInput) {
        closeInput.value =
          currentShop.openingHours.close || "22:00";
      }

    }

  } catch (err) {

    console.log("Shop profile load error:", err);

  }

}

async function updateOpeningHours() {

  const openingTime =
    document.getElementById(
      "dashboardOpeningTime"
    ).value;

  const closingTime =
    document.getElementById(
      "dashboardClosingTime"
    ).value;

  if (!openingTime || !closingTime) {
    alert("Please select opening and closing time.");
    return;
  }

  try {

    const res =
      await fetch(
        "https://mieza.onrender.com/api/shops/opening-hours",
        {
          method: "PUT",

          headers: {
            "Content-Type": "application/json",
            Authorization:
              `Bearer ${token}`
          },

          body: JSON.stringify({
            openingDays: [...document.querySelectorAll("[name=openingDay]:checked")].map(x=>Number(x.value)),
            openingTime,
            closingTime
          })
        }
      );

    const data =
      await res.json();

    if (!res.ok) {
      alert(data.message || "Failed to update opening hours");
      return;
    }

    alert("Opening hours updated successfully");

  } catch (err) {

    console.log(err);
    alert("Server error");

  }

}

// INIT
loadShopProfile();

loadProducts();

loadOrders();

loadNotifications();

loadEarnings();

setInterval(() => {

  loadNotifications();

  loadEarnings();

}, 10000);
document.addEventListener("click", async e => { const b=e.target.closest(".stock-toggle"); if(!b)return; b.disabled=true; try { const r=await fetch(`https://mieza.onrender.com/api/shops/products/${b.dataset.id}`,{method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({inStock:b.dataset.stock==="true"})}); if(!r.ok)throw Error("Unable to update stock"); await loadProducts(); } catch(err){alert(err.message);b.disabled=false;} });

document.addEventListener("click", async e => { const b=e.target.closest(".flex-price-toggle"); if(!b)return; b.disabled=true; try { const r=await fetch(`https://mieza.onrender.com/api/shops/products/${b.dataset.id}`,{method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({customPriceEnabled:b.dataset.enable==="true"})}); if(!r.ok)throw Error("Unable to update pricing"); await loadProducts(); } catch(err){alert(err.message);b.disabled=false;} });

function syncVendorPod(){
 for(const [category,non,pod] of [["productCategory","nonReturnable","payOnDeliveryEnabled"],["vendorEditCategory","vendorEditNonReturnable","vendorEditPod"]]){
  const c=document.getElementById(category),n=document.getElementById(non),p=document.getElementById(pod);
  if(!c||!n||!p)continue;const food=/food|beverage|restaurant|prepared meal|catering/i.test(c.value);if(food)n.checked=true;n.disabled=food;p.disabled=n.checked||food;if(p.disabled)p.checked=false;
 }
}
["productCategory","nonReturnable","vendorEditCategory","vendorEditNonReturnable"].forEach(id=>document.getElementById(id)?.addEventListener("change",syncVendorPod));syncVendorPod();
async function confirmVendorReturn(id){if(!confirm("Confirm only if you physically received the returned products."))return;try{const r=await fetch("https://mieza.onrender.com/api/delivery-failures/confirm-return/"+id,{method:"PUT",headers:{Authorization:"Bearer "+token}});const d=await r.json();if(!r.ok)throw Error(d.message);alert(d.message);await loadOrders();}catch(e){alert(e.message);}}
