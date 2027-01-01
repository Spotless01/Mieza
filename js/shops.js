// MIEZA PRODUCT-FIRST MARKETPLACE
const API_URL = "https://mieza.onrender.com/api";
void window.MiezaSEO?.loadPublished();
const productsGrid = document.getElementById("shopsGrid");
const vendorGrid = document.getElementById("vendorDirectoryGrid");
const searchInput = document.getElementById("shopSearchInput");
const suggestions = document.getElementById("searchSuggestions");
const searchForm = document.getElementById("marketplaceSearchForm");
const categoryContainer = document.getElementById("marketplaceCategories");
const sortSelect = document.getElementById("marketplaceSort");

const CATEGORY_ORDER = [
  "All categories", "All", "Food & Beverages", "Groceries", "Health & Beauty",
  "Pharmacy & Wellness", "Fashion & Clothing", "Electronics",
  "Phones & Accessories", "Home & Living", "Baby & Kids", "Automotive",
  "Building Materials", "Sports & Outdoors", "Other"
];

let allProducts = [];
let allShops = [];
let activeCategory = "All categories";
let searchTerm = "";
let submittedSearch = "";

// Keep a pending or failed request distinct from a successful empty result.
// Search/filter actions can update their intent while loading, but cannot
// replace the loading panel with a misleading "No products found" message.
let marketplaceState = "loading";
let marketplaceRequestActive = false;
const marketplaceLoadPanel = document.getElementById("marketplaceLoadPanel");
const MARKETPLACE_SLOW_MS = 10000;
const MARKETPLACE_TIMEOUT_MS = 75000;

function showMarketplaceLoadState(state) {
  if (!marketplaceLoadPanel || !productsGrid) return;
  if (!productsGrid.contains(marketplaceLoadPanel)) productsGrid.replaceChildren(marketplaceLoadPanel);
  const message = document.getElementById("marketplaceLoadMessage");
  const spinner = document.getElementById("marketplaceLoadSpinner");
  const actions = document.getElementById("marketplaceLoadActions");
  const retry = document.getElementById("marketplaceLoadRetry");
  message.textContent = state === "error" ? "We couldn't load products. Please try again."
    : state === "slow" ? "Products are taking a little longer to load…" : "Loading products…";
  spinner.hidden = state === "error";
  actions.hidden = state === "loading";
  retry.hidden = state !== "error";
}

const CATEGORY_ALIASES = {
  "food": "Food & Beverages", "food and beverages": "Food & Beverages",
  "food & beverage": "Food & Beverages", "beverages": "Food & Beverages",
  "grocery": "Groceries", "groceries": "Groceries",
  "beauty": "Health & Beauty", "health and beauty": "Health & Beauty",
  "pharmacy": "Pharmacy & Wellness", "wellness": "Pharmacy & Wellness",
  "clothing": "Fashion & Clothing", "fashion": "Fashion & Clothing",
  "phone accessories": "Phones & Accessories", "phones": "Phones & Accessories",
  "home": "Home & Living", "household": "Home & Living",
  "baby": "Baby & Kids", "kids": "Baby & Kids",
  "building": "Building Materials", "construction": "Building Materials",
  "sports": "Sports & Outdoors", "services": "Other", "all": "Other"
};
function normalizeCategory(value) {
  const raw = String(value || "").trim();
  if (!raw) return "Other";
  const key = raw.toLowerCase().replace(/\s+/g, " ");
  return CATEGORY_ALIASES[key] || CATEGORY_ORDER.find(c => c.toLowerCase() === key) || raw;
}


