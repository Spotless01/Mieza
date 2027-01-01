# Mieza support inbox follow-up
January 1, 2027 • Based on deployed commit 9d9457c

## Workflow
- Background polling no longer locks the workspace while reading. Only deliberate writes/navigation lock actions; stale background responses cannot overwrite more recent actions. Existing list buttons are retained when their chats remain present.
- Waiting = unclaimed. Assigned = an agent is responsible and can respond. Sending a reply moves the same assignment to Awaiting customer. A new customer message automatically moves it back to Assigned. The owner can supervise the queues; the assigned agent can reply, release, resolve or close without a response.
- Resolved is for issues actually solved. Close – no response is available only in Awaiting customer; allow reasonable time before choosing it (for example, 24 hours). It is manual, not an automatic cutoff. A closed chat remains readable until expiry but cannot accept further messages. The customer can start another chat if necessary. Stale revision requests cannot close a chat after a customer replies.
- New chats offer "Remember this chat on this device" (enabled by default, disable on a shared device). Returning to the same website origin/browser/device can recover the original conversation after closing the tab, while the chat is within its 30-day retention period. A new-reply label appears on return if an unseen support reply is available. Legacy tab-only chats require explicit opt-in to remembering. Browser storage deletion, switching devices/origins or expiry can prevent recovery. Forgetting removes the saved browser credential, not the server transcript.
- No SMS or push notification is sent to the customer by this patch, and there is no guarantee that a customer sees a reply while outside Mieza. Customer notification would require a separate consent-based, verified or securely bound channel. Existing internal SMS alerts to approved support lines are unchanged (new conversations only, existing daily cap).
- Remembering stores only the conversation-specific capability, expiry and last-seen reply ID; no message bodies, passwords, customer contact data or administrator session tokens are saved in persistent browser storage. This is a browser credential: use only on trusted devices. Server-side expiry, hashed capabilities, MFA, role restrictions, message limits, safe text rendering, revision checks and rate limits remain in force. No real payment, order, checkout, dispatch or settlement code is modified. No environment changes or database migration required.

## Install locally
Back up the current Mieza folder. Extract the archive contents directly into that folder (merge/replace included files only). Stop any earlier local preview first (Ctrl+C). The ZIP includes an updated **local-only** preview script, intentionally excluded from the Git staging manifest. It binds only to 127.0.0.1, uses sample products, simulated agent access, in-memory support state and no live database or SMS. Never deploy this preview.

PowerShell from the Mieza root:
```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/support-chat-layout-check.mjs
node seo/support-chat-local-preview.mjs
```
Customer: http://127.0.0.1:4179/
Agent: http://127.0.0.1:4179/admin-support.html

Manual test:
1. Send a customer message with Remember this chat enabled. Close the customer tab.
2. Claim the conversation from Waiting in the agent tab. Wait for several five-second refreshes; check the controls and a typed reply remain usable.
3. Send a reply. Check Awaiting customer; do not resolve.
4. Open the customer website again in the same browser profile. Open Need Help? and read the reply, then respond. Check that the chat returns to Assigned. Send another agent reply.
5. In Awaiting customer, choose Close – no response and confirm. Check it appears in Closed · no reply, not Resolved. The customer can read replies and start a new chat.
6. Start a separate new conversation, claim, reply, and mark genuinely resolved. Verify it is in Resolved.
7. Test turning off Remember this chat, closing the customer tab and visiting again. The browser should not restore that saved conversation (use an ordinary browser, not an already-open tab with its own session). Test at phone-size.
8. Stop the preview with Ctrl+C. Test data is lost; no SMS or live orders are involved.

The full automated Node suite and private admin bundle check pass in the development environment. The browser fixture is included but must be executed on your computer because Chromium cannot run here. No live service changes have been made.

## Deploy only after review
```powershell
Get-Content MIEZA-SUPPORT-FOLLOWUP-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
git ls-files -- .env .env.test backend/.env backend/.env.test
```
Check the staging list before committing. Exclude the preview, any unrelated files, editor settings, .env files and generated reports. Deployment updates both the public site and the Render backend; refresh the client after both are deployed. Retain the existing production support SMS setting.
