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
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    if (!shopId) {
      window.MiezaSEO?.noindex();
      container.innerHTML = '<div class="shop-load-error"><h2>Shop not found</h2><a href="index.html#shops-section">Browse other shops</a></div>';
      return;
    }
    let shops;
    try {
      const res = await fetch(`${API_URL}/shops`, {
        cache: "no-store", signal: controller.signal
      });
      if (!res.ok) throw new Error("Shop lookup failed");
      shops = await res.json();
      if (!Array.isArray(shops)) throw new Error("Invalid shop response");
    } finally {
      clearTimeout(timeout);
    }

    const shop = shops.find(s => String(s._id) === String(shopId));
    if (!shop) {
      window.MiezaSEO?.noindex();
      container.innerHTML = '<div class="shop-load-error"><h2>Shop no longer available</h2><a href="index.html#shops-section">Browse other shops</a></div>';
      return;
    }

    const [rating, reviews] = await loadShopReviews(shopId);
    renderShop(shop, rating, reviews);
    window.MiezaSEO?.liveShop(shop);
  } catch (err) {
    console.error("Shop loading error:", err);
    // Never expose the stale SEO snapshot to interactive customers on failure.
    container.innerHTML = `<div class="shop-load-error"><h2>We couldn't load this shop</h2><p>This may be a temporary connection issue.</p><button class="shop-loading-retry" type="button" onclick="window.location.reload()">Try again</button><p><a href="index.html#shops-section">Continue shopping</a></p></div>`;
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
function renderShop(shop, rating, reviews) {
  container.innerHTML = `
    <section class="shop-products">

      <div class="shop-header upgraded-shop-header">
        <h2>${escShop(shop.shopName)}</h2>

        <div class="shop-rating-summary">
          <span class="rating-stars">
            ${rating?.total > 0 ? renderStars(rating.average) : "☆☆☆☆☆"}
          </span>

          <span>
            ${rating?.total > 0
              ? `${escShop(rating.average)} (${escShop(rating.total)} review${rating.total > 1 ? "s" : ""})`
              : rating ? "New shop" : "Rating unavailable"}
          </span>
        </div>
      </div>

      <div class="shop-reviews-section">
        <h3>Customer Reviews</h3>

        ${
          reviews?.length
            ? reviews.slice(0, 3).map(review => `
              <div class="shop-review-card">
                <div class="review-stars">
                  ${renderStars(review.shopRating)}
                </div>

                <p>
                  ${escShop(review.shopReview || "No written review.")}
                </p>

                <small>
                  — ${escShop(review.customerName || "Customer")}
                </small>
              </div>
            `).join("")
            : `<p class="no-reviews">${reviews ? "No reviews yet." : "Reviews are temporarily unavailable."}</p>`
        }
      </div>

      <h3 class="products-title">Menu</h3>

      <div class="products-grid">
        ${(shop.products || []).map(product => `
          <div
            class="product-card"
            data-product-link="product.html?shopId=${encodeURIComponent(shop._id)}&amp;productId=${encodeURIComponent(product._id)}"
          >
            <div class="product-image-wrapper">
              <img
                src="${escShop(window.MiezaSEO?.image(product.image) || 'images/default-product.png')}"
                alt="${escShop(product.name)}"
              >
            </div>

            <div class="product-info">
              <h3><a href="product.html?shopId=${encodeURIComponent(shop._id)}&amp;productId=${encodeURIComponent(product._id)}">${escShop(product.name)}</a></h3>

              <p>${escShop(product.description || "")}</p>

              <p class="price">₵${escShop(product.price)}</p>

              <button
                class="add-to-cart-btn" ${product.inStock === false || !(shop.openingHours?.days ?? [0,1,2,3,4,5,6]).includes(new Date().getUTCDay()) ? "disabled" : ""}
                data-shop="${escShop(shop._id)}"
                data-product='${escShop(JSON.stringify(product))}'
              >
                ${product.inStock === false ? "Out of stock" : !(shop.openingHours?.days ?? [0,1,2,3,4,5,6]).includes(new Date().getUTCDay()) ? "Shop closed today" : "Add to Cart"}
              </button>
            </div>
          </div>
        `).join("")}
      </div>

    </section>
  `;
}

document.addEventListener("click", e => {
  if (!e.target.classList.contains("add-to-cart-btn")) {
    const card=e.target.closest("[data-product-link]");
    if(card && !e.target.closest("a,button")) location.href=card.dataset.productLink;
    return;
  }

  e.stopPropagation();

  const btn = e.target;
  const product = JSON.parse(btn.dataset.product);
  const shopId = btn.dataset.shop;

  addToCart(shopId, product, btn);
});

loadShop();