# Mieza security hardening — Phase 1 (28 December 2026)

## Scope and installation

This is a targeted patch for the source in mieza(20261228-005333).zip. It does not contain your database, environment files, signing keys, Git history, Android build outputs or dependencies. It does not change customer-facing branding. Back up the current source and create/verify a MongoDB backup before deploying. Extract the contents (not an extra containing folder) into your existing Mieza project and overwrite matching files. Do not overwrite .env files. Review and stage only the supplied manifest.

## Changes

- Removed legacy unauthenticated shop approval, alternate shop registration and public test SMS API. The legitimate owner/co-founder/staff approval route remains.
- Restricted vendor payout edits to explicit string fields; registered Paystack recipients/subaccounts must be changed through owner/support procedures, not untrusted vendor settings.
- Shop/rider passwords and reset data excluded from JSON and normal query projection. Existing bcrypt password hashes remain valid.
- Owner/admin JWTs use a separate derived signing key, four-hour lifetime and server-side session versions. Disabled accounts, password changes and explicit logout revoke applicable tokens. Temporary-password admin accounts may only access their profile/password change/logout until changed. Logout revokes all active sessions for that admin and removes operational push subscriptions for the account. Admin credentials now use tab-scoped sessionStorage, not persistent localStorage. A new tab may require sign-in again; this is intentional.
- Vendor/rider middleware rechecks approval and suspension on every protected request. Suspending a provider or resetting the password revokes its existing session tokens. Legacy provider tokens are accepted only for untouched session version 0.
- Login/request limits, per-phone existing verification limits, PIN completion limits, upload/registration budgets, bounded request bodies, API JSON error handling, exact-origin CORS allowlist and API security headers.
- New order-access links provide a scoped, expiring grant for one order, both tracking and reviews. The token is stored in a URL fragment then removed and held in sessionStorage. A legacy/order-ID-only link prompts for a verified SMS code on the original checkout phone. Customers do not need an account. New checkout success links and SMS/email links include secure order access. Tokens last 30 days; phone verification allows renewed access. Do not share the private tracking or review link.
- Live tracking no longer reveals coordinates for terminal/returning orders. Public reviews return display fields only; review submission requires an order grant. Unassigned riders receive only order logistics, not the customer's identity/address. Rider earnings are authenticated and restricted to that rider. Owner-only Paystack verification returns limited fields.
- Required registration fees must be verified server-side against Paystack in the selected environment: exact reference, successful payment, GHS amount, purchaser email and globally reserved reference. Free registration still works. Direct vendor MoMo/bank customer payment workflow remains manual; vendors still confirm payment. This patch does not introduce platform payment collection.
- Fixed audited unsafe admin vendor names and rider-photo handlers, cart data rendering and rider text rendering. Versioned the changed browser scripts.
- Added isolated security regression tests, a local browser fixture for tracking/reviews and a vendor-name rendering assertion in the existing delivery reports layout check. Browser mocks use synthetic order IDs, phones and tokens. No production API, database, SMS or payment provider was contacted by the tests.

## Test commands (PowerShell, from the project root)

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs $tests
node seo/security-layout-check.mjs
node seo/delivery-reports-layout-check.mjs
node seo/broadcast-layout-check.mjs
```

Expected automated suite: 82 passed, 0 failed. This patch includes 13 new backend security tests. The automated suite passed in the isolated workspace using dependencies with the matching lockfile. Browser checks require a working Chrome/Edge installation; the Chromium executable in the assistant workspace is broken, so complete those checks on your computer before pushing. Expected success markers: MIEZA_SECURITY_UI_PASS, MIEZA_DELIVERY_REPORTS_PASS, MIEZA_BROADCAST_PASS. If Chrome/Edge is not found set MIEZA_BROWSER to its executable path.

## Deployment

1. Verify your Render JWT_SECRET is a high-entropy private value, never in Git, and make sure the selected Paystack environment and public/secret keys match **if registration payments are enabled**. Registration will fail closed if required payment cannot be verified. If a payment has already been taken and verification fails, contact support; do not pay again automatically.
2. The default CORS allowlist includes https://miezadelivery.com, https://www.miezadelivery.com and https://spotless01.github.io. Optional additional exact origins can be configured with MIEZA_ALLOWED_ORIGINS (comma-separated), e.g. http://127.0.0.1:5500 for a *local* backend. Do not enable broad wildcard access on production. Render proxy trust defaults to one hop when RENDER=true; verify the actual proxy chain before overriding MIEZA_TRUST_PROXY_HOPS. The current rate limiter is per process, so multiple instances require a shared limiter/gateway.
3. Review Git staged changes:
```powershell
Get-Content MIEZA-SECURITY-HARDENING-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
git commit -m "Harden Mieza authentication, order privacy and payment security"
git push origin main
```
4. Confirm both Render backend and GitHub Pages workflow have deployed the same commit. Coordinate during a quiet period because old frontend tracking/administrator pages will not work against the new API until the new frontend is deployed. Admins must sign in again (old JWT format intentionally rejected). Vendors/riders with a revoked session must sign in again. Existing orders and passwords are not reset or deleted.
5. Test: admin login, vendor and rider login, settings, vendor/customer broadcast (do not send live test messages to customers), shop approval for a designated test shop, rider earnings, new checkout in a safe test environment, old order ID SMS verification, secure tracking/review links and owner-only access. Do not test using real buyer accounts or issue charges unless authorized.
6. Run dependency advisory scanning from backend separately: npm audit --omit=dev. No package dependencies were changed; the advisory service was not reachable in this workspace. Review the results before deploying.

## Next hardening phase / limits

- No system is invulnerable. This is a targeted first release, not a comprehensive penetration test or security certification.
- MFA (authenticator/passkeys with recovery), server-managed HttpOnly-cookie sessions on a suitable isolated admin origin, full strict site Content Security Policy and additional safe DOM refactoring are still required. sessionStorage limits persistence but is still script-readable on the same origin. API headers do not configure the GitHub Pages frontend. Admin passwords should be unique/strong; do not expose the signing secret.
- Rate limits are per process; add persistent/distributed limits, security event logs, Cloudflare protection, monitoring, alerting, infrastructure access reviews, production backup/restore testing, dependency checks and a staging penetration test. Confirm that Mapbox frontend token is public and URL-restricted, R2 access is scoped, and database network/access rules are restricted.
- Vendor payment details needed for direct customer payment remain intentionally available to the checkout workflow. A future effort should restrict access to a verified checkout session or migrate payments to a properly integrated provider. Order access grants are bearer credentials, expire after 30 days and can be renewed through verified SMS; shared links can be used by the recipient until expiry. Rotating JWT_SECRET invalidates sessions, quotes, verification codes and order links; handle rotation during planned maintenance.
- This patch does not implement a Security Centre UI, MFA enrollment, complete financial reconciliation, payouts replay reconciliation, distributed anti-abuse protection or every possible XSS remediation. Do not enable anything that sends unsolicited marketing SMS.
- No live hosting settings, production credentials or production database were inspected/modified.
