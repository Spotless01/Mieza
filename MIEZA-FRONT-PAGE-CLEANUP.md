# Front-page app promotion cleanup

Based on the deployed PWA install update (b77247a). Apply only if the listed files have not been independently edited since that update.

- Removes the entire old mobile app promotion section, including Google Play/App Store coming-soon copy, launch email form and illustrative mobile-phone graphic. Removes only the corresponding client-side waitlist submission handler.
- Keeps the existing automatic installation recommendation and navigation action. Adds a compact Install Mieza link within the existing footer's Explore column so installation is accessible even after dismissing the recommendation. Both links hide in detected installed mode, using the existing install controller. No extra section or empty space remains.
- Real store installation support, existing manifest, service worker, browser permissions, admin bundle, payments and backend are unchanged. Existing waitlist entries are retained; the API has not been disabled.
- Updates regression tests to check the actual homepage menu and footer and ensure the obsolete section and form are absent.

## Apply and test

Extract into your repository, preserving paths and replacing only matching files.

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/pwa-install-layout-check.mjs
node seo/admin-portal-build.mjs --check
```

Expected: 118 passing tests, layout pass at four viewport sizes, admin bundle OK (46 files). In the preparation workspace all 118 Node tests and the admin bundle check passed; the browser executable was missing, so run the updated browser layout check locally.

```powershell
Get-Content MIEZA-FRONT-PAGE-CLEANUP-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git commit -m "Remove obsolete app-store promotion from homepage"
git push origin main
```

After Pages deploys, confirm the obsolete section is gone, Install Mieza remains available in the navigation and footer in a normal browser, and the installed app doesn't show either install link. No backend redeployment or database change is required for this patch.
