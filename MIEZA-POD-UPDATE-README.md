# Mieza checkout protection and unsuccessful delivery update

## Install
This archive contains only changed/new project files (paths relative to the Mieza project root). Extract over your latest Mieza project, keeping folder paths. Do not replace your .env, database, .git or dependencies. Commit and push the files listed in the archive together; deploy the backend and frontend together. The old checkout cannot submit without the updated SMS verification and signed delivery quote.

## Before live deployment
- Review customer-terms.html and partner-terms-draft.txt with Ghanaian legal counsel, including seller identity/return disclosures, refund handling, privacy and existing partner acceptance.
- Arkesel SMS must work on the Render backend: configure ARKESEL_API_KEY and keep your existing JWT_SECRET. No new external service or dependency is required.
- ENABLE_PAY_ON_DELIVERY must not be "false" to offer POD. It remains opt-in per product. Existing products will default to advance payment unless a vendor edits them, confirms they are returnable and enables POD. Food & Beverages is always advance payment; classification of other perishable/custom items is the vendor's responsibility.
- MongoDB should allow index creation for CheckoutVerification phone/TTL and the Order checkoutId/shopId and restriction lookup indexes. Check backend startup logs for index errors. The OTP verification collection holds temporary challenges with a TTL, five attempts per code and max five sends per phone per day (one-minute resend cooldown); verification lasts 30 minutes. SMS delivery and rates depend on Arkesel.
- In Admin Settings > Terms & Conditions select "Load proposed updated partner terms," review and edit, then Save Settings to publish for new partner registrations. Existing saved terms are deliberately not overwritten. Arrange notice and re-acceptance for existing partners separately.
- A customer must accept the separate Customer Terms and confirm their order in checkout. Customer terms and POD acceptance timestamps, phone verification and order confirmation are retained on new orders.
- Delivery quotes are signed by the server for one hour; recalculate delivery location if expired. No payment processor is added; the customer pays the vendor directly and the rider collects only the delivery fee.
- A returned/failed order is not a successful sale; no automatic reimbursement, penalty, refund or payout is initiated. Admin should document the result and coordinate any money already collected. Restrictions are per verified phone and triggered only by owner/co-founder review that finds customer fault on a POD order. Owner/co-founder can lift all restrictions for that phone. Staff can view incidents.

## Test checklist on staging or with controlled test partners
1. Vendor: edit a returnable non-food product; clear Non-returnable and enable POD; save and reopen. For food or non-returnable, POD is disabled. New products default to advance payment. Test mixed cart and bank vendor (POD unavailable).
2. Customer: place an order using your own phone. Send SMS, enter incorrect and then correct OTP, verify. Confirm customer terms, order details, and POD terms where applicable. Check cart empties after successful order and reference appears. Test Pay Now with a real transaction reference in a controlled test. Move to checkout again only after testing that existing orders are not duplicated.
3. Vendor: confirm prepaid payment only after receiving it, then ready for pickup. For eligible POD, prepare and mark ready; confirm actual product payment only once rider has reached customer.
4. Rider: accept, confirm pickup, review payment. Verify completion is blocked before vendor confirmation, without the correct PIN, or without full delivery fee acknowledgment. Successful delivery records fee collected in cash and vendor product payment separately.
5. Failed delivery: choose report reason. For unreachable/unavailable select at least two attempts and 15 minutes waiting if safe. Record actual fee collected (including zero). Report transitions to returning_to_vendor and creates vendor/admin notifications plus SMS attempts. Completing a failed delivery is blocked.
6. Rider opens return journey, reports arrival. Vendor confirms physical return. Customer tracking shows returned status. Owner/co-founder can record incident review, or document disposition of goods and close as delivery_failed if return cannot be completed.
7. Admin: review customer fault for a new verified-phone POD order, then verify the same phone (including +233/local format) on checkout. POD should be disabled, Pay Now remains available. Lift restriction and verify again. Confirm no completed-sale commission or rider earnings accrue for failed order. Review any actual fees/refunds separately.
8. Confirm admin notification bell and vendor notification bell display incident notices. If admins have push subscriptions, notification service attempts push. SMS and push cannot be verified without your live configuration.

## Local automated test
From the backend directory, run:
    node --test tests/checkout-policy.test.js tests/delivery-safety.test.js

These tests mock SMS and database calls (no live customer messages or money). Live database, actual SMS delivery, device GPS, browser UI, and live deployment are not validated by these tests.
