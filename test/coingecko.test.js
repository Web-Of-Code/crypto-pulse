const test = require('node:test');
const assert = require('node:assert/strict');
const { buildUrl, toCoins, toSearchResults, retryDelayMs, POLL_INTERVAL_MS } = require('../src/coingecko');

test('requests the chosen currency', () => {
  assert.equal(new URL(buildUrl(['bitcoin'], 'eur')).searchParams.get('vs_currency'), 'eur');
});

test('shapes search results for the coin picker', () => {
  const results = toSearchResults({
    coins: [{ id: 'bitcoin', symbol: 'btc', name: 'Bitcoin', thumb: 'b.png', extra: 1 }],
  });
  assert.deepEqual(results, [{ id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', image: 'b.png' }]);
  assert.deepEqual(toSearchResults({}), []);
});

test('requests full precision for the chosen coins', () => {
  const url = new URL(buildUrl(['bitcoin', 'dogecoin']));
  assert.equal(url.searchParams.get('ids'), 'bitcoin,dogecoin');
  assert.equal(url.searchParams.get('precision'), 'full');
});

test('keeps the chosen coin order and skips coins with no data', () => {
  const rows = [
    { id: 'bitcoin', symbol: 'btc', name: 'Bitcoin', image: 'b', current_price: 2, price_change_percentage_24h: 1 },
    { id: 'zcash', symbol: 'zec', name: 'Zcash', image: 'z', current_price: 1, price_change_percentage_24h: -1 },
  ];
  const coins = toCoins(rows, ['zcash', 'missing', 'bitcoin']);
  assert.deepEqual(coins.map((coin) => coin.symbol), ['ZEC', 'BTC']);
});

test('backs off after failures, up to five minutes', () => {
  assert.equal(retryDelayMs(0), POLL_INTERVAL_MS);
  assert.equal(retryDelayMs(1), POLL_INTERVAL_MS * 2);
  assert.equal(retryDelayMs(20), 5 * 60_000);
});

test('waits at least as long as Retry-After asks', () => {
  assert.equal(retryDelayMs(0, 120_000), 120_000);
});
