# Mieza customer support and product sorting
January 1, 2027

This patch is based on the supplied Mieza project dated January 1, 2027. It contains changed files only, not environment files, dependencies, databases, Android signing keys, or generated public deployment output.

## What changes
- A floating **Need Help?** button on the customer marketplace and customer-facing shopping, tracking and catalogue pages opens a welcome and messaging panel. A customer can start a conversation without an account. Call and WhatsApp links use the configured support lines, with 0551836194 as a contact fallback when none are available.
- The default cross-vendor product listing is name A–Z (case-insensitive, with stable tie-breakers); customers can select their own sort, and reset restores A–Z. Shop-specific inventory and hand-curated featured products are not reordered.
- The private **Customer Support** dashboard has waiting, assigned and resolved conversations. An eligible agent claims one conversation, responds and closes it or returns it to the waiting queue. The owner can supervise and reassign by returning conversations to the queue. No checkout, payment, real order, dispatch or settlement behavior is changed.

## Deployment and configuration
1. Back up the project, extract the ZIP contents into the existing Mieza root folder, replacing only the included files, then run the verification commands below.
2. Deploy the changes using the existing GitHub/Render and public-site workflow. Confirm the current deployment. New Mongo collections for conversations and rate budgets are independent of orders.
3. Log into the secure admin portal as owner with MFA. In **Settings**, confirm the primary support phone is 0551836194 (or whichever number you intend to publish). Add your other approved Ghanaian support lines there. Actual support-routing changes require the secure owner MFA cookie. The public fallback number is not itself an alert-recipient record; save an approved number in Settings to make it one.
4. In **Admin Users**, create an individual **Customer support only** account for each team member, with a unique email and matching approved support phone. They should use a strong unique password and complete the required first-login security setup/MFA. Do not share the owner's credentials. Approved staff/co-founder accounts with matching configured phones and MFA can also access support. Removing their phone from Settings or deactivating their account revokes eligibility; the owner can release any abandoned conversation to the waiting queue.
5. Each agent signs in via the secure Render admin portal at https://mieza.onrender.com/admin-login.html and opens Customer Support. Support-only accounts are routed to the inbox; the owner can open it from the dashboard. Keep the inbox open and active when working a shift. Customers receive the agent's reply while the chat is open; both sides poll approximately every 5 seconds while active. There is no guaranteed 24-hour staffed service or SMS-based chat reply.

## Optional SMS notification setup
The inbox works without SMS. For real incoming-chat SMS notifications, first confirm all configured recipients consent to receive internal alerts and review Arkesel costs/balance. Set the Render backend environment variable `MIEZA_SUPPORT_SMS_ALERTS=true` alongside the existing `ARKESEL_API_KEY` and redeploy. No code edit or new API key is needed if Arkesel is already configured. Keep this variable unset or false if you want inbox-only support. The flag is intentionally off by default.

Every newly saved conversation, within the global daily alert limit, attempts one generic SMS to each unique configured support number. It contains a fixed secure portal URL, not customer messages, private data, or a sign-in token. Reply from the inbox, not the SMS application. Follow-up chat messages appear in the inbox, rather than sending additional SMS. SMS submission is best effort, with statuses for disabled, pending, accepted, partial, unconfirmed and limited; provider acceptance is not proof of delivery. There is no automatic retry of uncertain submissions. The 30-conversation daily limit (UTC) means at most 150 recipient submissions for five configured numbers. If alerts are disabled or capped, saved conversations remain available in the inbox.

## Security and operational limits
- Public chat uses a random 256-bit conversation-only capability held in tab session storage, not a general account token. The database stores its hash. Never publish or share the capability. Closing the tab or forgetting the conversation can remove access; a new conversation can be started. No chat transcript is stored in localStorage.
- Support access requires an active authenticated account with MFA and a secure cookie. Non-owner agents must also match an approved contact number. The support-only role cannot access orders, finances, settings, or other admin APIs. Atomic claim, revision and message-ID checks prevent concurrent assignment and duplicate retries. Customer text is rendered as text, not HTML. No attachments in this release.
- Rate limits and global database budgets bound abuse: 500 new conversations per UTC day, 30 SMS-notified conversations per day, 80 messages per conversation and 1,200 characters per message. The waiting and resolved queue views show up to 100 records at a time.
- Transcripts expire 30 days from creation; Mongo TTL cleanup is asynchronous and expired records are excluded by API queries. Chat messages are not end-to-end encrypted and must not contain passwords, card details, OTPs or delivery PINs.
- Real-time chat is polling-based. Resume/refresh after leaving a tab inactive; call or WhatsApp if no agent is available. Accounts with removed support numbers cannot join further chats.
- Production Arkesel delivery, live MongoDB and real customer traffic were not exercised. Run controlled tests with your team before announcing the feature.

## Verify locally (PowerShell)
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/support-chat-layout-check.mjs
```
The Node test suite and private bundle consistency check passed in the development environment. The responsive browser fixture is included and should be run on your computer; the development environment did not have a functional Chromium binary. It uses fake requests, not production services. Set `MIEZA_BROWSER` to a local Chrome or Edge executable if discovery fails.

After reviewing the results, stage only the change list:
```powershell
Get-Content MIEZA-CUSTOMER-SUPPORT-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git diff --cached --stat
git ls-files -- .env .env.test backend/.env backend/.env.test
```
Only after verifying the staging list, commit and push. Do not stage unrelated local changes, credentials or editor/build reports.
