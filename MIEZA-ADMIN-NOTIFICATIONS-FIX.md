# Mieza — persistent administrator notification read status

Baseline: Phase 2 deployed as commit 05daef1. This patch does not change the new
administrator sign-in method, MFA settings, Render environment variables,
customer notifications, vendor alerts, or rider alerts.

## Cause and change

Previously the admin badge was calculated from historical server alerts minus a
browser-local list of dismissed IDs. Browser storage is specific to an origin
and browser, so the new Render administrator portal cannot read the old
marketplace origin's local dismissal list. Reading or attending an order outside
the notification panel also does not automatically acknowledge its notification.

This patch stores a receipt per administrator and notification in MongoDB's
adminnotificationreceipts collection. The API derives the account ID from the
existing administrator middleware, verifies that submitted IDs are actual
eligible notifications or pending approvals, saves only that administrator's
receipt, and filters previously read alerts from subsequent responses. Repeated
dismissals are idempotent. A new notification remains unread even when an earlier
notification for the same order was read. The existing newest-100 order alert
and newest-20 pending ride limits are preserved; the count reflects the alerts
actually shown. Previously dismissed notifications in same-origin browser
storage are migrated when possible. Cross-origin browser storage cannot be
migrated automatically.

The dashboard now offers **Mark all shown as read** (with confirmation) for the
current displayed list. It does not acknowledge alerts arriving after the
button is pressed. Opening details successfully or using the individual dismiss
button also persists read status. A failed save leaves the alert visible and
offers a retry. No notifications, order records, financial records, incident
reports, or approval states are deleted or modified by reading a notification.
Read status is per administrator rather than globally shared across staff.

## Apply and test before deployment

Extract this ZIP into the existing project root, preserving directories. Run:

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/admin-notifications-layout-check.mjs
node seo/admin-security-layout-check.mjs
node seo/delivery-reports-layout-check.mjs
node seo/broadcast-layout-check.mjs
```

Expected: 105 automated tests pass, MIEZA_ADMIN_BUNDLE_OK 46 files and
MIEZA_ADMIN_NOTIFICATIONS_PASS at 320/390/768/1280 px, alongside the previously
passing security, report and broadcast checks. The unit/regression and bundle
checks passed in the workspace. The browser check could not be executed in the
workspace because its Chromium executable is missing; run it on your Windows
Chrome or Edge installation before committing. Tests use simulated API and DB
records and do not affect production.

## Stage, commit and deploy after tests pass

```powershell
Get-Content MIEZA-ADMIN-NOTIFICATIONS-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
git commit -m "Persist admin notification read status across sessions"
git push origin main
```

The patch includes the matching copies in backend/admin-ui. Do not change or
disable the Phase 2 security variables. Wait for Render deployment to succeed.

## Live confirmation

1. Sign in to https://mieza.onrender.com/admin-login.html with MFA.
2. Open Notifications. Any old alerts from the original marketplace origin may
   still appear this one time. If you have indeed attended all of those alerts,
   click **Mark all shown as read**, confirm, and verify that the badge drops to
   zero (or the count of alerts that arrived during the operation).
3. Sign out, then sign in again with a fresh authenticator code. The old alerts
   should stay read. You can verify from another browser too.
4. New orders and other new alerts should still appear normally. Reading a
   notification does not resolve its associated order, review, or approval.
5. Never dismiss alerts solely to clear the badge if they still require action.

No manual database operation is required. The app creates read receipts on
acknowledgment, without clearing or rewriting the existing notifications.
