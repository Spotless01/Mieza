# Mieza × Dawurobo — Phase 1: staging integration and security hardening

**Target meeting:** Tuesday, 12 January 2027 (proposed; confirm with Adwoa).
**Status:** Ready for local regression checks and partner staging credentials. Not enabled for real dispatch or payment.
**Baseline:** Mieza archive dated 29 December 2026. This patch contains only changed project files.

## 1. What this release delivers

The private administrator dashboard now links to **Delivery Partners** on the existing secure admin origin, https://mieza.onrender.com/admin-delivery-partners.html. The backend requires an active owner account, an authenticated MFA session and a same-origin secure cookie. It does not trust the browser's role display. The screen is an owner-only testing workspace; it is not an operational rider replacement.

- Stage-only signed requests: API connection, estimate, create, read, track, cancel. Fixed HTTPS host and operation allowlist; no redirect following. Credentials live only in the backend environment. Short timeout, bounded response, safe error summaries and no raw upstream responses.
- Three synthetic test slots for Accra; no customer or vendor records are read, no Mieza orders are assigned, no production credentials are accepted, and partner wallet spending is not implemented.
- A stable external reference and durable unknown state before booking, per-slot atomic database lock, and duplicate booking prevention. Cancellation is recorded as requested before contacting Dawurobo; read the status to confirm. No automatic retries.
- A standalone webhook endpoint verifies the original request bytes with HMAC-SHA256 and constant-time comparison, refuses tampering, checks a signed timestamp when supplied, and deduplicates signed test/readiness messages in a separate MongoDB collection. Only a receipt hash and minimal metadata are kept. Real order events are acknowledged but cannot change Mieza order state. Never configure a live webhook to this staging-only receiver.
- Partner sandbox state is stored in separate MongoDB collections (DeliveryPartnerSandbox and DeliveryPartnerSandboxReceipt). There is no schema change or data migration for existing orders, products, payments, riders or vendors.
- The new page is copied only to the explicit secure backend bundle; the public SEO build excludes its HTML and assets. The page gets a strict page-specific CSP. Existing legacy admin pages retain their previous compatibility CSP and migration settings.
- Security hardening: reject secret/malformed Mapbox tokens from the public token endpoint, suppress internal error bodies on selected order/vendor/delivery/admin/payment endpoints, reduce sensitive SMS/payment and selected order-log details, validate Paystack webhook signatures and transfer references, restrict legacy uploads to public raster filenames, block symlinks and unexpected asset extensions from public builds, emit HSTS on HTTPS, and ignore common private keys and backup archives in Git.

**Limitations:** this is not a penetration test or an assurance that all security bugs are gone. No production database or partner credentials were used. The automated tests mock Dawurobo and the database where appropriate. The new screen has responsive CSS but browser verification must be performed locally. Dependency advisories and live infrastructure configuration require a separate review.

## 2. Install locally, before committing

Back up the working project securely. Extract the patch ZIP into the Mieza root (the directory containing index.html, backend and seo); allow overwrite of only the included files. Do not replace your environment file.

