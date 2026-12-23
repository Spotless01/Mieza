# Mieza Customer SMS Broadcast

## Installation
Extract this patch over the **project root** of the Mieza ZIP dated 23 December 2026, replacing matching files. It does not contain database data, credentials, uploads or dependency folders. No npm dependency change is required.

Deploy the backend and GitHub Pages frontend together. The feature creates two MongoDB collections (SmsConsent and SmsCampaign), with unique indexes on the consent phone and unsubscribe token. No old order is automatically enrolled, and existing order / rider / verification SMS, web push, vendor broadcast and R2 media code remain in place.

## Enable paid broadcasts
Keep the existing ARKESEL_API_KEY and approved MIEZA sender. Verify your Arkesel account is approved for promotional traffic, has enough SMS credits and the sender works for that traffic. In **Render > Mieza backend > Environment**, add:
- CUSTOMER_SMS_BROADCAST_ENABLED=true — explicitly enables paid customer campaigns. It is off by default; consent and audience previews remain available while off. Set false to stop additional submissions.
- SMS_BROADCAST_SEGMENT_COST_GHS — optional price per SMS segment in Ghana cedis. Set the actual rate from your Arkesel plan (do not guess). If unset, the admin sees the estimated number of segments and "Not configured" for cost. Cost is an estimate, not a provider balance/quote.

Restart/redeploy the backend after changing environment variables. Do not set the paid-send flag on a local backend using production credentials or production database.

## How to use
1. Customers can tick the *optional* unticked promotional SMS consent at checkout, or visit https://miezadelivery.com/sms-preferences.html (link in the footer) and verify their number. A past customer can opt in without ordering again. The checkout records consent after at least one order has been submitted, without failing an otherwise successful order if preferences are unavailable.
2. The founder opens Admin dashboard > Broadcast Centre > Customer SMS. Customer push and vendor broadcast are still in the same centre.
3. Enter optional address text (latest completed delivery address), minimum delivered order count and last-order time window. Delivered orders only; phone-number variants are normalized, and each eligible phone is counted once.
4. Compose up to 450 characters. Use {{firstName}} if you want personalization; MIEZA and a personal opt-out link are appended. View eligible count, excluded counts, expected segments and estimated cost. A displayed preview has a sample opt-out link, not a real recipient link.
5. Confirm the preview within 10 minutes to queue. The worker sends in small batches, checks consent again before each request, and limits promotional attempts per phone to one per 24 hours. It processes only Mon–Sat 08:00–19:00 GMT (Ghana time). Campaigns still pending after 48 hours are skipped rather than sent as stale promotions. A preview supports a maximum of 500 recipients; narrow the filters for a larger audience.
6. History shows pending, provider-accepted, failed, unknown and skipped counts. Accepted is **not** a delivery receipt; consult Arkesel's delivery logs for actual handset delivery. If a request is interrupted or times out, the job marks it unknown and does not automatically resend. Repeated confirmation of the same preview does not duplicate the campaign. There is no automatic historical consent import.
7. Every actual SMS contains a unique opt-out link. Customers click it and confirm unsubscribe; alternatively they can verify their phone on the preference page. Withdrawal is effective for future sends (a message already submitted to the provider cannot be recalled).

## Testing
From the backend folder:
    node --test tests/*.test.js

For live verification use a phone number you own and a delivered order associated with it. Open SMS preferences and opt in with verified phone; preview a narrowly filtered campaign and ensure only your test number is eligible, then intentionally queue after configuring paid sending. Verify the SMS and unsubscribe link. Confirm that a subsequent preview excludes that number, without changing transactional SMS behavior.

Do not send a live campaign to all customers for testing. Tests are local with stubbed SMS provider and database; no live paid SMS was sent.
