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

function toggleNotifications() {

  const dropdown =
    document.getElementById(
      "notificationDropdown"
    );

  if (
    dropdown.style.display ===
    "block"
  ) {

    dropdown.style.display =
      "none";

  } else {

    dropdown.style.display =
      "block";

  }

}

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

  formData.append("customPriceEnabled", String(document.getElementById("customPriceEnabled").checked));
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
    descriptionInput.value = "";
    if (categoryInput) categoryInput.value = "";
    if (subcategoryInput) subcategoryInput.value = "";
    imageInput.value = "";

    await loadProducts();

    nameInput.focus();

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


async function editProduct(
  productId
) {

  const product =
    currentShopProducts.find(
      item =>
        String(item._id) ===
        String(productId)
    );

  if (!product) {

    alert(
      "Product information could not be found."
    );

    return;

  }

  const name =
    prompt(
      "Product name:",
      product.name || ""
    );

  if (name === null) return;

  const cleanedName =
    name.trim();

  if (!cleanedName) {

    alert(
      "Product name cannot be empty."
    );

    return;

  }

  const price =
    prompt(
      "Product price:",
      product.price ?? ""
    );

  if (price === null) return;

  const numericPrice =
    Number(price);

  if (
    !Number.isFinite(
      numericPrice
    ) ||
    numericPrice <= 0
  ) {

    alert(
      "Please enter a valid product price."
    );

    return;

  }

  const description =
    prompt(
      "Product description:",
      product.description || ""
    );

  if (description === null) {
    return;
  }

  const categoryOptions = [
    "Food & Beverages", "Groceries", "Health & Beauty",
    "Pharmacy & Wellness", "Fashion & Clothing", "Electronics",
    "Phones & Accessories", "Home & Living", "Baby & Kids",
    "Automotive", "Building Materials", "Sports & Outdoors",
    "Services", "Other"
  ];
  const category = prompt(
    `Product category (choose one):\\n${categoryOptions.join("\\n")}`,
    product.category || "Other"
  );
  if (category === null) return;
  if (!categoryOptions.includes(category.trim())) {
    alert("Please enter one of the listed product categories exactly.");
    return;
  }

  const subcategory = prompt(
    "Subcategory (optional):",
    product.subcategory || ""
  );
  if (subcategory === null) return;

  try {

    const res =
      await fetch(
        `https://mieza.onrender.com/api/shops/products/${productId}`,
        {
          method: "PUT",

          headers: {
            "Content-Type":
              "application/json",

            Authorization:
              `Bearer ${token}`
          },

          body: JSON.stringify({

            name:
              cleanedName,

            price:
              numericPrice,

            description:
              description.trim(),

            category:
              category.trim(),

            subcategory:
              subcategory.trim()

          })
        }
      );

    const data =
      await res.json();

    if (!res.ok) {

      alert(
        data.message ||
        "Product update failed"
      );

      return;

    }

    alert(
      "Product updated successfully."
    );

    await loadProducts();

  } catch (err) {

    console.log(
      "Product update error:",
      err
    );

    alert(
      "Unable to update product."
    );

  }

}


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
            <div><span>Mieza commission</span><span>${vendorMoney(order.commissionRevenue)}</span></div>
            <div class="vendor-net"><strong>Your net revenue</strong><strong>${vendorMoney(order.vendorRevenue)}</strong></div>
            <small>Commission: ${vendorLabel(order.vendorCommissionStatus)}</small>
          </div>
          <div class="vendor-order-payment"><strong>${order.payOnDelivery ? "Pay on Delivery" : "Pay Now"}</strong><span>Payment: ${vendorLabel(order.paymentStatus || "awaiting_vendor_confirmation")}</span></div>
          <details class="vendor-order-references"><summary>Payment references</summary><p>Customer transaction ID: ${vendorEscape(order.paymentReference || "Not provided")}</p><p>Mieza reference: ${vendorEscape(order.paymentInstructionReference || "Not available")}</p></details>
          ${
  (order.paymentStatus ===
  "awaiting_vendor_confirmation" && !order.payOnDelivery) || (order.payOnDelivery && order.paymentStatus === "awaiting_customer_payment" && order.status === "out_for_delivery")
    ? `
      <div class="vendor-payment-actions">

        <p class="payment-check-notice">
          Check your MoMo or bank account and confirm that the exact product amount was received.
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
  order.status !== "delivered" &&
  order.status !== "cancelled"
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
      ? "Have you checked your MoMo or bank account and confirmed that the exact product payment was received?"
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
    document.getElementById("notificationDropdown").style.display = "none";
    const orderCard = document.getElementById(`order-${orderId}`);

    if (orderCard) {

      orderCard.scrollIntoView({

        behavior: "smooth",

        block: "center"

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