Run PowerShell from the project root:
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/homepage-loading-layout-check.mjs
node seo/storefront-layout-check.mjs
node seo/indexing-layout-check.mjs
node seo/shop-storefront-check.mjs
node seo/pwa-install-layout-check.mjs
node seo/admin-security-layout-check.mjs
```

Expected automated unit/regression result in the reviewed archive: **135 pass, 0 fail; MIEZA_ADMIN_BUNDLE_OK 49 files.** Browser checks need Chrome/Edge on your computer. Do not run any command with a production environment or customer data.

Stage ONLY the patch manifest, then review `git diff --cached --stat` and `git status`. Do not use git add .:
```powershell
Get-Content MIEZA-DAWUROBO-SANDBOX-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git diff --cached --stat
```
After all checks and review:
```powershell
git commit -m "Prepare Dawurobo sandbox integration and harden Mieza security"
git push origin main
```
Verify the Render deployment and GitHub Pages build both succeed. Do not force production activation. By default, sandbox requests return unavailable and no partner dispatch occurs. The owner page can be opened in the secure portal after logging in using MFA. Confirm it fits 320/390/768/1280px and that disabled controls remain disabled before keys are installed.

## 3. Secret handling — immediate action

The supplied source archive included environment files, Git history and Android signing-key files. These should never be included in a shared source archive or committed. Their contents were not opened or included in this patch. Their presence does not prove a compromise, but review any past sharing and treat live credentials that left your control as potentially exposed. Use a password manager or encrypted offline vault. Never send actual secrets in chat, email, screenshots, public source or frontend code.

1. Audit Git history and remote visibility without displaying secret values. A .gitignore does not remove already-tracked history. If exposure is found, revoke/rotate the affected secret first, then remove sensitive content from repository history with a coordinated plan; preserve backups.
2. Rotate database, SMS, email, cloud storage, Paystack and JWT credentials as appropriate in the respective provider consoles. Verify each new credential in a test environment before revoking the old one; rotating JWT credentials invalidates active sessions and may affect scoped tokens. Do not paste live credentials into source or tests.
3. **Do not blindly rotate MIEZA_ADMIN_MFA_KEY**: this encrypts enrolled administrator MFA secrets and protects recovery codes. If exposure is suspected, plan safe re-enrollment or a controlled key migration and retain secure recovery access. Android release signing keys also require a provider-approved signing-key recovery/rotation process; do not delete or change them casually.
4. Use the existing secure admin portal and enroll ALL admins in MFA. Securely store recovery codes offline. After confirming login and recovery for all intended admins, set existing backend environment flags MIEZA_ADMIN_REQUIRE_MFA=true and MIEZA_ADMIN_COOKIE_ONLY=true (see MIEZA-ADMIN-SECURITY-PHASE2.md). Verify secure portal login and admin functions. Legacy admin access is intentionally left compatible until these migration flags are set.
5. Check MAPBOX_TOKEN and MAPBOX_PUBLIC_TOKEN on Render. The frontend needs a publishable pk.* Mapbox token. Configure a dedicated URL-restricted public token with only required public scopes, via MAPBOX_PUBLIC_TOKEN or the existing MAPBOX_TOKEN. If MAPBOX_TOKEN is a private sk.* key, rotate it and replace it with a valid public key; the endpoint will intentionally return 503 until corrected. Public browser tokens are inherently visible.
6. Use least-privilege MongoDB users, separate staging/production databases, secured provider accounts and MFA, strict allowed origins and a verified proxy topology. Restrict DB network access to permitted deployment egress if feasible. Back up and test restore. Monitor authentication failures, abnormal requests, provider errors, suspicious wallet/payment activity. Current per-process rate limiting is not a distributed DDoS defense: use a shared limiter/WAF if scaling. Run npm audit from backend and review production dependencies before deployment; do not blindly apply forced major-version upgrades.
7. To share source in future, use a clean export of reviewed tracked code or a minimal patch, excluding all .env files, keys, .git, backups, logs, database exports, dependencies and build output. Confirm what is tracked first.

## 4. Dawurobo staging onboarding

Ask Dawurobo for Partner Hub staging access, available scopes, current API schema, a signing key, and a webhook secret. Reference the official docs:
- https://docs.dawurobo.com/docs/authentication-and-signing
- https://docs.dawurobo.com/docs/delivery-orders
- https://docs.dawurobo.com/docs/webhooks
- https://docs.dawurobo.com/docs/get-started

Use a separate staging app/database for initial verification whenever possible. Configure only in the backend environment; never put these in Git or on Pages. The actual portal in this source is fixed to https://mieza.onrender.com; for a separate staging deployment, adapt the existing admin-origin configuration to a verified dedicated origin before using its cookie portal. Alternatively keep the deployed backend's isolated synthetic-only environment gate disabled until the agreed sandbox test window.

| Variable | Value |
|---|---|
| MIEZA_DAWUROBO_SANDBOX | true only during an approved sandbox test; absent/false otherwise |
| DAWUROBO_STAGING_API_KEY | Partner Hub-issued pk_staging_… key, not a live key |
| DAWUROBO_STAGING_SIGNING_SECRET | Corresponding sk_… signing secret |
| DAWUROBO_STAGING_WEBHOOK_SECRET | Separate app webhook secret, maximum 512 characters; do not reuse API/signing credentials |

Set the staging callback to `https://mieza.onrender.com/api/delivery-partners/dawurobo/webhook` only if running on that backend; otherwise use the dedicated HTTPS staging host. Select default signature header X-Webhook-Signature and use the correct staging webhook secret. Run Partner Hub's Test webhook and forged-signature readiness check. Confirm HTTP 204 for valid test and 401 for wrong/missing signature while enabled/configured. The test receipt indicator is informational; actual Partner Hub go-live readiness must be verified there.

