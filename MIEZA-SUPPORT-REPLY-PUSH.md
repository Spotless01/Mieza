# Mieza targeted customer reply notifications
January 1, 2027 — based on deployed follow-up commit beb9d46

## Behavior
- Reuse existing customer web-push subscriptions and existing backend VAPID configuration (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT). No new SMS service, API key or paid SMS submission is added.
- When a customer enables the existing Mieza notification bell and remembers their chat on a trusted device, Mieza links that chat to the customer's current browser subscription. Existing remembered conversations link when the customer next visits Mieza, not retroactively.
- On a newly saved reply by the assigned, authorized support agent, the backend attempts to notify only that linked subscription. Customer messages, duplicate/retried agent messages and unrelated admin actions do not send reply notifications.
- Title: Mieza Customer Support. Message: Our support team has responded to your message. Tap to continue your conversation.
- Tap opens /index.html#support-chat on the same origin and automatically opens the support widget. The browser's existing remembered-chat capability is used. No secret, chat ID, customer name, order detail or actual message is included in the push notification or link. If the remembered chat is missing/expired, the old chat cannot be recovered.
- The widget indicates when the subscription was linked. No automatic notification permission prompt is added; the existing bell controls permission. If a customer has opted out, does not remember the chat, lacks supported push or has no matching registered subscription, the chat still works and replies remain saved.
- The feature works when the push subscription and browser/OS permission are active, including supported devices when the site is not open. Notification acceptance by the provider is not proof of device delivery, display or reading. Actual delivery depends on browser/OS settings and connectivity. Push is best effort: provider failures do not block agent replies or customer messages; an interrupted process may miss an alert. No uncertain deliveries are retried. Rapid replies on the same browser are limited to one alert attempt per 10 seconds, and pending alerts use the same topic/tag to avoid notification flooding. TTL is at most 24 hours and never exceeds the chat lifetime.

## Security, privacy and compatibility
- A support capability is required for every link/unlink. Server checks the subscription endpoint and both cryptographic keys against an existing, explicitly customer-enabled non-admin subscription. The new link stores only the chat hash and expiration in the existing private subscription record. One chat per device and one device per chat. No arbitrary recipient address or caller-defined push text.
- Existing subscription registration checks and validates HTTPS approved provider hosts, paths, canonical keys and proof of the existing keys; it no longer overwrites a different browser's keys by endpoint alone. A subscription conflict (409) can normally be corrected by turning the bell off and back on to establish a fresh browser subscription. Opt-out unsubscribes and removes the stored subscription (with proof). No public API returns secret subscription or link fields.
- Unchecking Remember this chat or using Forget this chat requests revocation. When the device is offline, browser storage may be cleared before server revocation is confirmed; the widget warns to turn off the bell if needed. Previously queued notifications can still arrive, but contain only generic text. Expired or closed chats cannot send new replies; expiry is enforced at lookup and on the existing chat retention. Provider 404/410 removes only the exact stale subscription.
- Existing admin MFA, support role, order protection, marketing broadcast destinations and internal support SMS alerts are retained. No production order/payment changes. New fields/index are in the existing PushSubscription collection; Mongoose handles the index, no manual database migration. Keep present VAPID and SMS environment settings unchanged. Test the existing marketing bell and admin alerts after deployment.

## Local verification
Extract into the existing Mieza root, replacing included files only. Stop any earlier local preview with Ctrl+C. The local preview script is deliberately excluded from the stage manifest. Do not deploy it.

```powershell
$tests = Get-ChildItem backend/tests -Filter *.test.js | ForEach-Object { $_.FullName }
node --test seo/seo.test.mjs seo/broadcast-ui.test.mjs seo/delivery-reports.test.mjs seo/admin-notifications.test.mjs seo/pwa-install.test.mjs $tests
node seo/admin-portal-build.mjs --check
node seo/support-chat-layout-check.mjs
node seo/support-chat-local-preview.mjs
```

Type the following addresses manually into browser tabs, rather than opening them via an external website:
- Customer: http://127.0.0.1:4179/
- Agent: http://127.0.0.1:4179/admin-support.html
- Simulated notifications: http://127.0.0.1:4179/preview-push.html

The local preview is isolated to loopback, in memory, with sample products, simulated agent authentication and mock push subscriptions. No external push provider, production database, orders, or SMS are contacted. The notification inbox shows mock accepted payloads, not actual operating system notifications.
1. Click Enable preview reply alerts in the yellow local preview bar. (If it was enabled before a preview restart, disable and re-enable to create a new fake subscription.)
2. Open Need Help?, keep Remember this chat checked, send a message, and check that the widget confirms reply notifications enabled.
3. Close the customer tab. Open the simulated notification inbox in the same browser profile, and keep the support dashboard open. Claim the chat and reply.
4. Verify the exact generic notification in the simulated inbox. Tap Open conversation and verify that Need Help? opens automatically and loads the saved reply.
5. Disable preview reply alerts or uncheck Remember this chat; send another agent reply after waiting at least 10 seconds. Confirm that no additional mock notification arrives. Try a separate browser profile and confirm it does not receive this chat's alert.
6. Verify that Assigned, Awaiting customer, Resolved and Closed – no reply still work.
7. Stop preview with Ctrl+C. Fake notifications and chats are discarded.

Development verification: 158 automated Node tests passed, admin bundle check passed, simulated transport HTTP end-to-end passed. The actual responsive browser fixture must run on your computer (Chromium is unavailable in this development environment). Actual provider delivery has not been exercised in this isolated preview.

## Deploy after local approval
```powershell
Get-Content MIEZA-SUPPORT-REPLY-PUSH-PATCH-FILES.txt | ForEach-Object { git add -- $_ }
git status
git --no-pager diff --cached --stat
git ls-files -- .env .env.test backend/.env backend/.env.test
```
Verify stage list, no preview or secrets, then commit/push. Wait for both customer website and Render backend deployment. Production test in a customer browser profile: enable the notification bell (accept browser permission), send a new remembered chat, confirm notification link status, close the site tab, reply from the secure agent inbox, wait for a real operating system/browser push alert, tap and verify the saved conversation opens. Also test opt-out and ordinary marketing notifications. Do not send a broad marketing broadcast just for a test: use an authorized normal broadcast when needed.
