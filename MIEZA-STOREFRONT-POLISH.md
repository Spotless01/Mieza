# Mieza storefront and About page polish

Apply this update on top of the SEO and featured products upgrade (commit 43c460a on the user's reported main branch). This is a targeted frontend patch, not a full site replacement. It does not alter the database, featured product selection, backend routes, checkout, payment, SMS consent, or GitHub Actions configuration.

## Changes

- Compact homepage header with brand on the left, menu/notification/cart actions aligned, and smaller hamburger button.
- One persistent search field inside the sticky header. Existing product/brand/vendor keyword search and category/location filters remain; Enter or Search scrolls directly to matching products. Suggestions use the same filters and close on outside click or Escape.
- Mobile navigation is a finite-height, vertically scrollable dropdown; About Us opens the dedicated About page and Media Handles jumps to the homepage social links. All partner links remain.
- Homepage About section and the standalone indexable About page share the revised mission, vision, and purpose wording. Existing verified social URLs are present as ordinary crawlable links, and About canonical metadata is retained.
- Carousel displays vendor + abbreviated town, preserves the entire product image using contain fitting with minimal margins, and uses a small position counter instead of clickable dots on narrow screens. Previous, Next, Play/Pause, swipe, auto-advance, and product links remain.
- Featured product admin uses short vendor locations and compact reorder/remove rows. Full locations remain searchable; no changes to stored products.

## Apply and test

Extract the ZIP directly into the existing Mieza repository, allowing replacement of the listed files. Do not replace other project files. Run from the repository root:

```powershell
node --test seo/seo.test.mjs backend/tests/featured-products.test.js backend/tests/featured-routes.test.js
git status
```

All 14 tests passed in the preparation workspace, including tests for homepage navigation and search behavior with mocked DOM/API data. The real site build was tested with sample catalogue data and preserves SEO metadata, canonical URLs and static assets. The modified frontend has not been visually verified in a real mobile browser because the local preview could not be accessed from the available remote browser.

With your local development server running, verify:
- At mobile widths, logo, hamburger, notifications and cart fit in one row; search remains visible at the top even when scrolled to About/footer.
- Menu opens, scrolls to all account links, and closes on outside taps, Escape and navigation.
- Search from midway through the catalogue or footer; tap Search/Enter and verify matching results scroll below the sticky header. Existing category and location filters still apply. Check product suggestion links and clear filters.
- Tap About Us and verify mission and vision. Tap Media Handles and verify the social links are visible.
- Check carousel portrait and landscape photos, position counter, autoplay, buttons and product navigation.
- Open Featured products on mobile, test search, reorder, remove or add where appropriate, then publish only if you want the changes to go live.

After verifying, stage only this patch's files:

```powershell
$files = Get-Content .\MIEZA-STOREFRONT-PATCH-FILES.txt
git add -- $files
git diff --cached --stat
git commit -m "Polish Mieza storefront, sticky search and About page"
git push origin main
```

The existing GitHub Pages workflow should rebuild the catalogue and redeploy. No backend redeployment is needed for these frontend changes. The homepage and About page have changed, so the enabled IndexNow workflow should detect changed public URL hashes and attempt a submission; inspect its output after deployment. Do not infer acceptance from a green build alone.
