# Mieza storefront search repair — 25 December 2026

Target: the supplied Mieza project ZIP after commit d358cb1.

## Apply in the existing repository

1. Extract the patch ZIP directly into your existing **mieza** project folder, replacing matching files.
2. The ZIP cannot delete existing files. In PowerShell at the repository root, run:

   ```powershell
   git rm -- about-mieza.html css/mieza-about.css
   ```

   These two files are intentionally removed. Do not skip this step: the catalogue build copies root HTML files and the tests now require their absence. If Git reports local changes, stop and review them rather than forcing deletion.
3. Run the automated tests:

   ```powershell
   node --test seo/seo.test.mjs backend/tests/featured-products.test.js backend/tests/featured-routes.test.js
   ```

   Expected: 16 passing tests, 0 failures.
4. Before deploying, run the local browser geometry check with installed Chrome or Edge:

   ```powershell
   node seo/storefront-layout-check.mjs
   ```

   It uses a fresh temporary browser profile and a static fixture containing the real homepage header and styles. It checks the input width, fixed-size submit icon, overlap, viewport, hit testing, sticky position, focus, and scrollable menu at 320, 390, 768 and 1280 CSS pixels. It makes no production API calls and does not run the complete live marketplace. If it cannot find a supported browser, set `MIEZA_BROWSER` to the full browser executable path.
   The helper's syntax is checked, but browser execution could not be completed in the development environment; do not treat a missing browser as a successful check.
5. Use VS Code Live Server or the deployed page for the touch/keyboard smoke test: tap the input, type a product term, confirm suggestions appear while staying in place, submit and check matching results, then clear the search. Repeat from near the footer. Verify the carousel retains the existing photo and product while the next photo loads.
6. Stage only the repair files:

   ```powershell
   Get-Content MIEZA-SEARCH-REPAIR-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
   git status
   ```

   The two deletions should already be staged from step 2. Review status before committing/pushing; keep unrelated local files out of the deployment.

## Changes

- Scoped grid layout with a flexible search field and 44px search icon submit button, avoiding the global checkout rule that made the button 100% wide.
- Typing updates suggestions without rebuilding the results grid; submitting applies the draft search and scrolls to the results. Empty submission with no active query only focuses the field.
- Removed About content from the storefront, hamburger, footer, static and generated catalogue and sitemap; removed the two About files.
- Retained the mobile header, scrollable navigation, Media Handles, featured-product controls and existing catalogue/SEO infrastructure.
- Carousel loads and decodes actual product images before switching the text, link and photo together. Only the next image is preloaded; failed photos are skipped. No unrelated imagery is substituted.
- No database or backend runtime changes, no credential/configuration changes. The backend test file only has updated carousel tests.
- The patch is not deployed; an on-device visual/touch check is still needed.
