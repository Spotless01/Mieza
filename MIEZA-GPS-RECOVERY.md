# Mieza — GPS capture recovery

Apply this small patch to the project after commit 366f86d (location reliability, map fallback, MoMo checkout, admin alerts and SEO). It does not modify backend code, payments, orders, settings, database, credentials, or notification features.

## What changed
The previous shared picker tried only two one-shot location readings and rejected any reading above 50 m estimated uncertainty. A phone can report an approximate location first and then improve when high-accuracy positioning runs. Vendor registration, customer checkout and rider registration use the same picker, so the regression affected all three.

- A fresh quick fix of 50 m or better is accepted immediately.
- If needed, high-accuracy watchPosition keeps listening to improved fixes, keeping the best valid reading. A precise fix ends capture immediately.
- If the best fix is between 50 m and 200 m, allow a six-second refinement grace period (within the overall 24-second high-accuracy phase). If no better precise fix arrives, accept the best usable reading and display its estimated accuracy. A phone's stated accuracy is an estimate, not proof of an exact door or physical presence; the user should check the displayed area and retry if wrong.
- If the device lacks watchPosition, or the watch throws/reports a transient error, a high-accuracy single-reading fallback is available. Denied permission is not silently bypassed. The full GPS phase is bounded (up to about 32.5 seconds, excluding optional address lookup); the watch stops on completion or deadline and late callbacks cannot overwrite a selected fix.
- If all fixes remain worse than 200 m or no valid fix is obtained, the existing manual map/search option appears. No manual latitude/longitude fields are visible. Search alone does not commit coordinates; the user confirms a map pin.
- Existing coordinate checks, reset of a prior checkout delivery quote, server-side signed quote validation, and rounded area-only label lookup are preserved. The cache-busting script version was updated on all three forms.

## Apply and test locally (PowerShell from Mieza project root)
Extract the patch into your existing Mieza folder, merging matching paths and replacing the listed files only. Do not replace the whole project.

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs seo/location-reliability.test.mjs seo/momo-checkout.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/location-reliability-preview.mjs --check
node seo/location-reliability-preview.mjs
```

Open manually in the browser:
- Vendor: http://127.0.0.1:4180/location?kind=vendor
- Checkout: http://127.0.0.1:4180/location?kind=customer
- Rider: http://127.0.0.1:4180/location?kind=rider

For each form test:
1. Precise GPS: automatic success, no manual map.
2. GPS improves while listening: the first approximate reading improves and capture succeeds automatically.
3. Usable GPS (135 m): automatic success, estimated accuracy shown, no manual map.
4. Very approximate GPS (1200 m), permission denied, and unavailable: only the manual option is revealed; test place search, pin and confirmation.
5. Real device GPS: accept the browser permission prompt. Check that the displayed estimate and confirmed area are reasonable. Local preview uses a sample area label and sample delivery quote; do not use these as real addresses or prices.

The preview uses no production database, payment, SMS, push or order API; interactive manual maps use real public map tiles, search/labels are simulated. Stop with Ctrl+C. Localhost is on the computer running the server. Real iPhones or Android phones need an HTTPS test origin (or a controlled live smoke test); opening a PC's 127.0.0.1 on a phone does not access the PC.

Validation on the development environment: 191 Node tests passed (including new watch, precision grace, timeout, permission and map fallback tests); admin bundle check passed. Preview routes served, inline JavaScript parsed, and all modes were present. Headless visual check could not run because the Chromium binary is missing. Run it on the Windows computer; physical device results are not verified yet.

Once local testing passes and you approve deployment, stage only the patch manifest:
```powershell
Get-Content MIEZA-GPS-RECOVERY-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
```
Do not stage unrelated work, secrets or build reports. Review the staged files before committing or pushing.
