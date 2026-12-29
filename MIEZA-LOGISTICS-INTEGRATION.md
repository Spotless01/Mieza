# Mieza Logistics Integration Centre (stage-only)

This incremental patch builds on commit 2a9cbc2. Navigate to Delivery Partners → Logistics Integration Centre in the isolated backend admin portal. It adds a secure staging credential vault for the existing Dawurobo adapter, connection and signed webhook evidence, and manual onboarding checklists for external logistics partners. Other partners stay manual/API pending until a reviewed server-side adapter is available. No generic API endpoint, live dispatch switch, financial action or customer data access is added.

## Installation and verification

This archive contains only changed project-relative files, no dependencies, environment files, signing keys or backups. Extract into the existing Mieza project root; allow overwrites of the named patch files only. Keep existing secrets and uncommitted work intact. In PowerShell from the project root run:

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/delivery-network-layout-check.mjs
node seo/delivery-integration-layout-check.mjs
```

Expected: 148 passing automated tests, 55 bundle files, MIEZA_DELIVERY_NETWORK_PASS and MIEZA_DELIVERY_INTEGRATION_PASS. New browser fixture syntax checked; no functioning Chromium executable was available in the build environment. Run the layout check locally. The tests use synthetic data and fake HTTP dependencies, not Dawurobo's live API or a real settlement account. The tests are not an independent penetration test. Stage via MIEZA-LOGISTICS-INTEGRATION-PATCH-FILES.txt after checks.

## First-time configuration (not needed to deploy the dashboard)

The existing backend environment credential mode continues to work unchanged until the owner explicitly opts into the vault. The new vault needs one independent backend encryption key, configured once in Render's backend environment. Use a secure password manager or local cryptographic random generator to create a new 32-byte random key represented by 64 hexadecimal characters. For local generation without displaying the value in the terminal, use this Windows PowerShell command privately:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

Paste the value directly into the Render secret environment field and a secure password manager backup. Clear the clipboard afterwards (including clipboard history if enabled); do not send it to chat, commit it, include it in screenshots, reuse the admin MFA key, or store it with the database dump. Losing the key makes encrypted credentials unreadable. Do not rerun the generation command for an existing vault unless intentionally replacing the key and re-provisioning credentials.

| Environment variable | Value / meaning |
| --- | --- |
| MIEZA_LOGISTICS_VAULT_KEY | New independent 64-hex-character key; keep securely backed up |
| MIEZA_LOGISTICS_VAULT_ENABLED | true to explicitly select the encrypted dashboard vault; absent or false uses existing environment mode |
| MIEZA_DAWUROBO_SANDBOX | false until Dawurobo confirms staging access and an approved sandbox test window; true only to permit staging tests |

Do not enable the vault if an existing environment-based sandbox has unresolved actions: first turn off the sandbox gate, reconcile, and plan the switch. Explicit vault selection never falls back to environment credentials if the vault is empty, unreadable, or unavailable. Backend gate off always prevents new staging actions. Never remove or restore environment-mode credentials while the gate is on. Production dispatch cannot be enabled by any of these variables.

## Dawurobo onboarding and dashboard use

At the proposed January 12, 2027 meeting, request current sandbox API documentation, staging API key, separate signing secret, separate webhook secret, supported signature/timestamp contract, proof of delivery and reconciliation procedures, and written coverage/operations and fee terms. The existing staging adapter expects a pk_staging_… key and sk_… signing secret; the actual provider credentials and API contract must be verified before use. The vault rejects production-looking keys, custom hosts, and arbitrary settings. Public keys for live systems are not supported.

1. Open Logistics Integration Centre using the owner account with MFA. With vault enabled, set staging credentials in the password-masked form. They travel over the same-origin authenticated admin connection and are immediately encrypted server-side with AES-256-GCM, a random IV and authenticated provider/generation binding. The owner must enter the current admin password and a fresh six-digit TOTP (a login code already used is rejected). Recovery codes are not accepted here. Fields clear on submit/cancel/navigation; no credential values are returned, displayed later, or stored in local/session storage. Browser memory, extensions, underlying operating system, server and password manager must still be trusted.
2. Saving leaves sandbox paused. Once actual staging scope is confirmed, set the backend sandbox gate true, then enable the sandbox from the dashboard with fresh password and TOTP. Run Test API connection. It records a successful response or failed check, not proof of production permission.
3. Share the callback URL displayed in the centre, not the secret. Ask Dawurobo to send a signed test event with a signed timestamp in the existing stage-only schema (test.webhook or readiness.check, ISO timestamp, HMAC header). Timestamped receipts are deduplicated and scoped to current credential generation; missing timestamp or live-order events do not count as readiness evidence. The existing sandbox receiver does not update real orders. The actual provider test event format must be confirmed; if different, adjust and review the adapter.
4. Open Dawurobo sandbox tests, create only synthetic approved test parcels, read/track them, test cancellation and confirm final provider status. Current account booking counts remain associated with API-key namespace, not an assertion of newly re-tested credentials. Health and signed callback evidence are separate scoped records with seven-day retention; current connection status is not continuous uptime monitoring.
5. Record manual partner review checks only after actual confirmation of coverage, commercial terms, privacy, exceptions, settlement process and sandbox requirements. The review is a checklist, never a production sign-off. For other companies, use Add Partner in Delivery Partners and record the review here. Their API adapters must still be developed and tested.
6. Pause sandbox from the dashboard to prevent new actions. Already in-flight requests may finish. Before replacing credentials: pause, wait at least a minute, verify no in-flight, unconfirmed or unresolved bookings, reconcile in the provider portal, and revoke old credentials with the partner. Replacement requires acknowledgment, password and fresh TOTP; credentials are encrypted anew and sandbox paused. Prior booking history is key-scoped. Do not change keys to evade a duplicate booking; contact partner support and reconcile stable references.

## Security and operational limits

- Restricted owner MFA cookie session with same-origin mutation protections; additional password + atomic fresh OTP for save/enable; owner-only emergency pause without repeated OTP.
- Strict field allowlists and optimistic revisions, bounded account rate limits, fixed sandbox endpoint and existing synthetic fixtures, no provider URL entry or wallet scopes. Rate limits are per-process; use shared/WAF protection for scaled deployments.
- Private isolated bundle with strict self-only CSP; no public storefront files contain the integration page or JS/CSS, no credentials returned in JSON or logged by the feature. Separate vault/checklist/evidence collections. Audit records retain the last 30 changes per record, not a compliance-grade immutable ledger.
- Encryption at rest reduces exposure from database-only leakage. It cannot protect against full compromise of the backend, vault key, privileged administrator, or browser. Restrict Render/GitHub/MongoDB access, maintain MFA and least privilege, audit dependencies, back up and exercise recovery.
- No production dispatch, customer orders, third-party payment collection, accounting, invoicing or settlement automation in this patch. Settlement process readiness is a manual review field; existing sandbox and simulated trial outcomes are operational test evidence only.
- Before live activation: approve provider-specific security and commercial terms, independently test the real integration, design safe callbacks and status mapping, authorization, idempotency, unknown outcomes, reconciliation, payment responsibilities, failure handling, controlled pilot and rollback. Only then implement a separate production release.
