# Mieza — simpler Mobile Money checkout

Apply over the previously installed Location / Notifications / SEO and Map Location Followup patches. This update changes only checkout and related payment confirmation/notifications; the map and admin updates are preserved.

## Customer and vendor experience
- Pay Now by Mobile Money: pay the displayed product amount directly to each vendor, keep the payment receipt, tick the existing payment confirmation and place the order. No Mobile Money transaction ID field.
- Mieza still displays its own optional reference to use when sending payment and includes it in the order. It is a lookup aid, never a transaction receipt.
- Advance bank transfers still require a bank transaction ID. Mixed carts show the input only for the bank vendor. Pay on Delivery remains unchanged and available only for eligible MoMo orders.
- New orders remain awaiting vendor confirmation (or awaiting customer payment for eligible Pay on Delivery). The vendor must independently match the receipt to the correct order and confirm payment in their dashboard before preparing advance-payment orders. The rider still cannot complete delivery before product payment is confirmed. The customer's checkbox is a declaration, not proof of payment.
- The API stores the declaration time, does not accept client-supplied confirmed statuses, keeps older clients that supply references compatible, and validates both reference fields. Older stored references remain visible when present; no existing records need migration.

## Local regression tests (PowerShell, project root)
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs seo/location-reliability.test.mjs seo/momo-checkout.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/momo-checkout-preview.mjs
```

Open http://127.0.0.1:4181/?kind=momo in your browser. The existing checkout form is used with sample data and the real customer-side scripts. Click Send SMS code, enter 123456 and verify. Set delivery location (simulated GPS). Check the payment acknowledgment and customer terms, then confirm the order and submit. The checkout should succeed without a transaction ID. No SMS was sent and no real order was created.

Try http://127.0.0.1:4181/?kind=mixed to verify that only the bank vendor requires a demo bank transaction ID, and http://127.0.0.1:4181/?kind=bank to verify the bank-only flow. For eligible MoMo products, Pay on Delivery should not require the paid checkbox or a transaction ID.

All 185 automated tests pass, admin bundle check passes, and the three preview HTML routes and scripts were validated. A real browser was unavailable in the build environment; verify the UI in your own browser before deploying. The preview has a strict loopback-only fixture and blocks real API, SMS, payment and push requests. Never transfer actual money to test details.

## Deploy only after testing
If all three patches are still uncommitted, stage their manifests together:
```powershell
Get-Content MIEZA-LOCATION-RELIABILITY-PATCH-FILES.txt, MIEZA-MAP-LOCATION-FOLLOWUP-PATCH-FILES.txt, MIEZA-MOMO-CHECKOUT-PATCH-FILES.txt | Sort-Object -Unique | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
```
Do not stage unrelated work, credentials, or build reports.
Ensure the backend deployment containing this change is live before using the updated production checkout; an old backend would still require a transaction ID. No new environment variables or database migration are needed.
