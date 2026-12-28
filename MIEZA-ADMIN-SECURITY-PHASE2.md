# Mieza — administrator security, Phase 2

Baseline: the deployed Phase 1 security patch, commit 3a47f84. This patch does not change customer checkout, vendor or rider authentication, order processing, database records or payment configuration. It adds two MongoDB collections (adminsessions and adminloginchallenges) with expiry indexes. New/changed admin passwords must have at least 12 characters and at most 72 UTF-8 bytes. Existing passwords remain valid.

## 1. Prepare and test (before deploying)

Keep the project and MongoDB backups private and preferably encrypted. Make a fresh backup if production has changed since Phase 1. The temporary database backup user can expire; recreate a limited read-only backup user if needed. Never restore over production to test a backup.

Extract this patch into the existing Mieza project root, preserving directories and overwriting the listed files only. From the repo root in PowerShell:

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/admin-security-layout-check.mjs
node seo/security-layout-check.mjs
node seo/delivery-reports-layout-check.mjs
node seo/broadcast-layout-check.mjs
```

Expected: 93 unit/regression tests, no failures, MIEZA_ADMIN_BUNDLE_OK (45 files), MIEZA_ADMIN_SECURITY_PASS and existing layout checks PASS. The 93 tests and bundle check passed in the build workspace. The new browser check is provided for your Windows Chrome/Edge installation: the workspace's Chromium executable was missing, so browser results have not been verified there. The browser tests use simulated API responses, never real orders, SMS, or payments.

If the check cannot find your browser, set MIEZA_BROWSER to the full path of Chrome or Edge on your PC and rerun. No package dependencies were added. Optionally rerun npm audit --omit=dev from backend.

## 2. Configure the private MFA key on Render

Before deploying the patch, generate a unique, random 32-byte key:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

In the existing Render backend service Environment settings, add **MIEZA_ADMIN_MFA_KEY** with the generated 64-character hex value. Save it in a protected password manager/secure offline backup. Never paste the key in chat, source, Git, screenshots or public build settings. Do not overwrite JWT_SECRET. Do not rotate or remove the MFA key casually after enrollment: authenticator secrets and recovery code hashes depend on it. Loss of this key can make enrolled accounts unusable.

Leave **MIEZA_ADMIN_COOKIE_ONLY** and **MIEZA_ADMIN_REQUIRE_MFA** unset (or false) during the initial rollout. All administrators will need to sign in again because Phase 1 admin token signatures are intentionally retired. Vendor/rider session signing is unchanged. The old public admin sign-in is temporarily allowed, with a link to the new portal.

## 3. Stage, review and deploy

```powershell
Get-Content MIEZA-ADMIN-SECURITY-PHASE2-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
git commit -m "Add administrator MFA, protected sessions and isolated admin portal"
git push origin main
```

Only commit after the tests pass and the staged files match the manifest. The patch includes a generated backend/admin-ui bundle because Render uses the backend as the service root. The backend and GitHub Pages should both deploy from the same commit. Confirm Render's deployment is healthy; do not turn on enforcement yet.

## 4. Enroll and verify from the isolated portal

Open this exact HTTPS address yourself:

https://mieza.onrender.com/admin-login.html

1. Sign in with your existing admin email and password.
2. Open Account security from the dashboard. Session protection should say HttpOnly cookie.
3. Install a trusted authenticator app on your phone if you do not have one. Enter your current admin password and choose Create setup key.
4. In the authenticator app, add a new time-based account manually. Enter the setup key and use the shown Mieza account. Some installed apps can open the provided otpauth link. No external QR-code service is involved.
5. Enter the six-digit code shown in the authenticator app. Save all eight recovery codes somewhere private before dismissing the list. Each code works once. The setup key and recovery codes are not persisted in browser storage.
6. Sign out, then sign in again with the password and a fresh authenticator code. Wait for the next 30-second code if the current one was already used for setup or another sign-in.
7. Confirm the dashboard, order reports, vendor/rider lists, settings, security page, featured products, search visibility, broadcast navigation/preview, and admin alerts work on the new origin. Re-enable admin notifications there; permissions are origin-specific. Do not send test messages to live customers or invoke live financial actions.
8. If you choose to test a recovery code, it will be consumed. Confirm the remaining count in Account security; keep the other codes secure. Verify sign-out. Check normal storefront, checkout, track order and vendor/rider workflows as appropriate.

Existing enrolled administrators always need a factor, even before global enforcement is enabled. Account security can regenerate codes or (only while policy permits) disable MFA after password and fresh-factor verification. Sign-out and password or factor changes revoke previous admin sessions.

## 5. Enforce after confirming access

Ensure every administrator can enroll and knows the new portal address. When the owner has tested a fresh login, saved recovery codes, and confirmed admin workflows, set these two private Render environment variables:

- MIEZA_ADMIN_REQUIRE_MFA=true
- MIEZA_ADMIN_COOKIE_ONLY=true

After redeployment, the old public admin bearer-token sign-in/authentication is blocked server-side. Existing unenrolled admins can sign in on the isolated portal but may only change a temporary password, manage enrollment/profile, or sign out until enrolled. Existing enrolled accounts cannot disable MFA while enforcement is active. Check both enforced behavior and normal owner sign-in. Bookmark the new address.

If something goes wrong during migration, do not delete or reset your production administrator record. Keep the MFA key and backups. Use the verified recovery codes; if an infrastructure issue blocks migration, the owner can temporarily leave the rollout policy flags off while addressing the issue. Treat this as a reduction in security and re-enable enforcement promptly. Reverting the entire patch after MFA enrollment would remove MFA enforcement; prefer a forward fix. If both the authenticator and all recovery codes are lost, use a controlled offline recovery procedure with verified ownership and a fresh backup; there is no public MFA bypass.

## What this patch does and does not do

- Authenticator: standard six-digit, 30-second TOTP, one adjacent step tolerance, database-atomic replay prevention, encrypted account-bound keys, eight high-entropy hashed one-use recovery codes and five-attempt, five-minute sign-in challenges.
- Sessions: isolated signing, server-held session registry, maximum four-hour lifetime, 30 minutes since last authenticated API request, revocation on logout/security changes. Dashboard background polling counts as activity; this is not a guarantee of 30 minutes of human inactivity.
- Portal: separate origin from marketplace, host-only Secure/HttpOnly/SameSite=Strict admin cookie, same-origin authorization marker and mutation checks, explicit static allowlist, no-cache, no-frame and origin-restricted content policy. The backend API and isolated UI still share a Render origin. Existing templates use inline scripts/handlers, so strict nonce-only CSP is future work. Public admin HTML still exists during and after migration; the API controls actual access.
- Password rate limits are per application process; login challenges and factor replays are enforced in the shared database. A distributed gateway rate limit, an independently verified security audit, phishing-resistant passkeys, security event audit logs, a dedicated administrative domain and strict CSP are potential follow-up improvements.
- No new database credentials were requested, no production database was changed in the workspace, no live deployment or penetration testing was performed. No security upgrade can guarantee protection from all attacks.

## Maintaining the isolated portal

When changing any admin HTML, JS or CSS, regenerate the admin-only bundle from the project root:

```powershell
node seo/admin-portal-build.mjs
node seo/admin-portal-build.mjs --check
```

Review and commit corresponding generated files in backend/admin-ui. The public SEO build still publishes only public-root files and excludes backend. Do not copy secrets into any frontend file.