function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function imageUrl(value, fallback = "images/default-product.png") {
  const image = String(value || "").trim();
  if (!image) return fallback;
  if (/^https?:\/\//i.test(image) || image.startsWith("data:")) return image;
  return image.startsWith("/") ? `https://mieza.onrender.com${image}` : image;
}

function money(value) {
  return `₵${Number(value || 0).toFixed(2)}`;
}

function getShopOpenStatus(hours, now = new Date()) {
  if (!(hours?.days ?? [0,1,2,3,4,5,6]).includes(now.getUTCDay())) return false;
  const parseTime = value => {
    const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return null;
    return hour * 60 + minute;
  };

  const open = parseTime(hours?.open);
  const close = parseTime(hours?.close);
  if (open === null || close === null) return null;

  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Accra",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(now);
    const hour = Number(parts.find(part => part.type === "hour")?.value);
    const minute = Number(parts.find(part => part.type === "minute")?.value);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;

    const current = hour * 60 + minute;
    if (open === close) return false;
    return open < close
      ? current >= open && current < close
      : current >= open || current < close;
  } catch (_) {
    return null;
  }
}

function isShopCurrentlyOpen(hours) {
  return getShopOpenStatus(hours) === true;
}


function renderCategories() {
  if (!categoryContainer || marketplaceState !== "ready") return;
  const found = new Set(allProducts.map(p => normalizeCategory(p.category)));
  // Always show the complete category directory, even when a category currently
  // has no listed products. This lets customers discover the full marketplace.
  const categories = CATEGORY_ORDER.filter(category => category !== "All");
  [...found].filter(c => !categories.includes(c)).sort().forEach(c => categories.push(c));

  categoryContainer.innerHTML = categories.map(category => {
    const count = category === "All categories"
      ? allProducts.length
      : allProducts.filter(p => (p.category || "Other") === category).length;
    if (category === "All") return "";
    return `<button type="button" class="marketplace-category ${activeCategory === category ? "active" : ""}"
      aria-pressed="${activeCategory === category}" data-category="${safeText(category)}"><span>${safeText(category)}</span><small>${count}</small></button>`;
  }).join("");
}

const regionInput = document.getElementById("marketRegion");
const radiusInput = document.getElementById("marketRadius");
const locationStatus = document.getElementById("marketLocationStatus");
let customerPosition = null;
function distanceFromCustomer(shop) {
  if (!customerPosition || shop.latitude == null || shop.longitude == null || shop.latitude === "" || shop.longitude === "") return Infinity;
  const lat = Number(shop.latitude), lon = Number(shop.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) return Infinity;
  const rad = Math.PI / 180;
  const a = Math.sin((lat-customerPosition.latitude)*rad/2)**2 + Math.cos(lat*rad)*Math.cos(customerPosition.latitude*rad)*Math.sin((lon-customerPosition.longitude)*rad/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));
}
function matchesLocation(shop) {
  const country = document.getElementById("marketCountry")?.value || "GH";
  if ((shop.country || "GH") !== country) return false;
  const region = (regionInput?.value || "").trim().toLowerCase();
  if (region && !String(shop.shopLocation || "").toLowerCase().includes(region)) return false;
  const radius = radiusInput?.value || "all";
  return radius === "all" || !customerPosition || distanceFromCustomer(shop) <= Number(radius);
}
function refreshLocation() { renderProducts(); renderVendors(); renderSuggestions(); }
function resetLocation() {
  customerPosition = null;
  if (regionInput) regionInput.value = "";
  if (radiusInput) radiusInput.value = "all";
  if (locationStatus) locationStatus.textContent = "Currently serving Ghana. More countries coming later.";
  refreshLocation();
}
function requestLocation() {
  if (!navigator.geolocation) { locationStatus.textContent = "Location unavailable. Search by town or region instead."; radiusInput.value = "all"; refreshLocation(); return; }
  locationStatus.textContent = "Requesting your location…";
  navigator.geolocation.getCurrentPosition(position => {
    customerPosition = position.coords;
    if (radiusInput.value === "all") radiusInput.value = "10";
    locationStatus.textContent = "Showing shops within the selected straight-line distance. Delivery routes may be longer.";
    refreshLocation();
  }, () => {
    radiusInput.value = "all"; customerPosition = null;
    locationStatus.textContent = "Location not available. You can still search by town or region.";
    refreshLocation();
  }, {timeout:15000, maximumAge:60000});
}
document.getElementById("marketCountry")?.addEventListener("change", refreshLocation);
regionInput?.addEventListener("input", refreshLocation);
radiusInput?.addEventListener("change", () => { if (radiusInput.value !== "all" && !customerPosition) requestLocation(); else refreshLocation(); });
document.getElementById("marketLocate")?.addEventListener("click", requestLocation);
document.getElementById("marketLocationReset")?.addEventListener("click", resetLocation);

