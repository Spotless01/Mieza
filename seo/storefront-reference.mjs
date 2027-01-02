// Build the safe, public first paint using the very same storefront layout
// as the live page. This is not a second catalogue card or an overlay.
// Only non-transactional listing data is displayed before live verification.
import SEO from "../js/seo.js";
const {esc,image,productPath,shopPath,productIdentifiers}=SEO;
const link=(href,label,classes="")=>'<a href="'+esc(href)+'"'+(classes?' class="'+classes+'"':'')+'>'+esc(label)+'</a>';
const photo=(src,alt,attrs="")=>src?'<img src="'+esc(src)+'" alt="'+esc(alt)+'" '+attrs+'>':"";
const price=p=>(p.customPriceEnabled?"From ":"")+"GH₵"+p.price.toFixed(2);
const sellerImage=s=>image(s.thumbnail)||"/icons/mieza-logo.png";
const gallery=p=>{
  const items=[...new Set((p.images||[]).map(image).filter(Boolean))];
  const cover=image(p.image);
  if(cover&&!items.includes(cover))items.unshift(cover);
  return items;
};
const publishedPrice=p=>'<noscript><span class="seo-published-commerce">Last published price: '+esc(price(p))+'</span></noscript>';
const pendingText='<span class="storefront-pending-price">Price not confirmed</span>';

function inlineLoader(loader,kind,message){
  // Reuse the retry/watchdog hooks from the legacy (loading-only) template.
  return loader.trim().replace('class="'+kind+'-loading"','class="'+kind+'-loading storefront-inline-loading"')
    .replace('Loading '+kind+'…',message)
    .replace(/<a href="\/#shops-section">Continue shopping<\/a>/,'');
}

export function productReference(s,p,loader){
  const sp=shopPath(s._id),photos=gallery(p),cover=photos[0]||"/icons/mieza-logo.png",identity=productIdentifiers(p);
  return '<section class="product-page" data-seo-reference="product">'+
    '<div class="product-hero"><div class="product-main-image-box">'+photo(cover,p.name,'class="hero-image" id="referenceProductImage" fetchpriority="high"')+
    (photos.length>1?'<span class="image-count-badge">1 / '+photos.length+'</span>':'')+
    '</div>'+link('/','← Back','back-btn floating-back')+'</div>'+
    (photos.length>1?'<div class="product-thumbnail-gallery">'+photos.map((src,i)=>'<span class="product-thumbnail-btn'+(i===0?' active':'')+'">'+photo(src,p.name+' image '+(i+1),'loading="lazy"')+'</span>').join("")+'</div>':'')+
    '<div class="product-card">'+
    '<div class="breadcrumb">'+link('/','Home')+'<span>›</span>'+link(sp,s.shopName)+'</div>'+
    '<h1 class="product-title">'+esc(p.name)+'</h1><div class="product-meta-line"><span>'+esc(p.category)+'</span>'+
      (p.subcategory?'<span>'+esc(p.subcategory)+'</span>':'')+(identity.brand?'<span>Brand: '+esc(identity.brand)+'</span>':'')+'</div>'+
    '<div class="price-row storefront-reference-price-row">'+
      publishedPrice(p)+inlineLoader(loader,"product","Checking price and availability…")+
      '<noscript><p>Enable JavaScript to check live availability and order.</p></noscript>'+
    '</div>'+
    '<div class="description-box"><h3>Description</h3><p>'+esc(p.description||"No description available.")+'</p>'+(identity.gtin?'<small>Barcode: '+esc(identity.gtin)+'</small>':'')+'</div>'+
    '<div class="shop-box product-seller-card"><div class="product-seller-identity">'+
      photo(sellerImage(s),s.shopName,'loading="lazy"')+
      '<div><h3>Sold by</h3><p><strong>'+esc(s.shopName)+'</strong></p><small>📍 '+esc(s.shopLocation||"Location not available")+'</small></div></div>'+
      '<span class="product-shop-status storefront-pending-status">Hours not confirmed</span>'+link(sp,"Visit shop →","product-visit-shop")+'</div>'+
    '<p>'+link('/customer-terms.html','Delivery, returns and refunds')+'</p></div></section>';
}

function referenceCard(s,p){
  const href=productPath(s._id,p._id),src=image(p.image)||image(p.images?.[0])||image(p.thumbnail);
  return '<article class="shop-product-card"><a class="shop-product-link" href="'+esc(href)+'" aria-label="View '+esc(p.name)+'">'+
    '<div class="shop-product-image"><span class="shop-photo-placeholder" aria-hidden="true">Photo unavailable</span>'+
    photo(src,p.name,'loading="lazy" decoding="async" onerror="this.hidden=true"')+'</div>'+
    '<div class="shop-product-copy"><h3>'+esc(p.name)+'</h3>'+
    (p.description?'<p>'+esc(p.description)+'</p>':'')+
    '<strong class="shop-product-price">'+pendingText+publishedPrice(p)+'</strong></div></a>'+
    '<div class="shop-product-actions">'+link(href,"View product","storefront-reference-link")+'</div></article>';
}
export function shopReference(s,loader){
  const n=s.products.length;
  const title=n&&s.products.every(p=>/^(food|food\s*(?:&|and)\s*beverages?|beverages?)$/i.test(p.category))?"Menu":"Products";
  return '<section class="shop-products" data-seo-reference="shop">'+
    '<div class="shop-profile"><div class="shop-profile-row"><div class="shop-avatar" aria-hidden="true">'+
    '<span>'+esc(s.shopName.charAt(0).toUpperCase()||"M")+'</span>'+photo(image(s.thumbnail),"",'onerror="this.hidden=true"')+
    '</div><div class="shop-profile-copy"><h1>'+esc(s.shopName)+'</h1>'+
    (s.shopLocation?'<p>'+esc(s.shopLocation)+'</p>':'')+
    inlineLoader(loader,"shop","Checking shop availability…")+
    '<noscript><p>Enable JavaScript to check current stock and order.</p></noscript>'+
    '</div></div><div class="shop-review-panel storefront-reference-review"><div class="storefront-reference-review-row">'+
    '<span class="shop-review-heading">Customer reviews</span><span class="shop-review-rating">Not yet loaded</span>'+
    '</div></div></div>'+
    '<div class="shop-results-heading"><div><h2>'+title+'</h2><p>'+n+' product'+(n===1?'':'s')+'</p></div></div>'+
    '<div class="shop-product-grid">'+(n?s.products.map(p=>referenceCard(s,p)).join(""):'<div class="shop-empty"><h3>No products listed yet</h3><p>Check this shop again later.</p></div>')+'</div></section>';
}
