# Mieza — shopping location filters and rider profile repair

This patch is based on the supplied mieza(20270102-003214).zip, after the successful GPS recovery and confirmation cleanup. Merge the files into the existing project; do not replace your whole repository or upload any secrets.

## Shopping experience
- Country, town/region and distance are draft inputs until Apply filters is explicitly pressed (or the form is submitted with Enter).
- Successful application closes the filter panel, retains the active location in its summary, announces the actual number of matching products and adds a removable location filter chip. Product cards, vendor directory, search suggestions and category counts respect the same applied location.
- Use my location reuses the tested bounded GPS capture with progressive high-accuracy improvement. A successful capture defaults to 10 km when no distance was chosen, but does not change results until Apply filters. Town and distance can be combined.
- A distance cannot silently apply without valid GPS. Denial, failure, and late callbacks do not overwrite an applied filter. Search by town remains available. Distances are straight-line estimates, not delivery routes.
- Reset filters clears the shopping location, saved town, GPS and distance without resetting category/search. The marketplace's Clear filters button still resets all filters and alphabetical sort. An empty result is reported only when catalogue data has loaded.
- Town search uses the vendor's saved location label, with comma-separated terms allowed in either order. Vendors without valid GPS cannot be included in a distance-limited result.
- Privacy decision: only the country and entered town/region are saved to the browser. Precise GPS coordinates are used in page memory, not persisted, sent to the backend, or used as a checkout location. Distance must be selected again on a later visit. Recommended/nearest sorting can still use a GPS fix with Any distance. Existing checkout, registration, payments, push and support remain unchanged.

## Delivery rider profile
Registration stores currentLocation as an address string and currentLatitude/currentLongitude separately. The admin API already returns those fields; the profile previously expected currentLocation.address/latitude/longitude. The private admin renderer now understands the actual stored shape and also handles older nested objects. The displayed location is labelled Registered Location, not live tracking. A validated saved coordinate pair enables Open Map; a missing or invalid pair does not. Existing riders with valid saved coordinates should display correctly without re-registering. Missing database data cannot be recovered by a frontend fix. No schema migration, new public endpoint, environment variables or changes to authorization are required. Both admin source and Render's isolated admin bundle are updated.

## Local tests (PowerShell from project root)
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs seo/location-reliability.test.mjs seo/momo-checkout.test.mjs seo/shopping-location.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/shopping-location-preview.mjs --check
node seo/shopping-location-preview.mjs
```

Open manually in Chrome:
- http://127.0.0.1:4182/shop — test town filtering, Apply, product counts, collapsed summary, Reset, GPS simulation and denied permission. There are three sample products: two Obuasi listings, of which one has stored GPS; one Accra listing.
- http://127.0.0.1:4182/rider — test saved, legacy and missing-GPS sample profiles. Map links are intentionally prevented from navigating in preview.

The preview serves real homepage markup/CSS/controller and the real rider-profile renderer using only synthetic records. No production API, real admin session, order, payment, SMS or push call. Real device GPS mode uses browser permission; the computer's localhost cannot be opened from a phone using the same address. Physical iPhone GPS and actual rider records must be verified after a controlled deployment. Stop preview with Ctrl+C.

200 Node tests passed and the 58-file admin-bundle check passed in development. Both preview routes loaded and their inline JavaScript parsed. The headless browser check could not run in this environment because the Chromium executable is missing; run it locally before deploying.

## Stage and review only after local testing
```powershell
Get-Content MIEZA-SHOPPING-LOCATION-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
```
Check staged paths and do not stage unrelated modifications, .env, editor folders or generated build reports. Do not deploy until tested and approved. GitHub Pages serves the homepage; the private admin bundle deploys with the backend on Render. Verify both deployments before checking live behavior.
