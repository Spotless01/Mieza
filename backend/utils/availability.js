function isOperatingDay(hours, now = new Date()) {
  const days = hours?.days ?? [0,1,2,3,4,5,6];
  return days.includes(now.getUTCDay());
}
module.exports = isOperatingDay;