1. Sign in as the owner using authenticator/recovery MFA on the secure portal.
2. Open Delivery Partners. Check configured/enabled indicators and test connection.
3. Estimate, Create and Read each of the 3 synthetic slots, Track at least one, then Cancel a test and Read to verify its eventual state. The provider documents that staging bookings do not dispatch riders or send order SMS/webhooks; test events are separately triggered. Test parcel coordinates are intentionally Accra, not evidence of Obuasi availability.
4. If booking is unconfirmed due to timeout, retry ONLY the same existing slot/reference. If the provider says duplicate or conflict, use Partner Hub to look up that exact reference and confirm the booking before doing anything else. This patch cannot automatically recover a remote ID from a conflict. Ask Dawurobo how to resolve it. Do not create new slots or change keys just to avoid a conflict. Do not retry a failed/unknown cancellation blindly; read status and contact partner support. Switching staging API key results in a fresh namespace for slots. Preserve reference history if rotating credentials.
5. If a date is blocked, wait for a valid working date or request guidance; the fixture picks the next working date excluding Sundays but does not know the provider's holiday calendar.
6. Disable the sandbox feature after tests and record results and screenshots without secrets.

## 5. Proposed January meeting decisions (not agreed terms)

Do not assume parcel API functionality equals an on-demand Obuasi food-delivery service. Confirm actual Obuasi operating zones, single-parcel pickups from different vendors, operating days and hours, restaurant meal handling, pickup lead time and end-to-end ETA, dispatch availability, order acceptance/rejection, capacity and intercity delivery. Ask whether an on-demand/same-town API or dispatch procedure exists; negotiate a separate local SLA if necessary.

Commercial: obtain a written business rate card (base, distance, weight, time, peak, cancellation, return and failed delivery fees), rate-change notice periods, who pays at checkout, payment confirmation, reconciliation/invoicing, refunds, liability, declared-value limits, claims and escalation. Dawurobo's documented recipient-pays option concerns delivery fees, not collection of marketplace product revenue. Do not treat Mieza Pay on Delivery as automatically supported by Dawurobo. Discuss how the vendor confirms actual MoMo receipt, how proof/PIN is handled, and who collects product funds if ever agreed. No changes to vendor payment/settlement until explicit agreement.

Operational responsibilities: Mieza owns the order, merchant prep and customer support; Dawurobo handles pickup, in-transit custody and delivery under agreed terms. Confirm dispatch contacts, hours, escalation SLA, unreachable customers, rejected/returned parcels and food safety. Preserve Mieza's existing rider dispatch as a fallback, not simultaneous duplicate dispatch. 
Data-sharing: agree which contact/address/coordinate fields are necessary, who may access them, retention/deletion, securely exchanging keys, incident notification and photo access. Do not publish permanent provider tracking links containing attachments until privacy implications are reviewed and agreed. Do not send passwords, delivery PIN, payment credentials or full customer profiles. Obtain appropriate reviews of regulatory/legal requirements before sharing real personal data.

Technical: request supported scopes and staging access, stable booking IDs and lookup by reference, webhook schema, signature/nonce and retry behavior, live order changes, rider location capability and proof of delivery. Ask about the difference between partner parcel tracking and Mieza's current live rider location/PIN. Confirm how merchant pickup and per-shop orders map to the partner. Define monitoring, outages, manual reconciliation, retry policy and support.

## 6. Phase 2 plan (only after confirmation)

- Implement a provider adapter behind owner-approved per-zone feature flags, with a single assigned delivery provider per order and atomic state transitions. Never create live dispatch from raw browser input.
- Fetch signed server-side quote before checkout, bind the quote to vendor/destination/expiry, display the actual delivery charge and avoid double-collection. Do not accept client-supplied prices.
- Dispatch only after confirmed vendor readiness and required payment state; use durable reference/outbox, no duplicate booking on retries, explicit operator resolution for unknown responses, status mapping and signed raw webhook verification. Reconcile with all order and payment workflows (including existing failure reports).
- Keep delivery and product revenue separate; add settlement/audit controls only after agreed terms. Retain the existing fallback with clear operator procedure, no automatic duplicate rider assignment.
- Run controlled Obuasi pilot with a few approved vendors and agreed service types, measure ETA, successful deliveries, cancellations/failures, disputes and receipts; then review before widening coverage.

Do not run commercial production dispatch merely because the dashboard or simulated tests pass. Live keys, live webhook receiver, customer data mapping, payments and rollout approval are separate deliverables.
