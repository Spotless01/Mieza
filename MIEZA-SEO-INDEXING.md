# Mieza catalogue indexing improvement — 28 December 2026

## Scope and diagnosis

Search Console's 25 December report showed 330 indexed and 186 excluded URLs. The 139 crawled-but-not-indexed examples contained 125 generated product URLs, four generated vendor URLs, eight legacy product URLs, one legacy vendor URL, and /index.html. The four URL inspections showed Google selecting other product pages as canonical. The sitemap report was healthy on 28 December (488 discovered URLs). These figures are a historical snapshot, not a guarantee of future indexing.

## Changes

- Keep generated product and shop URLs stable and self-canonical. Upgrade internal links to the published catalogue equivalents only when the publication status confirms an equivalent exists. Match product IDs to the correct seller; preserve old shared links, query semantics and fragments. Do not guess ambiguous or unpublished links.
- Show a labelled, read-only catalogue reference while the live product or vendor loads. This changes the earlier spinner-only loading layout on generated pages. There are no stale purchase controls, prices, stock indicators or images in the JavaScript-enabled reference. If the live API fails temporarily, the reference and retry remain. Once live data arrives, replace the reference with the existing live storefront. If a listing has actually been removed, clear the reference and mark the page noindex. Non-JavaScript visitors retain the clearly labelled published snapshot and instructions to enable JavaScript before ordering.
- While live price and availability are pending, withdraw the structured Product offer in the JavaScript-rendered page; restore it from live data only. The generated HTML still contains the published snapshot offer and labelled published price.
- Add advisory duplicate product name and generic description guidance to vendor add/edit forms. The warnings do not block saving or change existing products. Vendors should describe real differences (size, colour, flavour, quantity, design, material, etc.). Do not rename identical products merely to manipulate Google.
- Regenerate the shared SEO helper bundled in the isolated admin portal so the existing bundle check stays synchronized. No admin authentication, permissions, backend routes, database migrations, payments, checkout, web push, app-install logic, or service-worker changes are included.
- Retain the existing sitemap generator and successful sitemap submission. Do not restore about-mieza.html solely to remove the expected historical 404. If that page should exist, create it as a separate intentional content change. No sitemap deletion or global URL redirection is necessary.

## Install and verify

This is a changed-files-only patch based on the homepage-cleanup revision (user commit 7fd9f94). Back up your current local files before extracting. Extract into the existing Mieza root, preserving folders, not into an extra nested directory.

In PowerShell from the repository root:

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/indexing-layout-check.mjs
node seo/shop-storefront-check.mjs
node seo/pwa-install-layout-check.mjs
node seo/admin-portal-build.mjs --check
```

The full automated test suite passed 123/123 in the preparation workspace. The admin bundle check passed (46 files). The new browser fixture is syntax-checked but could not be executed here because the installed Chromium launcher has no browser binary; run it on your PC (Chrome or Edge) before deployment. The existing browser checks should also be run there. Set MIEZA_BROWSER to a full Chrome/Edge executable path if needed. All added browser fixture requests are local/mocked; no real orders or production API requests are made.

Only after all checks pass:

```powershell
Get-Content MIEZA-SEO-INDEXING-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
```

Check staged files, then commit and push the staged patch as usual:

```powershell
git commit -m "Improve catalogue indexing, canonical links and listing quality"
git push origin main
```

Wait for GitHub Pages deployment to finish successfully and verify a generated product, a vendor page, a legacy product link, and a vendor add/edit form. Keep the existing sitemap submission. Use Search Console URL Inspection > Test Live URL for a few important generated pages. Once the actual affected issues are confirmed fixed, request indexing for selected important canonical URLs; use Validate Fix only on reports where an actual fix applies. The report includes intentional exclusions and historical URLs, so it is not necessary or possible to require every known URL to be indexed. Google decides when and whether to index each page.

There is no guarantee that all 139 URLs will be indexed after this patch; monitor the next crawls and review actual duplicate listings if the four canonical choices persist.