function filteredProducts(query = searchTerm) {
  let list = allProducts.filter(product => {
    if (!matchesLocation(product)) return false;
    const category = normalizeCategory(product.category);
    if (activeCategory !== "All categories" && category !== activeCategory) return false;
    if (!query) return true;
    const haystack = [
      product.name, product.description, product.category, product.subcategory,
      product.shopName, product.shopLocation
    ].join(" ").toLowerCase();
    return haystack.includes(query);
  });

  const sort = sortSelect?.value || "name";
  const byName=(a,b)=>String(a.name||"").trim().localeCompare(String(b.name||"").trim(),"en-GH",{sensitivity:"base",numeric:true})||String(a.shopId||"").localeCompare(String(b.shopId||""))||String(a._id||"").localeCompare(String(b._id||""));
  list.sort(byName);
  if (sort === "recommended" && customerPosition) list.sort((a,b) => distanceFromCustomer(a)-distanceFromCustomer(b));
  if (sort === "price-low") list.sort((a,b) => Number(a.price)-Number(b.price));
  if (sort === "price-high") list.sort((a,b) => Number(b.price)-Number(a.price));
  if (sort === "name-desc") list.sort((a,b) => byName(b,a));
  if (sort === "newest") list.sort((a,b) => new Date(b.createdAt || 0)-new Date(a.createdAt || 0));
  return list;
}

function renderProducts() {
  if (!productsGrid || marketplaceState !== "ready") return;
  const list = filteredProducts();
  const title = document.getElementById("marketplaceResultsTitle");
  const count = document.getElementById("marketplaceResultsCount");
  const active = document.getElementById("marketplaceActiveFilters");
  if (title) title.textContent = searchTerm ? "Search results" : activeCategory === "All categories" ? "All products" : activeCategory;
  if (count) count.textContent = `${list.length} product${list.length === 1 ? "" : "s"} available`;
  if (active) active.innerHTML = [
    activeCategory !== "All categories" ? `<span>${safeText(activeCategory)} <button data-clear-category aria-label="Clear category">×</button></span>` : "",
    searchTerm ? `<span>Search: ${safeText(submittedSearch)} <button data-clear-search aria-label="Clear search">×</button></span>` : ""
  ].filter(Boolean).join("");

  if (!list.length) {
    productsGrid.innerHTML = `<div class="marketplace-empty"><div>🛍️</div><h3>No products found</h3><p>Try another search or category.</p><button type="button" id="emptyClearFilters">Clear filters</button></div>`;
    return;
  }

  productsGrid.innerHTML = list.map(product => {
    const id = safeText(product._id);
    const shopId = safeText(product.shopId);
    const name = safeText(product.name || "Untitled product");
    const category = safeText(product.category || "Other");
    const shop = safeText(product.shopName || "Mieza vendor");
    const img = safeText(imageUrl(product.image || product.images?.[0] || product.thumbnail));
    const description = safeText(product.description || "");
    const shopStatus = getShopOpenStatus(product.openingHours);
    const shopOpen = shopStatus === true;
    const shopStatusLabel = shopStatus === null ? "HOURS UNAVAILABLE" : shopOpen ? "SHOP OPEN" : "SHOP CLOSED";
    return `<article class="marketplace-product-card ${shopOpen ? "" : "shop-is-closed"}">
      <a class="marketplace-product-link" href="product.html?shopId=${encodeURIComponent(shopId)}&productId=${encodeURIComponent(id)}" aria-label="View ${name}">
        <div class="marketplace-product-image"><img src="${img}" alt="${name}" loading="lazy" onerror="this.src='images/default-product.png'"><span class="marketplace-product-category">${category}</span></div>
        <div class="marketplace-product-copy">
          <h3>${name}</h3>
          <p class="marketplace-product-description">${description || "Discover more about this product."}</p>
          <strong class="marketplace-product-price">${money(product.price)}</strong>
          <span class="marketplace-seller">Sold by <b>${shop}</b></span>
          <span class="marketplace-shop-status ${shopStatus === null ? "is-unknown" : shopOpen ? "is-open" : "is-closed"}">${shopStatusLabel}</span>
        </div>
      </a>
      <div class="marketplace-product-actions">
        <button type="button" class="marketplace-add-btn" data-product-id="${id}" data-shop-id="${shopId}" ${product.inStock === false || !shopOpen ? "disabled" : ""}>${product.inStock === false ? "Out of stock" : !shopOpen ? "Shop closed" : "Add to Cart"}</button>
        <a href="shop.html?id=${encodeURIComponent(shopId)}">Visit shop</a>
      </div>
    </article>`;
  }).join("");
  window.MiezaSEO?.refreshLinks();
}

