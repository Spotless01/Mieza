/** Both bounds are whole minutes, between 1 minute and 24 hours. */
function validateDeliveryEstimate(min, max) {
  return Number.isInteger(min) && Number.isInteger(max) &&
    min >= 1 && max <= 1440 && min <= max;
}
module.exports = { validateDeliveryEstimate };
