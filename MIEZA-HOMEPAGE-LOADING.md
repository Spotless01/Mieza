# Mieza — cleaner homepage loading
Baseline: the supplied 28 December 2026 project ZIP after commit fe8c1be.

## What changed
- Initial homepage product loading displays a compact green spinner and “Loading products…” rather than an always-visible, raw blue catalogue link.
- After 10 seconds of a pending marketplace request, the loader displays a themed “Browse the catalogue” button. It is hidden on normal fast loads.
- A failed request immediately provides a “Try again” button and the catalogue link. A request still pending at 30 seconds times out and is aborted, including response-body loading. Retry uses the existing live API without reloading the entire homepage. Older, timed-out responses cannot replace newer results.
- Filters and search can no longer replace pending/error feedback with a false “No products found” message. Submitted search/filter selections are applied when live data arrives. Actual zero results still show the existing empty state.
- The catalogue remains linked from the footer and the no-JavaScript fallback. Existing canonical URLs, sitemap, generated product/shop pages and SEO metadata are unchanged.
- This improvement changes loading presentation and recovery, not the actual speed of the API or network. The 10-second fallback and 30-second request limit are deliberate defaults. No backend, admin, cart, checkout, PWA, database or payment code was changed.

## Apply
Extract this small ZIP directly into the existing Mieza project folder, retaining the folder structure. Replace only the listed files. Keep your current dependencies, database and environment variables.

Run from the project root in PowerShell:
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/homepage-loading-layout-check.mjs
node seo/storefront-layout-check.mjs
node seo/indexing-layout-check.mjs
node seo/pwa-install-layout-check.mjs
node seo/admin-portal-build.mjs --check
```
The automated suite passed 129/129 and the admin bundle check passed for 46 files. The new browser layout check is provided, but the local Chromium executable was missing in the patch workspace, so the responsive check still needs to run with Chrome/Edge on your computer.

After tests pass, stage the exact patch list and inspect the result:
```powershell
Get-Content MIEZA-HOMEPAGE-LOADING-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
```
Then commit and push:
```powershell
git commit -m "Polish homepage loading and catalogue fallback"
git push origin main
```

After GitHub Pages completes deployment, open the homepage in a fresh browser session. On a normal connection confirm the spinner alone appears before the product list. On a slow connection confirm the catalogue button appears only after the wait, and that error/retry and normal shopping continue to work.

The ZIP contains only the seven manifest-listed files. It does not contain the original project archive, credentials, private signing material, Git history or dependencies.
