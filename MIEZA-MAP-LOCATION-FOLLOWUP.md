# Mieza — failure-only location map and place search

Apply this ZIP over the project with the earlier Location / Notifications / SEO patch already installed. It does not deploy anything and does not replace the earlier admin-notification or search-preview corrections.

## Customer experience
- Vendor registration, customer checkout and delivery rider registration use the same GPS capture component.
- Initially the user sees only the GPS capture button. A denied, unavailable, timed-out, unsupported or insufficiently accurate fix reveals “Choose location manually”. Accurate GPS never opens the map or reveals the manual option.
- The user may retry GPS, or open the map, search for a town, area or nearby landmark, select a result to center the map, and zoom/tap the exact location. A search result by itself is not a confirmed location.
- The user confirms the pin, and the app fills its existing hidden coordinates. There is no editable latitude/longitude UI. An optional reverse lookup supplies an approximate readable label; a failed label lookup does not invent an address or replace the exact coordinates.
- Re-capture clears the prior point and any old checkout delivery quote. Rider registration now requires a confirmed location at both the form and API.
- Manual map selection is user-confirmed, not proof the user is physically at the location.

## Security and provider limitations
- Place searches are explicit (no autocomplete), Ghana-filtered, bounded, and proxied via the Mieza backend using fixed HTTPS provider URLs, no redirects, response-size/time limits, and sanitized results.
- Search and approximate reverse lookup share a per-instance upstream budget of one request per 1.1 seconds, a bounded short-lived cache and a per-IP request limit. No lookup history is saved to the database. Only a rounded area is sent to the label provider; the exact pin is still used by registration and delivery pricing.
- The default uses public OpenStreetMap tiles and Nominatim place search. The map needs an internet connection and correct map coverage; there is no guarantee these services will always be accessible. The public geocoder is suitable for modest traffic. Before scaling, use a suitable hosted or self-hosted Nominatim-compatible geocoding service and a shared cross-instance budget. The server owner can configure MIEZA_NOMINATIM_BASE_URL (trusted HTTPS base with trailing slash) or disable place lookups with MIEZA_LOCATION_LOOKUP_ENABLED=false. No new API key is required for the default. Avoid personal data in search queries.
- No payment, SMS, database, production requests or real push are made by the local preview. Interactive map tiles are real; its search results are sample data, and --check uses a deterministic map double.

## Local testing (PowerShell from project root)
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs seo/location-reliability.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/location-reliability-preview.mjs --check
node seo/location-reliability-preview.mjs
```
Preview:
- http://127.0.0.1:4180/location?kind=vendor
- http://127.0.0.1:4180/location?kind=customer
- http://127.0.0.1:4180/location?kind=rider
- http://127.0.0.1:4180/alerts?account=a

1. Precise GPS: capture; manual button stays hidden; continue succeeds.
2. Permission denied: capture; only the manual button appears. Click it. Search Obuasi or KNUST, choose a matching result, and tap your exact spot on the map. Confirm and continue. No coordinates should be displayed.
3. Approximate GPS: repeat the manual flow. Cancel and retry with Precise GPS. The manual option should disappear.
4. Try a search without results, then select an exact point on the map or retry GPS.
5. Test all three interfaces and mobile widths. Stop preview with Ctrl+C.

This environment passed all 175 Node tests and the admin bundle check. The headless browser executable was missing; rerun the visual check on Windows. The preview checks its form fixture, not the live third-party services. Real iPhone behavior and live geocoder availability should be verified after a controlled deployment.

Do not use git add . or deploy until you have checked the staged changes. If neither patch has been committed, stage both manifests together after testing. Keep local preview files, unrelated work, .env and generated build reports out of the commit.
