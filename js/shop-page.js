const API_URL = "https://mieza.onrender.com/api";

const params = new URLSearchParams(window.location.search);
const shopId = document.body.dataset.seoShop || params.get("id");

const container = document.getElementById("shop-container");

async function loadShop() {
  try {
    if (!shopId) { window.MiezaSEO?.noindex(); throw new Error("Missing shop ID"); }
    const res = await fetch(`${API_URL}/shops`, {cache:"no-store"});
    if (!res.ok) throw new Error("Shop lookup failed");
    const shops = await res.json();

    const shop = shops.find(s => s._id === shopId);

    if (!shop) {
      window.MiezaSEO?.noindex();
      container.innerHTML = '<h2>Shop not found</h2><a href="/catalog/">Browse other vendors</a>';
      return;
    }

    let rating = {
  average: 0,
  total: 0
};

let reviews = [];

try {
  const ratingRes =
    await fetch(`${API_URL}/reviews/shop-rating/${shopId}`);

  if (ratingRes.ok) {
    rating = await ratingRes.json();
  }

  const reviewsRes =
    await fetch(`${API_URL}/reviews/shop/${shopId}`);

  if (reviewsRes.ok) {
    reviews = await reviewsRes.json();
  }

} catch (err) {
  console.log("Reviews not available yet:", err);
}

    renderShop(shop, rating, reviews);
    window.MiezaSEO?.liveShop(shop);

  } catch (err) {
    console.error(err);
    if (document.body.dataset.seoSnapshot === "true" && container.querySelector(".seo-snapshot")) {
      const note = container.querySelector(".seo-note");
      if (note) note.textContent = "Live shop information could not be loaded. Retry before ordering.";
      return;
    }
    container.innerHTML = `<h2>Failed to load shop</h2><a href="/catalog/">Browse catalogue</a>`;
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
            ${rating.total > 0 ? renderStars(rating.average) : "☆☆☆☆☆"}
          </span>

          <span>
            ${rating.total > 0
              ? `${escShop(rating.average)} (${escShop(rating.total)} review${rating.total > 1 ? "s" : ""})`
              : "New shop"}
          </span>
        </div>
      </div>

      <div class="shop-reviews-section">
        <h3>Customer Reviews</h3>

        ${
          reviews.length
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
            : `<p class="no-reviews">No reviews yet.</p>`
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