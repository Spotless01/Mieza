const API_URL = "https://mieza.onrender.com/api";

const params = new URLSearchParams(window.location.search);
const shopId = document.body.dataset.seoShop || params.get("id");

const container = document.getElementById("shop-container");

// Reviews are optional. Load both concurrently with a short deadline so a
// malfunctioning reviews endpoint cannot leave the entire shop loading forever.
async function loadShopReviews(shopId) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  const get = async (path, fallback, isValid) => {
    try {
      const res = await fetch(API_URL + path + encodeURIComponent(shopId), {
        signal: controller.signal
      });
      if (!res.ok) return fallback;
      const data = await res.json();
      return isValid(data) ? data : fallback;
    } catch (err) {
      console.log("Reviews not available yet:", err);
      return fallback;
    }
  };
  try {
    return await Promise.all([
      get("/reviews/shop-rating/", null, data =>
        data && data.average != null && Number.isFinite(Number(data.average)) && Number.isInteger(data.total) && data.total >= 0),
      get("/reviews/shop/", null, Array.isArray)
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function loadShop() {
  window.MiezaSEO?.loadPublished?.();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 75000);
  try {
    if (!shopId) {
      window.MiezaSEO?.noindex();
      container.innerHTML = '<div class="shop-load-error"><h2>Shop not found</h2><a href="/#shops-section">Browse other shops</a></div>';
      return;
    }
    let shops;
    try {
      const res = await fetch(`${API_URL}/shops`, {
        cache: "no-store", signal: controller.signal
      });
      if (!res.ok) throw new Error("Shop lookup failed");
      shops = await res.json();
      if (!Array.isArray(shops) || shops.some(s => !s || !s._id || !Array.isArray(s.products))) throw new Error("Invalid shop response");
    } finally {
      clearTimeout(timeout);
    }

    const shop = shops.find(s => String(s._id) === String(shopId));
    if (!shop) {
      window.MiezaSEO?.noindex();
      container.innerHTML = '<div class="shop-load-error"><h2>Shop no longer available</h2><a href="/#shops-section">Browse other shops</a></div>';
      return;
    }

    const [rating, reviews] = await loadShopReviews(shopId);
    renderShop(shop, rating, reviews);
    window.MiezaSEO?.liveShop(shop);
  } catch (err) {
    console.error("Shop loading error:", err);
    // Generated pages retain read-only identity and links, never stale commerce controls.
    const loading = document.getElementById("shopLoading");
    if (document.body.dataset.seoShop && loading) {
      loading.querySelector(".shop-loading-spinner").hidden = true;
      loading.querySelector(".shop-loading-message").textContent = "We couldn't load this shop. Please try again.";
      loading.querySelector(".shop-loading-retry").hidden = false;
      return;
    }
    container.innerHTML = `<div class="shop-load-error" data-nosnippet><h2>We couldn't load this shop</h2><p>This may be a temporary connection issue.</p><button class="shop-loading-retry" type="button" onclick="window.location.reload()">Try again</button><p><a href="/#shops-section">Continue shopping</a></p></div>`;
  } finally {
    clearTimeout(timeout);
    clearTimeout(window.miezaShopLoadingWatchdog);
  }
}

function renderStars(rating) {
  const value = Math.max(0, Math.min(5, Math.round(Number(rating || 0)) || 0));
  return "★".repeat(value) + "☆".repeat(5 - value);
}

const escShop = v => window.MiezaSEO ? window.MiezaSEO.esc(v) : String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let currentShop = null;
let shopProducts = [];
let shopQuery = "";
let feedbackTimer;
const addedTimers = new WeakMap();

// Same Ghana opening-hours rules as the marketplace and product page.
// Ghana uses UTC year-round. Unknown hours are not treated as open.
function shopOpenStatus(hours, now = new Date()) {
  const days = hours?.days ?? [0, 1, 2, 3, 4, 5, 6];
  if (!Array.isArray(days) || !days.includes(now.getUTCDay())) return false;
  const parse = value => {
    const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  };
  const open = parse(hours?.open), close = parse(hours?.close);
  if (open === null || close === null) return null;
  const time = now.getUTCHours() * 60 + now.getUTCMinutes();
  return open === close ? false : open < close ? time >= open && time < close : time >= open || time < close;
}

function shopStatusLabel(status) {
  return status === true ? "Shop open" : status === false ? "Shop closed" : "Hours unavailable";
}

function shopProductAction(product, status) {
  if (product.inStock === false) return "Out of stock";
  if (status !== true) return shopStatusLabel(status);
  return product.customPriceEnabled ? "Choose amount" : "Add to Cart";
}

function shopImage(values) {
  return values.map(value => window.MiezaSEO?.image(value)).find(Boolean) || "";
}

function renderShop(shop, rating, reviews) {
  currentShop = shop;
  shopProducts = Array.isArray(shop.products) ? shop.products.filter(p => p && p._id && p.name) : [];
  const title = shopProducts.length && shopProducts.every(p => /^(food|food\s*(?:&|and)\s*beverages?|beverages?)$/i.test(String(p.category || "").trim())) ? "Menu" : "Products";
  const status = shopOpenStatus(shop.openingHours);
  const image = shopImage([shop.thumbnail]);
  const ratingLabel = rating?.total > 0
    ? `${escShop(rating.average)} (${escShop(rating.total)} review${rating.total > 1 ? "s" : ""})`
    : rating ? "New shop" : "Rating unavailable";

  container.innerHTML = `
    <section class="shop-products">
      <div class="shop-profile">
        <div class="shop-profile-row">
          <div class="shop-avatar" aria-hidden="true">
            <span>${escShop(String(shop.shopName || "M").trim().charAt(0).toUpperCase() || "M")}</span>
            ${image ? `<img src="${escShop(image)}" alt="" onerror="this.hidden=true">` : ""}
          </div>
          <div class="shop-profile-copy">
            <h1>${escShop(shop.shopName)}</h1>
            ${shop.shopLocation ? `<p>${escShop(shop.shopLocation)}</p>` : ""}
            <span class="shop-open-status ${status === true ? "is-open" : "is-closed"}" id="shopOpenStatus">${shopStatusLabel(status)}</span>
          </div>
        </div>
        <details class="shop-review-panel">
          <summary><span class="shop-review-heading">Customer reviews</span><span class="shop-review-rating">
            ${rating?.total > 0 ? `<span class="shop-rating-stars" aria-hidden="true">${renderStars(rating.average)}</span>` : ""}
            <span>${ratingLabel}</span></span></summary>
          <div class="shop-review-content">
            ${reviews?.length ? reviews.slice(0, 3).map(review => `
              <article class="shop-review-entry">
                <span class="shop-rating-stars" aria-label="${Math.max(0, Math.min(5, Number(review.shopRating) || 0))} out of 5 stars">${renderStars(review.shopRating)}</span>
                <p>${escShop(review.shopReview || "No written review.")}</p>
                <small>— ${escShop(review.customerName || "Customer")}</small>
              </article>`).join("") : `<p data-nosnippet>${reviews ? "No reviews yet." : "Reviews are temporarily unavailable."}</p>`}
          </div>
        </details>
      </div>
      <div class="shop-results-heading" id="shopResultsHeading">
        <div><h2 id="shopProductsTitle">${title}</h2><p id="shopProductsCount" aria-live="polite">${shopProducts.length} product${shopProducts.length === 1 ? "" : "s"}</p></div>
        <button type="button" id="shopClearSearch" class="shop-clear-search" hidden>Clear search</button>
      </div>
      <div class="shop-product-grid" id="shopProductGrid">${shopProductCards(shopProducts, status)}</div>
    </section>`;
  const form = document.getElementById("shopSearchForm");
  if (form) {
    form.hidden = false;
    document.getElementById("shopProductSearch").disabled = false;
    const submit = document.getElementById("shopSearchSubmit");
    if (submit) submit.disabled = false;
  }
}

function shopProductCards(products, status) {
  if (!products.length) return `<div class="shop-empty"><h3>${shopQuery ? "No matching products" : "No products listed yet"}</h3><p>${shopQuery ? "Try another search or clear your search." : "Check this shop again later."}</p></div>`;
  return products.map(product => {
    const image = shopImage([product.image, ...(Array.isArray(product.images) ? product.images : []), product.thumbnail]);
    const href = `product.html?shopId=${encodeURIComponent(currentShop._id)}&amp;productId=${encodeURIComponent(product._id)}`;
    const action = shopProductAction(product, status);
    const disabled = product.inStock === false || status !== true;
    const price = Number(product.price);
    const displayPrice = Number.isFinite(price) && price >= 0 ? `${product.customPriceEnabled ? "From " : ""}GH₵${price.toFixed(2)}` : "View price";
    return `<article class="shop-product-card">
      <a class="shop-product-link" href="${href}" aria-label="View ${escShop(product.name)}">
        <div class="shop-product-image">
          <span class="shop-photo-placeholder" aria-hidden="true">Photo unavailable</span>
          ${image ? `<img src="${escShop(image)}" alt="${escShop(product.name)}" loading="lazy" decoding="async" onerror="this.hidden=true">` : ""}
        </div>
        <div class="shop-product-copy">
          <h3>${escShop(product.name)}</h3>
          ${product.description ? `<p>${escShop(product.description)}</p>` : ""}
          <strong class="shop-product-price">${displayPrice}</strong>
        </div>
      </a>
      <div class="shop-product-actions">
        ${product.customPriceEnabled && !disabled
          ? `<a class="shop-choose-amount" href="${href}">Choose amount</a>`
          : `<button type="button" class="shop-add-button add-to-cart-btn" data-product-id="${escShop(product._id)}" ${disabled ? "disabled" : ""}>${action}</button>`}
      </div>
    </article>`;
  }).join("");
}

function refreshShopSearch(query, scroll = true) {
  if (!currentShop) return;
  shopQuery = String(query || "").trim().toLowerCase();
  const matches = shopProducts.filter(product =>
    [product.name, product.description, product.category, product.subcategory].join(" ").toLowerCase().includes(shopQuery));
  document.getElementById("shopProductGrid").innerHTML = shopProductCards(matches, shopOpenStatus(currentShop.openingHours));
  document.getElementById("shopProductsCount").textContent =
    `${matches.length} product${matches.length === 1 ? "" : "s"}${shopQuery ? " found" : ""}`;
  document.getElementById("shopClearSearch").hidden = !shopQuery;
  window.MiezaSEO?.refreshLinks?.();
  if (scroll) document.getElementById("shopResultsHeading").scrollIntoView({block:"start", behavior:"instant"});
}

function showShopCartFeedback(message, success) {
  const feedback = document.getElementById("shopCartFeedback");
  if (!feedback) return;
  clearTimeout(feedbackTimer);
  feedback.classList.toggle("is-error", !success);
  feedback.textContent = message;
  feedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 3000);
}

function addShopProduct(btn) {
  if (btn.disabled || !currentShop) return;
  const product = shopProducts.find(p => String(p._id) === btn.dataset.productId);
  if (!product) return;
  const status = shopOpenStatus(currentShop.openingHours);
  if (product.inStock === false || status !== true) {
    btn.disabled = true;
    btn.textContent = shopProductAction(product, status);
    const badge = document.getElementById("shopOpenStatus");
    if (badge) { badge.textContent = shopStatusLabel(status); badge.classList.toggle("is-open", false); badge.classList.toggle("is-closed", true); }
    showShopCartFeedback(product.inStock === false ? "This product is out of stock." : "This shop is not currently open.", false);
    return;
  }
  // Flexible-price products must use the product page's amount selector.
  if (product.customPriceEnabled) return;
  try {
    const saved = addToCart(currentShop._id, {...product, shopName:currentShop.shopName,
      image:shopImage([product.image, ...(Array.isArray(product.images) ? product.images : []), product.thumbnail]) || product.image || ""});
    if (!saved) {
      showShopCartFeedback("Could not add another item. Check your cart.", false);
      return;
    }
    clearTimeout(addedTimers.get(btn));
    btn.classList.add("added");
    btn.textContent = "✓ Added to cart";
    addedTimers.set(btn, setTimeout(() => {
      btn.classList.remove("added");
      btn.textContent = "Add to Cart";
      addedTimers.delete(btn);
    }, 1800));
    const count = getCart().reduce((sum, item) => sum + Number(item.qty || 0), 0);
    const label = String(product.name).length > 100 ? String(product.name).slice(0, 99) + "…" : product.name;
    showShopCartFeedback(`${label} added · ${count} item${count === 1 ? "" : "s"} in cart`, true);
  } catch (err) {
    console.error("Could not update cart:", err);
    showShopCartFeedback("Could not update your cart. Please try again.", false);
  }
}

document.getElementById("shopSearchForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const input = document.getElementById("shopProductSearch");
  const query = input.value.trim();
  if (!query && !shopQuery) { input.focus({preventScroll:true}); return; }
  input.blur();
  refreshShopSearch(query);
});

document.addEventListener("click", event => {
  const btn = event.target.closest(".shop-add-button");
  if (btn) { event.preventDefault(); addShopProduct(btn); }
  else if (event.target.closest("#shopClearSearch")) {
    document.getElementById("shopProductSearch").value = "";
    refreshShopSearch("");
  }
});

// A return from the cart (including the browser back cache) must show its real count.
window.addEventListener?.("pageshow", () => updateAllCartCounts());
window.addEventListener?.("storage", event => {
  if (event.key === "miezaCart" || event.key === null) updateAllCartCounts();
});

loadShop();
