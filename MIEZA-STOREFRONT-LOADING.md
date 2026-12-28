# Mieza — smooth product and shop loading
Baseline: the project ZIP dated 28 December 2026, following commit f93c83c.

## What changed
- Generated catalogue product and shop pages use the real storefront layout immediately instead of a separate catalogue-reference card followed by the live page. The initial public listing uses the known product identity, photo, description, seller and shop grid, with a compact status inside the existing layout.
- Live price, stock, shop hours, reviews, quantity controls and add-to-cart actions remain dependent on successful API verification. The initial shop search occupies its normal place but is disabled until the live listing loads.
- Product and shop URLs, canonical metadata, sitemap entries and existing JavaScript-disabled public listing content remain supported. No crawler-only view is used. A last-published price is labelled as such for visitors without JavaScript; it is not exposed as an orderable price while verifying.
- Existing product order from the vendor inventory is preserved in the generated shop grid. Temporary failures retain the read-only listing with a retry; confirmed removals still clear it. The legacy query-string pages still use their loading-only state.
- No backend, admin, payment, cart, checkout, PWA or database code is changed. The normal live storefront renders after the API responds; current data may differ from the last published listing, and images may still take time to download.

## Apply
Extract this patch directly into the existing Mieza project root, preserving folder paths and allowing the listed files to be replaced. Keep your existing project, dependencies and environment variables. Do not copy the patch into a nested project folder.

Run in PowerShell from the project root:
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/indexing-layout-check.mjs
node seo/shop-storefront-check.mjs
node seo/pwa-install-layout-check.mjs
node seo/admin-portal-build.mjs --check
```

The full automated suite passed 123/123 in the patch workspace and the admin bundle check passed for 46 files. The browser check was updated but could not run there because the Chromium executable was missing; please run it with Chrome or Edge on your own computer before deployment.

When the checks pass, stage only the patch manifest, inspect status, commit and push:
```powershell
Get-Content MIEZA-STOREFRONT-LOADING-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git commit -m "Use normal storefront layout during live catalogue verification"
git push origin main
```

The Pages workflow regenerates the public catalogue when deploying. Wait for a successful Pages deployment, then open several products and shops in a fresh browser session and on mobile. Confirm the separate catalogue-reference screen is gone and normal ordering works. The fix preserves indexable content but does not guarantee Google will index every URL.

This patch contains only the files in its manifest. It does not include the source ZIP, private settings, signing files, credentials, dependencies, or build outputs.