function renderVendors() {
  if (!vendorGrid || marketplaceState !== "ready") return;
  const visibleShops = allShops.filter(matchesLocation);
  if (!visibleShops.length) {
    vendorGrid.innerHTML = "<p>Vendor storefronts will appear here.</p>";
    return;
  }
  vendorGrid.innerHTML = visibleShops.map(shop => {
    const count = (shop.products || []).length;
    const thumb = safeText(imageUrl(shop.thumbnail, "images/default-shop.png"));
    return `<a class="vendor-directory-card" href="shop.html?id=${encodeURIComponent(shop._id)}">
      <img src="${thumb}" alt="${safeText(shop.shopName)}" loading="lazy" onerror="this.src='images/default-shop.png'">
      <span><strong>${safeText(shop.shopName)}</strong><small>${safeText(shop.shopLocation || "Mieza vendor")} · ${count} product${count === 1 ? "" : "s"}</small></span>
      <b aria-hidden="true">→</b>
    </a>`;
  }).join("");
  window.MiezaSEO?.refreshLinks();
}

function renderSuggestions() {
  if (!suggestions) return;
  if (marketplaceState !== "ready") { suggestions.hidden = true; suggestions.innerHTML = ""; return; }
  const q = (searchInput?.value || "").trim().toLowerCase();
  if (q.length < 2) { suggestions.hidden = true; suggestions.innerHTML = ""; return; }
  // Suggestions and results use the same search, category and location filters.
  if (searchForm && !searchForm.contains(document.activeElement)) { suggestions.hidden = true; return; }
  const matches = filteredProducts(q).slice(0,6);
  suggestions.innerHTML = matches.length ? matches.map(p => `
    <a class="search-suggestion-item" href="product.html?shopId=${encodeURIComponent(p.shopId || "")}&productId=${encodeURIComponent(p._id)}">
      <img src="${safeText(imageUrl(p.image || p.images?.[0]))}" alt="">
      <span class="search-suggestion-copy"><strong>${safeText(p.name)}</strong><small>${safeText(p.shopName)} · ${money(p.price)}</small></span>
      <span>›</span>
    </a>`).join("") : `<div class="search-no-results">No matching products found.</div>`;
  suggestions.hidden = false;
  window.MiezaSEO?.refreshLinks();
}

