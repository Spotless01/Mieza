# Mieza Delivery Network — partner directory and routing simulations

## Scope and safe defaults
This patch builds on the existing Dawurobo sandbox. It adds a reusable owner-only partner directory and planning simulator. Dawurobo and Mieza Riders start as unconfigured directory entries. Neither changes the existing rider workflow. New logistics providers may be added as a manual partner or API integration pending; their names are stable and they start disabled. No third-party credentials, arbitrary server URLs or live dispatch switches are accepted by this feature.

- Save the partner, then edit and explicitly enable **planning** after entering exact directional town-to-town coverage.
- Local parcel and food use the same town; intercity parcel uses different towns. Enter both directions separately if supported. Rates and min/max delivery time are manually maintained, not live quotes. Unknown estimates are supported but excluded from comparison.
- In the simulator, choose the route, service and lowest fee or earliest maximum ETA. Compare the eligible partners and select the recommendation or a specific partner. A simulation records a snapshot; it never creates a marketplace order or triggers a provider/rider.
- Record a simulated success, simulated failure or cancellation. After a failure, simulate fallback to another currently eligible, previously unattempted provider; at most five attempts per trial. Never auto-switch a real delivery on a timeout.
- Trial results show summary counts for the latest 30 trials, not actual delivery performance or profit. No real payment, commission, reconciliation or settlement is changed.
- The separate Dawurobo sandbox still has its existing configuration and staging-only restrictions. No other company's real API is connected by this patch.

## Security and privacy
Only the isolated backend admin UI displays this feature; all data routes enforce authenticated owner role, an MFA-enabled cookie session, existing origin/CSRF protections and account-keyed throttling. The page uses self-only external JS/CSS CSP, no third-party resources, and no unsafe markup rendering. Input allowlists, bounded routes, safe integer pesewas, strict state transitions and optimistic revisions reject unsupported fields and conflicts. Simulation UUIDs and intent fingerprints provide deduplication on retry. Audit details and fingerprints are excluded from output. The database uses dedicated planning collections, not the existing live order or payout records. No credentials, addresses, phone numbers, tracking data, or payment details should ever be entered in the planner: use town names and indicative fees only. No API endpoints contact a provider from this layer. The audit history is bounded (last 30 changes per record), not an immutable compliance log. The automated suite is not an independent security audit.

Every new provider API requires a separately reviewed server-side adapter, dedicated restricted credentials, fixed verified destinations, no redirects, authenticated callbacks, replay/duplicate and uncertain-outcome handling, and staging tests. Before production dispatch: agree coverage and commercial terms, food/parcel capabilities, customer consent and data-sharing controls, proof of delivery, return/cancellation and cash/payment reconciliation, incident escalation, and a rollback procedure. Then test end-to-end in an isolated staging environment and run an explicitly approved limited pilot. Live activation is deliberately not available in this release.

## Installing the patch
This archive contains only changed files at project-relative paths. It contains no .env files, dependency directories, database snapshots, signing keys, .git folder or production settings. Do not replace the whole project. Keep an offline secure backup of existing local secrets and uncommitted files. Extract into the existing Mieza root and allow overwrite of the listed patch files only. No new environment variables or dependencies are required for the directory/simulator.

Run from the Mieza root in PowerShell:

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/delivery-network-layout-check.mjs
```

The full automated test suite passed 141 tests; the admin bundle matched 52 files. Browser checker syntax was validated but the build environment lacked a functioning Chromium executable. Run the browser checker locally with Chrome or Edge. Expected marker: MIEZA_DELIVERY_NETWORK_PASS. The checker is fixture-only and does not access the real backend. If the browser isn't found, set $env:MIEZA_BROWSER to its installed executable path.

After verification, stage only files from MIEZA-DELIVERY-NETWORK-PATCH-FILES.txt and review the diff. No .env or key files should be staged. Deploy using the existing workflow, then sign into the backend admin as owner and open Delivery Partners. The directory and simulator are safe planning features, not live dispatch controls.

## Safe future source archives
Make a clean source-only ZIP (for tracked code, `git archive --format=zip --output=../mieza-source.zip HEAD`); do not upload .env, .env.test, private signing keys, keystores, backups, .git, or node_modules. git archive includes only tracked files, so first verify no secrets are tracked; uncommitted work is not included. If any secrets were shared outside intended secure storage, follow the provider's rotation process and replace the values privately in local/deployed environments. Never share the raw values in chat.
