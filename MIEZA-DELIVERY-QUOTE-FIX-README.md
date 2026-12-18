# Mieza delivery quote expiry fix

## Root cause

Checkout already expected `/api/delivery/calculate` to return a signed `quoteToken`, and the order-creation route required that token. The delivery calculation route returned the delivery fee and commission details but did not issue or return the token. As a result, checkout submitted an empty token and the order route treated it as an expired quote, even when the customer had already captured a valid delivery location.

## Changes

- The delivery calculation endpoint now creates a signed, shop-specific quote token using the dedicated delivery-quote secret.
- The token binds the shop ID, exact customer coordinates and calculated delivery fee, and expires after 20 minutes.
- The endpoint returns both `quoteToken` and `quoteExpiresAt` alongside the existing quote data.
- Checkout validates the token and expiry when calculating delivery fees.
- Checkout tracks which coordinates the quote was calculated for.
- If the quote is missing, expired, or no longer matches the current cart/location, checkout recalculates it using the already-entered coordinates. The customer is asked to review the refreshed delivery fee and total before submitting again; they are not asked to capture their location again.
- The order route returns clearer error codes/messages for missing, expired and mismatched quotes.

## Files

- `backend/routes/delivery.js`
- `backend/routes/orders.js`
- `backend/utils/checkoutPolicy.js`
- `js/checkout.js`
- `backend/tests/delivery-quote.test.js`

## Deployment

Extract the ZIP into the Mieza project root, replacing the matching files. Deploy the backend and frontend together. No new environment variable is required; the existing `JWT_SECRET` is used to derive a separate delivery-quote signing key.

## Verification

Run from the `backend` folder:

```powershell
node --check routes/delivery.js
node --check routes/orders.js
node --test tests/*.test.js
```

The delivery quote is valid for 20 minutes. If it expires while a customer is on checkout, the page refreshes the quote using the saved coordinates and asks the customer to review the updated fee before the order is submitted.
