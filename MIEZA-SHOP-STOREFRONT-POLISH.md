# Mieza — shop storefront & cart feedback

Patch based on the latest source archive supplied on 25 December 2026
(after the shop-loading fix). Extract the ZIP contents into the existing
repository root and allow the named files to be replaced. This is a narrow
frontend patch, not a replacement of the whole project.

## Changes

- Individual shops now use the existing Mieza logo, compact sticky header
  with marketplace and cart links, and a properly sized shop-only search form.
  Search filters only on submit, so focusing the field never jumps the page.
- Vendor identity, location, rating, opening status, collapsible reviews,
  responsive product cards, and GHS prices use consistent Mieza styling.
  Food/beverage-only shops use Menu; mixed and non-food shops use Products.
  Missing or failed images show a neutral placeholder.
- Restored the floating cart using the same IDs/conventions as product.html.
  Both counts update from the real existing cart; the button confirms for
  1.8 seconds and a short message confirms the product and updated quantity.
  Nothing redirects or scrolls when adding. When the cart is cleared or
  the customer returns to the shop, the count and bar reflect storage.
- An important availability inconsistency is fixed: individual shops previously
  checked only the day of the week, so a customer could add even after closing
  time. The shop now follows the same opening-hours rule as the marketplace
  and product details. Hours missing/unknown are not considered open. Flexible
  price items show From GH₵ and open the details page to choose their amount;
  unavailable items cannot be added. Test an ordinary in-stock product while
  the shop is open.
- Removed the literal Browse product catalogue link from the homepage footer.
  Existing generated product/shop URLs, catalogue, sitemap, canonical metadata,
  IndexNow workflow and loading/watchdog handling remain in place.

No backend, database, DNS, authentication, checkout or payment changes are
required. Shared cart.js only adds a success/failure return value for the new
shop feedback; all existing cart operations and callers retain their behavior.

## Validate and publish in PowerShell

From the repository root, run:

```powershell
node --test seo/seo.test.mjs backend/tests/featured-products.test.js backend/tests/featured-routes.test.js
node seo/shop-storefront-check.mjs
node seo/storefront-layout-check.mjs
```

The automated suite passed all 24 tests in the patch workspace, using synthetic
data for the API/SEO tests and real cart storage logic with a mock DOM. The
new shop browser check is supplied for Chrome, Edge or Chromium; the browser
executable in the patch workspace was incomplete and the separate browser
could not access its test server, so real browser verification remains to be
performed on your PC. It checks the actual page and styles at 320/390/768/1280px,
legacy and generated SEO URLs, sticky search, review disclosure, cart counts,
button confirmation, quantity limits, and last-card access. If needed, set
`$env:MIEZA_BROWSER` to your full Chrome or Edge executable path.

After the checks pass:

```powershell
Get-Content MIEZA-SHOP-STOREFRONT-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git commit -m "Polish individual shop storefronts and restore cart feedback"
git push origin main
```

Do not stage unrelated local files. Wait for the Mieza storefront and SEO
GitHub Actions build/deploy to succeed, then reload the live marketplace
(or close and reopen the app). Test a normal open vendor, a non-food vendor,
search from lower down, add two items, visit the cart, go back, and verify
the footer no longer has the catalogue link. Verify product pages still
show their existing loading state without the SEO snapshot.
