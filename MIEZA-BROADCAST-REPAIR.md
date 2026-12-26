# Mieza Broadcast Centre and customer SMS audience repair

Source: the Mieza ZIP dated December 26, 2026 (10:58:38). This is an overlay patch, not a full repository. Back up local changes before extracting it at the same project root that contains `index.html`, `backend/` and `seo/`. Replace only matching files. The patch contains no environment files, credentials, database exports, dependencies, Git history or media.

## What changed

- Broadcast Centre is the sole tab/visibility/scroll controller. Push and vendor panels no longer register competing handlers. The active broadcast is a separate workspace while open; closing it restores the previously selected dashboard view. Navigation to other dashboard sections and admin notification jumps also restore the dashboard. Form drafts survive tab changes. The reflow/scroll is anchored to the broadcast centre after the panel is shown.
- The original push send validator allowed only home and legacy product URLs, returning a plain HTTP 400 for the new catalogue path. The backend now accepts exact public Mieza destinations: home, legacy product/shop links, generated catalogue product/vendor/service/location/category paths and the listed public pages. Same-origin links are normalized to relative paths, with query and fragment preserved. External, private, malformed and arbitrary file paths are rejected. Existing service-worker navigation already supports these paths and admin alerts; no service-worker modification is needed.
- Push errors show actionable JSON messages and HTTP codes if a legacy/non-JSON backend responds. Provider acceptance, failure, expired subscriptions, rejection and unconfirmed requests are counted separately. Provider acceptance is not a handset delivery receipt. Interrupted submissions may have sent to some subscribers; check logs before retrying.
- Customer SMS already supported verified explicit opt-in from previous customers without another purchase. The new read-only audience overview immediately counts unique phone numbers from delivered orders: subscribed, not subscribed, opted out, currently eligible and recently contacted. The owner can copy the opt-in link at any time. Customers can reach the preference page from homepage navigation and the tracking page. Existing valid consent is recognized automatically in campaign previews; no repeat order is required. Previous purchases alone are not consent. Opt-outs remain excluded; verified consent, cost preview, owner confirmation, SMS daily limits, sending hours and unsubscribe protections are unchanged.
- A stale delivery estimate test fixture now provides the existing product page's `document.body.dataset`. No production product code was changed.

## Installation and publishing (PowerShell)

From your Mieza project root after extracting the patch:

```powershell
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs backend/tests/*.test.js
node seo/broadcast-layout-check.mjs
Get-Content MIEZA-BROADCAST-REPAIR-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git commit -m "Repair broadcast navigation and catalogue notification links"
git push origin main
```

If Node on Windows does not expand the wildcard, use:

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs $tests
```

The browser check uses Chrome or Edge (set `MIEZA_BROWSER` to the full executable path if it is not detected). It runs on localhost with simulated API responses, fake admin token and no production network access. Unit tests also stub providers/database. All 63 unit/regression tests passed in the test workspace. A real-browser layout run could not start in that workspace because its Chromium executable was missing; run the included browser check on your Windows machine before publishing. No production message was sent.

Both the backend (Render) and frontend (GitHub Pages) must deploy the new commit. Check the Render deployment first, then the Mieza Pages Actions run. Neither a database migration nor a new dependency is required. Do not change the existing VAPID or Arkesel credentials just for this patch.

## Verification on your phone

1. Log in as founder. Open Broadcast Centre, switch between Customer SMS, Customer push, Vendor broadcast, then close and re-open. The selected panel should stay at the broadcast form, not jump to business statistics. Check draft text is preserved.
2. The exact generated product URL from your video should now be accepted. A broadcast to all subscribers is a live action: do NOT send a test to your full audience. The local tested provider was simulated. If necessary verify a deliberately selected real campaign and inspect its reported counts; if a send fails, note the detailed error and Render logs rather than repeatedly retrying.
3. Customer SMS > Previous customer SMS audience: check counts, copy the preference link, and verify a phone number you own on the preference page. If that phone has a delivered order, explicitly opting in should appear in the counts/preview without a new order. Unsubscribe and refresh; the number is excluded. Other order and delivery alerts are unchanged.
4. Existing paid customer SMS sending still requires `CUSTOMER_SMS_BROADCAST_ENABLED=true` on Render and the existing approved Arkesel credentials/credits; leave this disabled if you only wish to preview. Do not enable on a local backend pointed at production. Never bulk-enrol historical buyers or send promotional SMS without recorded consent.
