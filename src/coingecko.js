const API_URL = 'https://api.coingecko.com/api/v3/coins/markets';
const SEARCH_URL = 'https://api.coingecko.com/api/v3/search';
const MAX_SEARCH_RESULTS = 8;

// DeskPulse's documented default refresh rate.
const POLL_INTERVAL_MS = 30_000;
const MAX_BACKOFF_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

// The starting list, editable in settings.
const COIN_IDS = [
  'bitcoin',
  'zcash',
  'bittensor',
  'hyperliquid',
  'near',
  'jupiter-exchange-solana',
  'canton-network',
  'virtual-protocol',
  'hedera-hashgraph',
  'dogecoin',
];

function buildUrl(ids, currency = 'usd') {
  const params = new URLSearchParams({
    vs_currency: currency,
    ids: ids.join(','),
    price_change_percentage: '24h',
    precision: 'full',
  });
  return `${API_URL}?${params}`;
}

// CoinGecko sorts by market cap, so put the rows back in the user's order.
function toCoins(rows, ids) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return [];
    return [{
      id,
      symbol: row.symbol.toUpperCase(),
      name: row.name,
      image: row.image,
      price: row.current_price,
      change24h: row.price_change_percentage_24h,
    }];
  });
}

// Wait after `failures` consecutive failed polls, honouring Retry-After.
function retryDelayMs(failures, retryAfterMs = 0) {
  const backoff = Math.min(POLL_INTERVAL_MS * 2 ** failures, MAX_BACKOFF_MS);
  return Math.max(backoff, retryAfterMs);
}

async function getJson(url) {
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    const error = new Error(`CoinGecko responded with ${response.status}`);
    error.retryAfterMs = (Number(response.headers.get('retry-after')) || 0) * 1000;
    throw error;
  }
  return response.json();
}

async function fetchCoins(ids = COIN_IDS, currency = 'usd') {
  return toCoins(await getJson(buildUrl(ids, currency)), ids);
}

function toSearchResults(body) {
  return (body.coins ?? []).slice(0, MAX_SEARCH_RESULTS).map((coin) => ({
    id: coin.id,
    symbol: coin.symbol.toUpperCase(),
    name: coin.name,
    image: coin.thumb,
  }));
}

async function searchCoins(query) {
  const params = new URLSearchParams({ query });
  return toSearchResults(await getJson(`${SEARCH_URL}?${params}`));
}

module.exports = {
  COIN_IDS,
  POLL_INTERVAL_MS,
  buildUrl,
  fetchCoins,
  retryDelayMs,
  searchCoins,
  toCoins,
  toSearchResults,
};
