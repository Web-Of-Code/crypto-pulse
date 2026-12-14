import { formatPrice, moveClass } from './format.mjs';

const coinsEl = document.getElementById('coins');
const messageEl = document.getElementById('message');
const statusEl = document.getElementById('status');
const refreshEl = document.getElementById('refresh');
const template = document.getElementById('coin-template');
const controlsEl = document.getElementById('controls');
const pinEl = document.getElementById('pin');
const ghostEl = document.getElementById('ghost');

// Below this column width, large prices drop their cents to fit.
const COMPACT_COLUMN_WIDTH = 105;

const cards = new Map();
let latest = { coins: [], currency: 'usd', status: 'loading' };
let shownCurrency = null;
let isGhost = false;
let overControls = false;

function createCard(coin) {
  const el = template.content.firstElementChild.cloneNode(true);
  el.title = coin.name;
  el.querySelector('.coin-logo').src = coin.image;
  el.querySelector('.coin-symbol').textContent = coin.symbol;
  return {
    el,
    price: el.querySelector('.coin-price'),
    lastPrice: null,
  };
}

function isCompact(count) {
  return count > 0 && coinsEl.clientWidth / count < COMPACT_COLUMN_WIDTH;
}

function renderCoins({ coins, currency }) {
  coinsEl.style.setProperty('--coin-count', coins.length);

  const ids = new Set(coins.map((coin) => coin.id));
  for (const [id, card] of cards) {
    if (!ids.has(id)) {
      card.el.remove();
      cards.delete(id);
    }
  }

  // Comparing prices across currencies would show a false move.
  const currencyChanged = currency !== shownCurrency;
  shownCurrency = currency;
  const compact = isCompact(coins.length);

  coins.forEach((coin) => {
    if (!cards.has(coin.id)) cards.set(coin.id, createCard(coin));
    const card = cards.get(coin.id);
    card.price.textContent = formatPrice(coin.price, currency, compact);

    if (currencyChanged) card.price.classList.remove('up', 'down');
    const move = currencyChanged ? null : moveClass(card.lastPrice, coin.price);
    if (move) {
      card.price.classList.remove('up', 'down');
      card.price.classList.add(move);
    }
    card.lastPrice = coin.price;
  });

  coinsEl.replaceChildren(...coins.map((coin) => cards.get(coin.id).el));
}

function renderStatus({ status }) {
  statusEl.dataset.status = status;
  refreshEl.classList.toggle('spinning', status === 'loading');
  statusEl.title = status === 'retrying'
    ? 'CoinGecko did not respond. Showing the last prices and retrying automatically.'
    : 'Prices are up to date';
}

window.pulse.onUpdate((state) => {
  latest = state;
  renderCoins(state);
  renderStatus(state);

  messageEl.hidden = state.coins.length > 0;
  if (state.coins.length === 0) {
    messageEl.textContent = state.status === 'retrying'
      ? 'Could not reach CoinGecko. Retrying automatically…'
      : 'Loading prices…';
  }
});

new ResizeObserver(() => renderCoins(latest)).observe(coinsEl);

window.pulse.onBarState(({ pinned, ghost, opacity, barHeight }) => {
  pinEl.setAttribute('aria-pressed', pinned);
  ghostEl.setAttribute('aria-pressed', ghost);
  document.body.classList.toggle('ghost', ghost);
  document.documentElement.style.setProperty('--bar-opacity', opacity);
  document.documentElement.style.setProperty('--bar-height', `${barHeight}px`);
  isGhost = ghost;
  if (!ghost) overControls = false;
});

function setOverControls(over) {
  if (!isGhost || over === overControls) return;
  overControls = over;
  window.pulse.setOverControls(over);
}

document.addEventListener('mousemove', (event) => {
  setOverControls(controlsEl.contains(event.target));
});
document.documentElement.addEventListener('mouseleave', () => setOverControls(false));

refreshEl.addEventListener('click', () => window.pulse.refresh());
pinEl.addEventListener('click', () => window.pulse.togglePin());
ghostEl.addEventListener('click', () => window.pulse.toggleGhost());
document.getElementById('settings').addEventListener('click', () => window.pulse.openSettings());
document.getElementById('hide').addEventListener('click', () => window.pulse.hide());
