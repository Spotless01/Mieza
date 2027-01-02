# Mieza manual map and Ghana place-search recovery — 2 January 2027

## What changed

- Shared manual fallback on checkout, vendor and delivery-rider registration. The existing GPS acceptance, accuracy, timeouts and normal silent success behaviour are unchanged.
- The picker now starts within Ghana instead of zooming into an implausible coarse device fix. It recalculates map dimensions as registration steps and mobile keyboards change. Map tiles are insulated from marketplace-wide image styling. A larger map supports drag, pinch and zoom controls.
- A failed or incomplete tile batch cannot be used to select or confirm a location. A clear message and Retry map action appear if map images fail or take too long. After selecting an area, zoom in and tap the exact spot; search does not itself confirm a location.
- Explicit place searches now combine open-map geocoding, a small verified public place directory and matching approved/active public Mieza shops. Shops are landmarks, not assumed customer destinations. If a full query has no results, shorter searches are offered as explicit buttons. Selecting a town gives subsequent searches a coarse local bias (not exact customer GPS).
- Two public area/landmark centres are seeded: Kyekyewere near Obuasi (Adansi North), and Len Clay Stadium, Obuasi. These are map centres only, not delivery pins. These names are available from the local directory even if Nominatim fails. New Baakoyeden is not hardcoded because its coordinates have not been independently confirmed. It can appear from open-map search or a matching publicly listed Mieza vendor, or be added once a verified public point is available.
- No new paid provider, API key, environment variable, dependency, database migration or policy change. Existing server rate limits, provider kill switch, and safe public field selection remain. No exact device GPS is sent in search requests.
- The user's homepage visual changes, shopping filters, working hours, footer, admin interface, SEO files and payment logic are left alone. The three form HTML files only bump location-picker asset versions.

## Source and coverage notes

The small Mieza local directory in `backend/services/localPlaceDirectory.js` uses published public facts:
- Kyekyewere: GeoNames ID 11779770, https://www.geonames.org/11779770/kyekyewere.html (coordinates corroborated by https://mapcarta.com/35905218 and https://www.mindat.org/feature-11779770.html). GeoNames data attribution: https://www.geonames.org/about.html.
- Len Clay Stadium: OpenStreetMap way 665922963, https://www.openstreetmap.org/way/665922963 (centre documented at https://mapcarta.com/W665922963). Map and OSM data attribution: https://www.openstreetmap.org/copyright.

OpenStreetMap public tiles and Nominatim remain best-effort and are subject to usage policies:
https://operations.osmfoundation.org/policies/tiles/
https://operations.osmfoundation.org/policies/nominatim/

The screenshots do not prove why the map was blank: it could be an inaccurate initial center, tile loading or sizing. The changes address those failure modes, but actual live tiles need a real-device check. There is no claim that every neighbourhood in Ghana is present in open data. Add further public landmarks only after confirming their coordinates with a reliable source or on the ground. Do not add customer or rider addresses.

## Install and verify (Windows)

Extract this patch into the root of your current Mieza project, replacing only its listed files.

```powershell
node --test seo/location-reliability.test.mjs backend/tests/location-lookup.test.js
node seo/location-reliability-preview.mjs --check
node seo/admin-portal-build.mjs --check
```

For the local visual preview:
```powershell
node seo/location-reliability-preview.mjs
```
Open http://127.0.0.1:4180/location?kind=customer in Chrome or Edge, select Permission denied, select Capture location and Choose location manually. This preview uses simulated search results and real map tiles. Search Obuasi, select the result, test the zoom controls and map movement. No production API, registration, order, SMS or payment is submitted. The automated browser check uses a mocked Leaflet tile layer including partial tile failure and recovery.

Full suite:
```powershell
$tests = @(
    Get-ChildItem seo -Filter *.test.mjs | ForEach-Object { $_.FullName }
    Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
)
node --test $tests
```

Agent verification: 213 Node tests passed; 58-file admin bundle check passed. The headless browser check could not run in this workspace because the Chromium binary was missing; complete it on your Windows machine.

After you verify locally and approve the patch for deploy:
```powershell
Get-Content MIEZA-MANUAL-MAP-RECOVERY-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
git ls-files -- .env .env.test backend/.env backend/.env.test
```

Only proceed once the expected list is staged. Both the frontend and Render backend must be updated.

After deployment, check the live website on a device that had GPS difficulty. Try Kyekyewere Obuasi, Len Clay Stadium, New Baakoyeden Obuasi, and Obuasi. For New Baakoyeden, test shorter suggestions and actual public vendor matches if available. The manually selected coordinate must be a point the customer recognizes on a loaded map; check that the delivery fee updates based on the pin. Test vendor/rider registration location selection without submitting fake registrations. If map tiles still fail on a particular mobile network, note the browser/network and whether the Retry map message appears. Do not submit a fake order.
