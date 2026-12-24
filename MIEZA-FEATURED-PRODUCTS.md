# Mieza featured-products slideshow (combined with SEO upgrade)

This ZIP supersedes the previous Mieza-SEO-Visibility-Upgrade.zip. It is an overlay for the December 24, 2026 Mieza repository ZIP: copy the files to your existing repository root. It includes the earlier SEO changes; if you already applied that ZIP, simply overwrite with this combined version.

## How to use
1. After the frontend and Render backend are deployed, sign in to the Mieza admin dashboard.
2. Click **Featured products** in the top navigation. Founder, co-founder and staff can manage this marketing section.
3. Search for a product or filter the catalogue by vendor. Only in-stock, active products from approved active vendors with valid image URLs can be added. Product records with their legacy default stock state are treated as in stock unless marked out of stock.
4. Tap **Add** to include products (up to twelve). Move them up/down, remove products, or clear the selection. The first selected item appears first. Review your list and tap **Publish slideshow**.
5. Refresh the homepage. A selected product displays its original image, current name, current price (or "From" for custom price), vendor and location, with an action that opens the exact product. The slides rotate every six seconds; previous/next, dots, pause/play and touch swipes are available. If there is one product, only its card is displayed. If no valid products are selected, the carousel stays hidden.
6. Feature management does not modify a vendor's product, add a fake discount, or automatically place an order. Customers tap through to the existing product details and checkout. It is independent of location-filter selections; the vendor's location is shown so customers can decide whether to open it.
7. Products that become out of stock, deleted, invalid or associated with suspended vendors are hidden during the next live request. A broken product image is skipped by the customer carousel. No copied prices or images are stored in the database. If data changes while a customer already has the homepage open, the new selection/price is picked up on their next page refresh. Store checkout remains authoritative.

## Storage and endpoints
The dedicated MongoDB model FeaturedCarousel creates one singleton record with a revision number on the first successful publish. No manual migration, prepopulated promotional data, new API secrets, or Render environment settings are required. The new route is mounted at /api/featured-products:
- GET /api/featured-products: public, read-only, only current and eligible listing data, no admin/payout/customer information.
- GET /api/featured-products/admin: authenticated admin catalogue and selection.
- PUT /api/featured-products/admin: authenticated admin publish; validates references against approved active vendors and actual products; limit 12; duplicate IDs rejected; compare-and-set revision prevents multiple admins from overwriting one another silently.

## Deploy together with SEO
Run tests from repository root:
```powershell
node --test seo/seo.test.mjs backend/tests/featured-products.test.js backend/tests/featured-routes.test.js
git status --short
```
The featured-routes test needs your existing backend node_modules (Express and Mongoose). If dependencies are missing, use your existing standard backend installation process first. Tests exercise a mocked database and local HTTP server; they never send SMS, place an order, or write to production MongoDB.

Stage exactly the patch files:
```powershell
$files = Get-Content .\MIEZA-SEO-PATCH-FILES.txt
git add -- $files
git status
git commit -m "Improve SEO and add admin-managed featured product slideshow"
git push origin main
```
Wait for Render to deploy the new backend route. For SEO, follow MIEZA-SEO-UPGRADE.md to switch GitHub Pages publishing Source to GitHub Actions, then manually run the Mieza storefront and SEO workflow. Leave the existing custom domain and DNS untouched. The featured product selection is live via API; publishing another selection from admin does not require Git push or Pages rebuild.

The frontend preserves the existing SEO metadata, links and a concise trust strip, and moves the marketplace explanation to the visible About section. The temporary homepage hero is removed. The new admin page carries noindex and the Pages artifact includes it without publishing private backend files.

## Verification
- 6 SEO tests, 5 featured-product unit/DOM tests and 1 local Express integration test passed.
- Mongoose schema validation and JavaScript syntax checks passed.
- The local environment lacks a functional Chromium browser; visual and real MongoDB/live Render deployment testing are still needed.
- After deploying, add two genuine products, publish, check that both slides rotate on mobile/desktop, open one product, add to cart and confirm the product and vendor match. Reorder, remove, mark a product out of stock (or use a test product), refresh the storefront, and confirm it's hidden. Clear the slideshow if desired. Confirm previous ordering, tracking, admin and vendor operations still work. Do not place real customer orders solely for testing.
