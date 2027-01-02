# Mieza — Product snippets, canonical URLs and merchant readiness
## Install
This is a targeted patch against mieza(20270102-030021).zip (after b4ba8f6).
Extract the patch into the project root alongside index.html. Replace only the
files in MIEZA-SEO-RICH-RESULTS-PATCH-FILES.txt. Back up or commit unrelated
local changes first. No database migration or new environment variable is needed.
Existing credentials, upload configuration, checkout policy and admin authentication
are not changed. Do not copy .env, node_modules, Git history or generated build caches.

## What changed
- The lean marketplace API was omitting Mongoose defaults on older records.
  The public API now explicitly projects public fields and uses the existing
  legacy stock default (inStock missing = available; explicit false remains false).
  Strict vendor/product matching prevents a wrong seller from resolving; unknown
  and ambiguous references fail closed. Private arbitrary fields are not spread.
- Product JSON-LD uses actual fixed price in GHS. Live availability reflects
  whether the product can be ordered now; a closed shop is temporarily not
  accepting orders, even if its physical stock exists. This does not modify stock
  or force shops open. Flexible-price, invalid-price and unverified pending
  listings use ordinary WebPage markup, not an invalid or invented rich offer.
  An offer is restored only from matching, valid live product data. The initial
  generated catalogue retains its published read-only snapshot; checkout controls
  stay unavailable until verification. No fake ratings or reviews.
- Old /product.html?productId=... and exact shop/product links can navigate
  straight to a verified published catalogue URL, without waiting for Render.
  Unknown, unpublished, conflicting or ambiguous links fall back to the existing
  live lookup and are not guessed. Old shared links still work. A removed
  catalogue listing gets noindex on confirmed removal and is dropped from the
  next generated build; GitHub Pages serves 404 for absent generated files.
  GitHub Pages cannot generate per-query server-side 301/404 responses for
  legacy product.html URLs; the client redirect is not a server redirect.
- Vendors can optionally enter genuine brand names and GTIN barcodes; server
  validates length, characters and barcode check digit. These identifiers appear
  in visible listing details and metadata. A correctly formatted barcode still
  needs to belong to that product; do not invent one. Existing products do not
  require editing or conversion. Descriptions still use genuine vendor text.
- Organization return-policy markup links to the existing customer terms and
  product pages link to those terms. No invented return windows, blanket
  no-return claim, fixed shipping rates, free shipping, nationwide coverage,
  ratings or identifiers. Offer-level shipping/return warnings may remain until
  Mieza has precise supported policies/coverage. The shipping price remains
  calculated from the customer's delivery location at checkout.
- Homepage explicitly states it is open online 24/7 while vendor hours and
  availability vary. Existing temporary error preview exclusions are retained.
  Google determines its own AI summaries; no promise of immediate recrawl,
  approval or indexing. Genuine outage messages are still shown to customers.
- No actual Merchant Center account/feed was created. Read-only readiness
  checker assesses public product data; Google eligibility, policy requirements
  and account setup must still be checked. Optional description, brand and barcode
  warnings may be legitimate, especially for local foods or unbranded products.
  Ghana's shopping surfaces may be limited. Do not submit disallowed products.

## Local regression tests (PowerShell, project root)
```powershell
$tests = @(
    Get-ChildItem seo -Filter *.test.mjs | ForEach-Object { $_.FullName }
    Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
)
node --test $tests
node seo/admin-portal-build.mjs --check
node seo/indexing-layout-check.mjs
```
Expected Node suite: 206 pass in the supplied archive. Admin bundle 58 files.
The browser check needs working Chrome or Edge; if not found set MIEZA_BROWSER
to its executable. Automated Node tests and admin check passed in the patch
workspace. Browser layout test could not run there (Chromium executable missing).

## Local visual preview (optional)
```powershell
node seo/indexing-layout-check.mjs --preview
```
Open http://127.0.0.1:4182/ by typing it into Chrome/Edge. Synthetic products,
mock public requests and a local schema inspector. No database, SMS or payment
provider is contacted by the preview. Do not use external links for testing.
Check successful product price, seller, canonical URL, legacy redirect,
temporary failure (WebPage markup/no live offer), removed listing (no schema).
Stop with Ctrl+C. The optional preview was HTTP smoke-tested in the workspace;
interactive rendering remains to be checked locally.

Optional production public GET-only audit (does not write to Mieza or Google):
```powershell
node seo/merchant-readiness.mjs --live
```
This shows counts, not an actual validated Google feed or approval status.

## Deployment after local approval
Stage only the patch manifest listed files, review git status/diff and leave
unrelated migrations, reports, .vscode and secrets unstaged. Run all local tests
before committing and pushing to main. Check Render succeeds and the GitHub
Pages workflow publishes; both must complete. Pages also updates on its
existing scheduled catalogue build. If old/new versions coexist briefly, the
SEO helper supports legitimate legacy stock defaults without waiting for backend deploy.

## Search Console after deployment
1. Use URL Inspection -> Test live URL for the homepage and the canonical
   Nivia deodorant spray product from the previous screenshot. View tested
   page/screenshot and Product snippets. For a valid fixed-price product,
   expect real offer price and GHS; a closed shop should not be advertised
   as currently orderable. Optional warnings can remain.
2. Test several legacy Soft 404 URLs in the example report. If their products
   still exist, the verified published equivalent should open; deleted
   products must not redirect to unrelated items. Export the list if errors persist.
3. Inspect the canonical URLs (not all old duplicates) and request indexing
   for a few important pages. The submitted sitemap was already Success
   (488 discovered pages, last read Jan 1); leave that sitemap in place.
4. Only validate the Soft 404 / Product snippets issue after verifying sample
   pages and correcting actual errors. Review the two noindex URLs separately;
   this patch intentionally leaves security-related noindex rules unchanged.
5. Monitor later Google reports and AI Overview; don't promise every page
   indexed, immediately updated snippets, or Shopping tab eligibility.
