# Mieza shop loading fix

Based on the storefront source following the product-loading fix (4e264bf).
Extract this patch into the existing Mieza repository root, replacing only
the files included in the archive.

## What changed

- Both generated vendor pages (/catalog/vendor-*.html) and the legacy
  shop.html?id=... page show "Loading shop…" until live shop data is ready.
- The head's inline CSS and JavaScript hide only the shop's SEO snapshot
  before the first paint. The existing generated HTML, metadata, sitemap
  URLs and no-JavaScript catalogue fallback are retained.
- The existing shop layout, product links, ratings, reviews and cart actions
  are preserved. Ratings and reviews are requested concurrently, with an
  independent five-second timeout. If reviews cannot be retrieved, the
  shop can still display products and identify reviews as unavailable.
- The shop lookup has an 18-second timeout; temporary failures offer retry
  and a way to continue shopping. Shops no longer available have a separate
  message. A 25-second initial watchdog provides retry if the page script
  cannot start.
- Shop JS URL version updated. No server, database or service worker changes.

## Test and deploy

From PowerShell, in the Mieza repository root:

    node --test seo/seo.test.mjs backend/tests/featured-products.test.js backend/tests/featured-routes.test.js
    Get-Content MIEZA-SHOP-LOADING-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
    git status
    git commit -m "Prevent catalogue snapshot flash on shop pages"
    git push origin main

Wait for the "Mieza storefront and SEO" GitHub Actions build and deploy jobs
to succeed. The generator will automatically rebuild all vendor pages.
There is no need to deploy the Render backend manually.

## Mobile verification after deployment

1. Open the live marketplace, select a product and tap Visit shop.
2. Repeat by tapping View all products on another product's detail page.
3. On a slow connection, confirm the first shop screen is a Mieza loader,
   not the SEO catalogue snapshot. Confirm the live shop's products and
   reviews follow, and product detail and Add to Cart still work.
4. Check a legacy shop.html?id=... URL as well.
5. Test a temporary network failure: the loading state should become a retry
   option, not the static snapshot.

Automated tests cover generated and legacy shop HTML, mocked browser
loading and request failure, missing vendors, ratings, reviews, cart
actions, and the earlier product loading and search fixes. Test the live
mobile PWA after deployment to confirm real-device first-paint behavior.
