# Mieza product detail loading fix

Base: storefront search repair pushed as b7ba6d2.

## Problem
Generated product catalogue URLs contain a static snapshot for discovery and a live shopping interface. Browsers previously painted that snapshot before the API returned, then replaced it with the product interface. This caused the visible layout switch.

## Fix
- Activate the product's enhanced display state in the head before first paint. With JavaScript enabled, both generated SEO product URLs and original product.html links show a small loading indicator while live details are requested.
- Keep the original SEO snapshot in generated HTML, including canonical URLs, structured data and crawlable links. When JavaScript is disabled, the generated snapshot remains visible. The snapshot does not appear during a normal interactive visit or an API failure.
- Render the existing live product UI with the current price, availability, image, gallery, order controls and seller recommendations when the API responds.
- Abort the detail request after 18 seconds and offer retry/continue shopping on failure. If the external JavaScript fails to start, the initial loading screen offers retry after 25 seconds.
- No homepage, backend, featured products or shop-page redesign. The existing delivery estimate remains independently loaded.

## Apply
Extract into the local Mieza repository root, replacing the four existing files. Do not replace newer edits to these files if you have made them since the last patch.

Run:
```powershell
node --test seo/seo.test.mjs backend/tests/featured-products.test.js backend/tests/featured-routes.test.js
Get-Content MIEZA-PRODUCT-LOADING-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git commit -m "Prevent catalogue snapshot flash on product detail pages"
git push origin main
```

Wait for the GitHub Actions Mieza storefront and SEO workflow (build and deploy). It regenerates all catalogue product pages automatically; do not edit individual generated pages. No Render deployment is needed for this frontend fix.

After deployment, reopen Mieza on your phone and tap a product. On a slow connection, expect the loading message followed directly by the regular product UI. Check also that Add to Cart and the product gallery still work, and try a product opened from the featured slideshow or a shared product link.

Automated verification: all 19 tests passed in the workspace, including delayed API response, generated/legacy URLs, shopping cart controls, failure and timeout handling, and static catalogue preservation. A real mobile-browser retest is needed after deployment; this patch has not been pushed or deployed from the workspace.
