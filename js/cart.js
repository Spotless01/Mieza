// ================================
// MIEZA — CART LOGIC (SAFE + IMPROVED)
// ================================
document.getElementById("checkoutBtn")?.addEventListener("click", () => {
  const checkout = document.getElementById("checkout-section");
  if (!checkout) return;
  checkout.classList.remove("hidden");
  checkout.scrollIntoView({ behavior: "instant", block: "start" });
});

const CART_KEY = "miezaCart";

// ---------- HELPERS ----------
function getCart() {
  return JSON.parse(localStorage.getItem(CART_KEY)) || [];
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateAllCartCounts();
}

// ---------- ADD TO CART ----------
function addToCart(shopId, product, btn) {
  if (product.inStock === false || (product.openingHours?.days && !product.openingHours.days.includes(new Date().getUTCDay()))) return false;
  const cart = getCart();

  const existing = cart.find(
    item => item.id === product._id && item.shopId === shopId && Number(item.price) === Number(product.price)
  );

  if (existing) {
    if (existing.qty >= 100) return false;
    existing.qty += 1;
  } else {
    cart.push({
  shopId,
  id: product._id,
  name: product.name,
  price: product.price,
  customPrice: product.customPrice === true,

  image: (product.image || product.images?.[0] || "").startsWith("http")
    ? (product.image || product.images?.[0] || "")
    : `https://mieza.onrender.com${product.image || product.images?.[0] || "/images/default-product.png"}`,

  category: product.category || "Other",
  shopName: product.shopName || "",
  qty: 1
});
  }

  saveCart(cart);
animateFloatingCart();

  if (btn) {
    btn.textContent = "Added ✓";
    btn.classList.add("added");
    setTimeout(() => {
      btn.textContent = "Add to Cart";
      btn.classList.remove("added");
    }, 1000);
  }
  return true;
}

// ---------- UPDATE CART COUNTS ----------
function updateAllCartCounts() {
  const cart = getCart();

  const totalItems = cart.reduce(
    (sum, item) => sum + item.qty,
    0
  );

  document.querySelectorAll("#cartCount").forEach(el => {
    el.textContent = totalItems;
  });

  document.querySelectorAll("#cartCountFloat").forEach(el => {
    el.textContent =
      totalItems === 1
        ? "1 item"
        : `${totalItems} items`;
  });

  const floatingCart =
    document.getElementById("floatingCart");

  if (floatingCart) {
    if (totalItems > 0) {
      floatingCart.classList.remove("hidden");
      floatingCart.classList.add("show");
    } else {
      floatingCart.classList.add("hidden");
      floatingCart.classList.remove("show");
    }
  }
}

function animateFloatingCart() {
  const floatingCart =
    document.getElementById("floatingCart");

  if (!floatingCart) return;

  floatingCart.classList.remove("cart-attention");

  void floatingCart.offsetWidth;

  floatingCart.classList.add("cart-attention");
}


// ---------- SINGLE COUNT HELPERS ----------
function updateCartCount() {
  updateAllCartCounts();
}

function updateCartCountFloat() {
  updateAllCartCounts();
}

// ---------- CART PAGE ----------
function renderCartItems() {
  const container = document.getElementById("cart-items");
  if (!container) return;

  const cart = getCart();
  container.innerHTML = "";

  if (!cart.length) {
    container.innerHTML = "<p>Your cart is empty.</p>";
    updateSummary();
    return;
  }

  cart.forEach(item => {
    const div = document.createElement("div");
    div.className = "cart-item";

    div.innerHTML = `
      <img src="${cartEscape(item.image)}" alt="">
      <div>
        <strong>${cartEscape(item.name)}</strong>
        <p>₵${Number(item.price).toFixed(2)}</p>
      </div>

      <div class="cart-item-controls">

  <button
    data-cart-action="decrease"
  >
    −
  </button>

  <span>${Number(item.qty)}</span>

  <button
    data-cart-action="increase"
  >
    +
  </button>

  <button
    class="remove-btn"
    data-cart-action="remove"
  >
    Remove
  </button>

</div>
    `;

    div.querySelector('[data-cart-action="decrease"]').addEventListener("click",()=>changeQty(item.shopId,item.id,-1,Number(item.price)));
    div.querySelector('[data-cart-action="increase"]').addEventListener("click",()=>changeQty(item.shopId,item.id,1,Number(item.price)));
    div.querySelector('[data-cart-action="remove"]').addEventListener("click",()=>removeItem(item.shopId,item.id,Number(item.price)));
    container.appendChild(div);
  });

  updateSummary();
}

// ---------- QTY ----------
function changeQty(shopId, id, delta, price) {

  const cart = getCart();

  const item = cart.find(
    i =>
      i.id === id &&
      i.shopId === shopId && (price === undefined || Number(i.price) === price)
  );

  if (!item) return;

  item.qty = Math.min(100, item.qty + delta);

  // REMOVE IF QTY <= 0
  if (item.qty <= 0) {

    removeItem(shopId, id, price);

    return;
  }

  saveCart(cart);

  renderCartItems();
}

function removeItem(shopId, id, price) {

  let cart = getCart();

  cart = cart.filter(
    item =>
      !(
        item.id === id &&
        item.shopId === shopId && (price === undefined || Number(item.price) === price)
      )
  );

  saveCart(cart);

  renderCartItems();
}

// ---------- INIT ----------
document.addEventListener("DOMContentLoaded", () => {
  updateAllCartCounts();
  renderCartItems();
});

function updateSummary() {
  const cart = getCart();

  const subtotal = cart.reduce(
  (sum, item) =>
    sum + item.price * item.qty,
  0
);

  const quoted = cart.length > 0 && window.deliveryQuoteKey === JSON.stringify(cart) && Number.isFinite(window.calculatedDeliveryFee);
  const money = n => `GH₵${Number(n).toFixed(2)}`;
  const values = {subtotal:money(subtotal),checkoutSubtotal:money(subtotal),deliveryFee:quoted?money(window.calculatedDeliveryFee):cart.length?'Set location':money(0),checkoutDeliveryFee:quoted?money(window.calculatedDeliveryFee):cart.length?'Set location':money(0),total:quoted?money(subtotal+window.calculatedDeliveryFee):cart.length?'Pending delivery fee':money(0),checkoutTotal:quoted?money(subtotal+window.calculatedDeliveryFee):cart.length?'—':money(0)};
  for(const [id,value] of Object.entries(values)){const el=document.getElementById(id);if(el)el.textContent=value;}
  if(!quoted){window.shopPaymentDetails={};const details=document.getElementById('vendorPaymentDetails');if(details)details.replaceChildren();const check=document.getElementById('confirmVendorPayment');if(check)check.checked=false;}
}

function cartEscape(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