async function loadMarketplace() {
  if (marketplaceRequestActive) return;
  marketplaceRequestActive = true;
  marketplaceState = "loading";
  showMarketplaceLoadState("loading");
  const count = document.getElementById("marketplaceResultsCount");
  if (count) count.textContent = "";
  const controller = new AbortController();
  const slowTimer = setTimeout(() => showMarketplaceLoadState("slow"), MARKETPLACE_SLOW_MS);
  let timeoutTimer;
  try {
    const request = async () => {
      const options = { signal: controller.signal };
      const [productResponse, shopResponse] = await Promise.all([
        fetch(`${API_URL}/marketplace/products`, options),
        fetch(`${API_URL}/shops`, options)
      ]);
      if (!productResponse.ok) throw new Error("Could not load products");
      const [products, shops] = await Promise.all([
        productResponse.json(), shopResponse.ok ? shopResponse.json() : []
      ]);
      if (!Array.isArray(products) || !Array.isArray(shops)) throw new Error("Invalid marketplace response");
      return { products, shops };
    };
    // Bound the entire request, including reading the response body. Only the
    // winning request can update the catalogue, even after a timeout/retry.
    const deadline = new Promise((_, reject) => {
      timeoutTimer = setTimeout(() => {
        reject(new Error("Marketplace timed out"));
        controller.abort();
      }, MARKETPLACE_TIMEOUT_MS);
    });
    const { products, shops } = await Promise.race([request(), deadline]);
    allProducts = products.map(product => ({ ...product, category: normalizeCategory(product.category) }));
    allShops = shops;
    marketplaceState = "ready";
    renderCategories();
    renderProducts();
    renderVendors();
    renderSuggestions();
    updateMarketplaceCartCount();
  } catch (error) {
    controller.abort();
    marketplaceState = "error";
    console.error("Marketplace loading error:", error);
    if (count) count.textContent = "";
    showMarketplaceLoadState("error");
  } finally {
    clearTimeout(slowTimer);
    clearTimeout(timeoutTimer);
    marketplaceRequestActive = false;
  }
}

function updateMarketplaceCartCount() {
  try {
    const cart = JSON.parse(localStorage.getItem("miezaCart") || "[]");
    const count = cart.reduce((sum, item) => sum + Number(item.qty || 0), 0);
    const el = document.getElementById("marketplaceCartCount");
    if (el) el.textContent = count;
  } catch (_) {}
}

categoryContainer?.addEventListener("click", event => {
  const button = event.target.closest("[data-category]");
  if (!button) return;
  activeCategory = button.dataset.category;
  renderCategories();
  renderProducts();
  document.getElementById("marketplaceResultsTitle")?.scrollIntoView({block:"start",behavior:"smooth"});
});
// Preview the draft query without rebuilding the tall product grid. This keeps
// the current scroll position stable even when searching from the footer.
searchInput?.addEventListener("input", renderSuggestions);
searchInput?.addEventListener("focus", renderSuggestions);
searchForm?.addEventListener("submit", event => {
  event.preventDefault();
  const draft = searchInput.value.trim();
  if (!draft && !searchTerm) {
    searchInput.focus({preventScroll:true});
    return;
  }
  submittedSearch = draft;
  searchTerm = draft.toLowerCase();
  renderProducts();
  searchInput.blur();
  if (suggestions) suggestions.hidden = true;
  // Search remains accessible even from the footer; submit brings the filtered grid into view.
  document.getElementById("marketplaceResultsTitle")?.scrollIntoView({
    block:"start", behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
  });
});
sortSelect?.addEventListener("change", renderProducts);
document.getElementById("clearMarketplaceFilters")?.addEventListener("click", clearFilters);
productsGrid?.addEventListener("click", event => {
  if (event.target.closest("#marketplaceLoadRetry")) return loadMarketplace();
  if (event.target.closest("#emptyClearFilters")) return clearFilters();
  const addButton = event.target.closest(".marketplace-add-btn");
  if (!addButton) return;
  const product = allProducts.find(p => String(p._id) === addButton.dataset.productId);
  if (!product || typeof addToCart !== "function") return;
  addToCart(product.shopId, product, addButton);
  updateMarketplaceCartCount();
});
document.getElementById("marketplaceActiveFilters")?.addEventListener("click", event => {
  if (event.target.closest("[data-clear-category]")) activeCategory = "All categories";
  if (event.target.closest("[data-clear-search]")) {
    searchTerm = ""; submittedSearch = "";
    if (searchInput) searchInput.value = "";
  }
  renderCategories(); renderProducts(); renderSuggestions();
});
function clearFilters() {
  resetLocation();
  activeCategory = "All categories"; searchTerm = ""; submittedSearch = "";
  if (searchInput) searchInput.value = "";
  if (sortSelect) sortSelect.value = "name";
  renderCategories(); renderProducts(); renderSuggestions();
}
loadMarketplace();
