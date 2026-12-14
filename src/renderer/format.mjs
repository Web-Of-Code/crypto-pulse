function money(value, currency, digits) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

// `compact` drops cents from large prices when columns get narrow.
export function formatPrice(price, currency = 'usd', compact = false) {
  if (typeof price !== 'number') return '—';
  if (compact && price >= 1000) return money(price, currency, 0);
  if (price >= 1) return money(price, currency, 2);
  if (price >= 0.01 || price === 0) return money(price, currency, 4);
  // Very small coins: keep four significant digits.
  const digits = Math.min(Math.ceil(-Math.log10(price)) + 3, 12);
  return money(price, currency, digits);
}

// Price colour follows the latest move, as in DeskPulse: green up, red down.
export function moveClass(previous, current) {
  if (typeof previous !== 'number' || previous === current) return null;
  return current > previous ? 'up' : 'down';
}
