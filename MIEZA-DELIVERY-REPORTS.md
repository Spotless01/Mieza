# Mieza — Delivery reports and customer restrictions

## Install
This is an overlay patch for the Mieza project after the broadcast and checkout scrolling repairs. Extract the ZIP into your existing Mieza project root (where `admin-dashboard.html` and `backend` are located), replacing only the listed files. No backend changes, database migrations, account updates or live notifications are performed.

## What changed
- The Orders status selector now includes All reported orders, Returning to vendor, Returned to vendor and Unsuccessful delivery closed. Ordinary date/search filters still work and persist when orders refresh.
- A new Delivery reports dashboard section uses the existing authenticated all-orders API. It has all-time report counts and independent status, review, case restriction and search filters. Reviewed, unreviewed and lifted cases remain discoverable.
- Restricted customers are grouped by normalized Ghanaian phone, with the original active restriction cases and counts of verified Pay Now orders that are confirmed paid and delivered. For recovery evidence, an order must have been placed after the newest active review and have a valid delivery date at or after that order's creation. Missing dates, unpaid/cancelled/failed orders, unverified phones, and Pay on Delivery orders are excluded. Older qualifying Pay Now orders appear only in the total, not the subsequent count. These are per-vendor order records, not necessarily distinct checkout sessions.
- Customer orders opens all-time Orders filtered to the exact normalized customer phone (not the vendor's phone). View full order opens the specific order even if existing filters previously hid it.
- Owner and co-founder can manually review and lift restrictions using the existing protected endpoints. Staff can view but not perform these actions. Lifting updates all reviewed active restrictions for the phone and retains delivery incident records and the stored lift date. No automatic lifting or fixed success threshold is introduced. An advance-paid order can have a customer-fault review without imposing a restriction under the existing policy.
- The review form is prefilled for previously reviewed cases and explains that changing a review can reapply restrictions. Dashboard data is refreshed after review/lift. Report controls show loading/error states. No customer information is saved to static files or sent to new services.

## Test before committing (PowerShell at project root)
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs $tests
node seo/delivery-reports-layout-check.mjs
node seo/broadcast-layout-check.mjs
```
The new tests use fabricated data and mocked API responses. The complete automated suite passed 69 tests in the development workspace. The browser layout test is provided for Edge/Chrome on Windows; the development workspace did not contain a working browser binary.

## Stage only these files after the tests pass
```powershell
Get-Content MIEZA-DELIVERY-REPORTS-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
```

After frontend deployment, verify on the real admin dashboard with existing reports. Do not use the lift action on a real customer solely to test it.
