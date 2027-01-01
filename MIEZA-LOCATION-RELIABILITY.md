# Mieza — location, admin alerts and search reliability (2027-01-01)

Based on `mieza(20270101-214707).zip`. Targeted source patch only. Do not replace the entire project or copy production credentials into a preview.

## Changes

- Vendor registration and customer checkout share a location picker. It requests a fresh low-power fix first, then a high-accuracy fix when needed. Each attempt has a hard deadline; denied permission stops the GPS attempts. A fix within 50 metres can be accepted, otherwise the customer must confirm an exact map point or enter coordinates from a map app. No guessed coordinates are submitted. GPS errors are inline and include iPhone permission guidance.
- Manual map loads only on request using Leaflet 1.9.4, pinned with the official integrity hashes, and OpenStreetMap tiles. Coordinates can be entered even if the map cannot load. Address lookup has a 6-second deadline and is not a prerequisite for confirmation. An optional landmark label uses plain text. GPS/reverse geocoding may be limited by device settings, browser policies, mobile signal, or third-party tile availability. The preview supports testing without any of those services.
- Checkout invalidates the previous signed quote and payment details when the location changes. Delivery quote and payment API calls have bounded deadlines. Existing SMS verification, product and payment eligibility checks, and signed quote requirements remain mandatory. The backend validates coordinate types and bounds for registration, delivery quotes and orders; no arbitrary geographic service-area boundary is assumed.
- Admin alert preference is saved per verified administrator and browser. The first time after upgrade, enable admin alerts once (the old global preference was not safely attributable to an individual account). On logout, existing account sessions and push binding are revoked; logging back in to the same account attempts to restore that device's saved preference. Other accounts do not inherit it. Explicit opt-out persists. Failed restoration is shown as pending, not enabled. New registrations are tied to the authenticated account and session version, and revocation requires subscription proof. Operational push now carries a generic lock-screen alert; order details remain in the protected dashboard. Already-in-flight notifications cannot be recalled. Existing devices with legacy subscriptions must re-enable once. Customer support reply push remains separate.
- On the homepage, 24/7 online availability is distinct from vendor opening hours and delivery/service availability. Transient loader/error content is scoped with `data-nosnippet`; live product and service listings remain crawlable. Service load failures now offer retry and catalogue links instead of implying the business is closed. Homepage, product and shop requests allow 75 seconds for slow backend responses; homepage catalogue fallback remains available after 10 seconds. Current package does not advertise unlaunched Play Store/App Store apps on the homepage.
- No production settings, secrets, database migrations, real order, SMS or push operations were run. MongoDB will store the new optional admin subscription version when the browser re-registers. Keep existing VAPID configuration.

## Apply

1. Stop any local preview. Back up your current project.
2. Extract the patch ZIP into the **existing Mieza repository root**, replacing only matching files. The ZIP contains project-relative paths and a manifest. Do not extract into a nested folder.
3. From PowerShell in the repository, run the tests below. If dependencies are absent, first run `npm ci --prefix backend`.

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs seo/location-reliability.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/homepage-loading-layout-check.mjs
node seo/location-reliability-preview.mjs --check
```

Expected: 168 passing tests and 58-file admin bundle. Browser layout checks need an installed Chrome or Edge. Set `$env:MIEZA_BROWSER` to the executable path if not auto-detected. In the authoring workspace, all 168 Node tests and the admin bundle check passed; the browser executable was absent, so browser layout tests **still need to be run by you**. The preview server returned HTTP 200 for all three pages and assets.

## Safe interactive local preview

```powershell
node seo/location-reliability-preview.mjs
```

Type these addresses directly into the browser (not into the terminal):
- http://127.0.0.1:4180/location?kind=vendor
- http://127.0.0.1:4180/location?kind=customer
- http://127.0.0.1:4180/alerts?account=a

The preview exercises the shared components with mock data. It is not a full production checkout, browser push simulation notwithstanding. There are no real API calls, payments, database writes, SMS or push sends. Opening the optional manual map requests pinned Leaflet assets and OpenStreetMap tiles; no real geocoding requests are made in preview. Real-device GPS mode prompts for local browser permission. Localhost is not reachable on a separate phone; test actual Safari only in an HTTPS test environment or after an approved deployment.

1. Pick "Permission denied", click Capture location, confirm permission guidance and manual input are shown.
2. Enter invalid coordinates: confirmation must be refused. Enter sample latitude 6.2 and longitude -1.67, then Confirm location. Continue must accept the confirmed point. The checkout preview shows a clearly labelled sample fee.
3. Select "Approximate GPS": it must not silently confirm location. Choose the exact map point or enter coordinates manually. Select "Precise GPS" and try again; or "Real device GPS" for actual permissions.
4. Under admin alerts, enable, simulate logout/login, verify automatic restoration. Switch account; its preference must not be inherited. Switch back, disable, and simulate login once more; it must remain off.
5. Stop the server with Ctrl+C.

## Deploy only after local checks pass

Stage only the patch manifest (not unrelated migration scripts, build reports, editor settings or secret files). Review before committing.

```powershell
Get-Content MIEZA-LOCATION-RELIABILITY-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
git ls-files -- .env .env.test backend/.env backend/.env.test
```

Do not commit until reviewed. Then deploy backend and frontend via the existing GitHub/Render workflow. After both deployments succeed, test a real iPhone using Safari and (if relevant) the Home Screen app with permission allowed, approximate and denied. Use a test vendor/test order only with permission. Verify that the signed delivery quote is recalculated on changed coordinates. In the protected admin portal, enable alerts once, log out, log back in, verify enabled, and test an authorized operational notification without involving an unrelated customer.

For Google Search, open Search Console → URL Inspection → Test live URL for the homepage and catalogue → Request indexing. Re-submit the sitemap if needed. The updated descriptions and scoped preview controls do not guarantee that Google will immediately change an AI Overview. Leave authentic outage, loading and retry information available to customers.
