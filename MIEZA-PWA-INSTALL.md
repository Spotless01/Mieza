# Mieza web app installation recommendation

This patch is based on the notification-receipt fix that followed the admin-security phase 2 upgrade. If any of the files in the supplied patch manifest have since been edited, merge the changes rather than blindly overwriting those edits.

## What's changed

- The homepage, vendor storefronts, product pages and the generated public catalogue display a compact, dismissible installation recommendation where appropriate.
- On eligible Chrome, Edge and other browsers exposing a native install API, the Install button opens the browser's real installation confirmation. Only a deliberate tap or click triggers the request. Browser eligibility, platform features, and browser/user preferences ultimately control whether the native prompt is available.
- On iOS Safari, the recommendation explains Share → Add to Home Screen → Open as Web App (if offered) → Add. Other iOS browsers, Android browsers, and supported Mac Safari versions receive appropriate browser-menu guidance. Embedded social/WhatsApp browsers receive guidance to open their regular browser if needed. Desktop browsers without an install API can use the homepage Install Mieza link to see browser-menu instructions.
- Dismissing the recommendation hides it for seven days in the same browser profile when storage is available. Successful native installation suppresses the recommendation for 30 days, and detected standalone application windows never show it. A browser tab cannot always determine whether a PWA has already been installed in another window or profile. The homepage Install Mieza navigation link and app-section action let a visitor choose to install even after dismissal.
- Mieza's existing root manifest identity, icons, service worker, push and live network behavior remain unchanged. This is a Progressive Web App (PWA), not a Google Play or Apple App Store release. The existing app-store waitlist remains. An internet connection is still necessary for shopping and orders.
- The prompt is deliberately absent from checkout, tracking, vendor/rider dashboards and the admin portal. No backend or database changes, new secrets, dependency install or security-setting changes are required.

## Apply and test (PowerShell, project root)

Extract the patch into the existing repository, preserving directory structure (including .github), and replace matching files only. Do not copy a new project over your existing project.

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/pwa-install-layout-check.mjs
node seo/admin-portal-build.mjs --check
```

Expected: 117 tests passing, MIEZA_PWA_INSTALL_PASS at 320/390/768/1280px and MIEZA_ADMIN_BUNDLE_OK 46 files. All 117 Node tests and the admin bundle check passed in the patch workspace. The layout fixture was prepared but could not run there because Chromium's executable was missing. The fixture tests mocked browser installation and real DOM/CSS geometry, not actual OS-level installation.

The GitHub Pages workflow runs the new installation regression tests and builds the public catalogue, which adds support to generated deep links automatically. No generated production catalogue, customer data or environment files are bundled.

After tests pass, stage only the supplied patch files:

```powershell
Get-Content MIEZA-PWA-INSTALL-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git commit -m "Recommend Mieza web app installation across storefronts"
git push origin main
```

## Live device checks after GitHub Pages deploys

1. On an Android phone, visit https://miezadelivery.com in regular Chrome (not a WhatsApp embedded tab), preferably in a browser profile where Mieza is not already installed. If the browser supplies a native prompt event, tap Install and confirm. The browser may need time or engagement before offering native installation. Otherwise follow its menu instructions.
2. Launch the Mieza icon from the phone home screen. Confirm the existing marketplace opens, the install recommendation is absent and search, carts, vendor links and ordering work as before. A real test order is not necessary for checking installation.
3. On iPhone Safari, choose How to install and follow the instructions; use Open as Web App if shown. Confirm the icon opens Mieza and the recommendation is absent in standalone mode.
4. Open a published product or vendor link directly in a supported browser. Confirm the recommendation does not cover search or purchase controls.
5. Dismiss the prompt and reload or visit another marketplace page in the same browser. Confirm it stays dismissed. The homepage menu still has Install Mieza.
6. Verify the admin portal, login/2FA, and notifications remain unaffected.

Do not interpret a missing native prompt as a bug until you check whether Mieza is already installed, whether the browser exposes an install API and whether the browser's menu offers installation. Private browsing and embedded browsers may restrict installation.
