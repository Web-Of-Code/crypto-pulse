import { formatPrice } from './format.mjs';

const api = window.pulseSettings;

const SEARCH_DELAY_MS = 400;
const FAST_POLL_SECONDS = 15;
const CURRENCY_NAMES = {
  usd: 'US dollar',
  eur: 'Euro',
  gbp: 'British pound',
  cad: 'Canadian dollar',
  aud: 'Australian dollar',
  jpy: 'Japanese yen',
};

const el = (id) => document.getElementById(id);
const listEl = el('coin-list');
const resultsEl = el('results');
const searchEl = el('search');
const searchMessageEl = el('search-message');
const rowTemplate = el('coin-row');

const coinInfo = new Map();
let view = null;
let searchTimer = null;
let searchNumber = 0;
let draggedId = null;

function rememberCoins(coins) {
  coins.forEach((coin) => coinInfo.set(coin.id, coin));
}

function setCoinIds(coinIds) {
  api.update({ coinIds });
}

function moveCoin(id, targetIndex) {
  const ids = view.settings.coinIds.filter((other) => other !== id);
  ids.splice(targetIndex, 0, id);
  setCoinIds(ids);
}

function createRow(id, index, ids) {
  const row = rowTemplate.content.firstElementChild.cloneNode(true);
  const coin = coinInfo.get(id);
  row.dataset.id = id;
  if (coin?.image) row.querySelector('.logo').src = coin.image;
  row.querySelector('.symbol').textContent = coin?.symbol ?? id;
  row.querySelector('.name').textContent = coin?.name ?? '';

  const label = coin?.symbol ?? id;
  const up = row.querySelector('.move-up');
  const down = row.querySelector('.move-down');
  const remove = row.querySelector('.remove');
  up.setAttribute('aria-label', `Move ${label} up`);
  down.setAttribute('aria-label', `Move ${label} down`);
  remove.setAttribute('aria-label', `Remove ${label}`);
  up.disabled = index === 0;
  down.disabled = index === ids.length - 1;
  // The bar always needs at least one coin.
  remove.disabled = ids.length === 1;
  remove.title = ids.length === 1 ? 'The bar needs at least one coin' : '';

  up.addEventListener('click', () => moveCoin(id, index - 1));
  down.addEventListener('click', () => moveCoin(id, index + 1));
  remove.addEventListener('click', () => setCoinIds(ids.filter((other) => other !== id)));

  row.addEventListener('dragstart', (event) => {
    draggedId = id;
    event.dataTransfer.effectAllowed = 'move';
    row.classList.add('dragging');
  });
  row.addEventListener('dragend', () => {
    draggedId = null;
    row.classList.remove('dragging');
  });
  row.addEventListener('dragover', (event) => {
    if (!draggedId || draggedId === id) return;
    event.preventDefault();
    row.classList.add('drop-target');
  });
  row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
  row.addEventListener('drop', (event) => {
    event.preventDefault();
    row.classList.remove('drop-target');
    if (draggedId && draggedId !== id) moveCoin(draggedId, index);
  });
  return row;
}

function renderCoinList() {
  const ids = view.settings.coinIds;
  listEl.replaceChildren(...ids.map((id, index) => createRow(id, index, ids)));
  el('coin-count').textContent = `${ids.length} of ${view.maxCoins}`;
}

function fillSelect(select, options, value) {
  select.replaceChildren(...options.map(({ value: optionValue, label }) => {
    const option = document.createElement('option');
    option.value = optionValue;
    option.textContent = label;
    return option;
  }));
  select.value = String(value);
}

function pollLabel(seconds) {
  const text = seconds === 60 ? '1 minute' : `${seconds} second${seconds === 1 ? '' : 's'}`;
  return seconds === 30 ? `${text} (default)` : text;
}

function coinLabel(id) {
  return coinInfo.get(id)?.symbol ?? id;
}

function alertText(alert) {
  const symbol = coinLabel(alert.coinId);
  if (alert.type === 'move') return `${symbol} 24h change reaches ±${alert.value}%`;
  const word = alert.type === 'above' ? 'above' : 'below';
  return `${symbol} goes ${word} ${formatPrice(alert.value, alert.currency)}`;
}

function alertPausedReason(alert) {
  if (!view.settings.coinIds.includes(alert.coinId)) return 'Paused: this coin is not in the bar';
  if (alert.type !== 'move' && alert.currency !== view.settings.currency) {
    return `Paused: set in ${alert.currency.toUpperCase()}`;
  }
  return '';
}

function renderAlerts() {
  el('alert-list').replaceChildren(...view.settings.alerts.map((alert) => {
    const row = document.createElement('li');
    const text = document.createElement('span');
    const remove = document.createElement('button');
    row.className = 'alert-row';
    text.className = 'names';
    text.textContent = alertText(alert);
    const reason = alertPausedReason(alert);
    if (reason) {
      const paused = document.createElement('span');
      paused.className = 'hint';
      paused.textContent = ` ${reason}`;
      text.append(paused);
    }
    remove.type = 'button';
    remove.textContent = '✕';
    remove.setAttribute('aria-label', `Remove alert: ${alertText(alert)}`);
    remove.addEventListener('click', () => api.removeAlert(alert.id));
    row.append(text, remove);
    return row;
  }));
}

function renderAlertForm() {
  const select = el('alert-coin');
  const ids = view.settings.coinIds;
  const selected = ids.includes(select.value) ? select.value : ids[0];
  fillSelect(select, ids.map((id) => ({ value: id, label: coinLabel(id) })), selected);
  updateAlertHint();
}

function updateAlertHint() {
  const isMove = el('alert-type').value === 'move';
  el('alert-value-label').textContent = isMove ? 'Percent' : `Price (${view.settings.currency.toUpperCase()})`;
  const coin = view.coins.find((other) => other.id === el('alert-coin').value);
  if (!coin) {
    el('alert-hint').textContent = '';
  } else if (isMove) {
    const change = typeof coin.change24h === 'number' ? `${coin.change24h.toFixed(2)}%` : 'unknown';
    el('alert-hint').textContent = `${coin.symbol} 24h change is ${change}`;
  } else {
    el('alert-hint').textContent = `${coin.symbol} is ${formatPrice(coin.price, view.settings.currency)}`;
  }
}

function showAlertError(text) {
  el('alert-error').textContent = text;
  el('alert-error').hidden = !text;
}

function render(nextView) {
  view = nextView;
  rememberCoins(view.coins);
  renderCoinList();
  renderAlertForm();
  renderAlerts();

  const { settings } = view;
  fillSelect(
    el('display'),
    view.displays.map(({ id, label }) => ({ value: id, label })),
    view.currentDisplayId,
  );
  fillSelect(
    el('currency'),
    view.currencies.map((code) => ({
      value: code,
      label: `${code.toUpperCase()}, ${CURRENCY_NAMES[code]}`,
    })),
    settings.currency,
  );
  fillSelect(
    el('pollSeconds'),
    view.pollSeconds.map((seconds) => ({ value: seconds, label: pollLabel(seconds) })),
    settings.pollSeconds,
  );
  el('barHeight').value = settings.barHeight;
  el('barHeight-value').textContent = `${settings.barHeight}px`;
  el('opacity').value = settings.opacity;
  el('opacity-value').textContent = `${Math.round(settings.opacity * 100)}%`;
  el('reserveSpace').checked = settings.reserveSpace;
  el('pinned').checked = settings.pinned;
  el('ghost').checked = settings.ghost;
  el('startWithWindows').checked = settings.startWithWindows;
  el('poll-warning').hidden = settings.pollSeconds >= FAST_POLL_SECONDS;
}

function showSearchMessage(text) {
  searchMessageEl.textContent = text;
  searchMessageEl.hidden = !text;
}

function renderResults(results) {
  const ids = view.settings.coinIds;
  const full = ids.length >= view.maxCoins;
  resultsEl.hidden = results.length === 0;
  resultsEl.replaceChildren(...results.map((coin) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const logo = document.createElement('img');
    const name = document.createElement('span');
    const added = ids.includes(coin.id);
    button.type = 'button';
    button.disabled = added || full;
    logo.className = 'logo';
    logo.alt = '';
    logo.src = coin.image;
    name.textContent = `${coin.symbol}, ${coin.name}${added ? ' (added)' : ''}`;
    button.append(logo, name);
    button.addEventListener('click', () => {
      coinInfo.set(coin.id, coin);
      setCoinIds([...view.settings.coinIds, coin.id]);
      searchEl.value = '';
      renderResults([]);
      showSearchMessage('');
      searchEl.focus();
    });
    item.append(button);
    return item;
  }));
  if (full && results.length > 0) {
    showSearchMessage(`The bar holds up to ${view.maxCoins} coins. Remove one to add another.`);
  }
}

searchEl.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const query = searchEl.value.trim();
  showSearchMessage('');
  if (!query) {
    renderResults([]);
    return;
  }
  searchTimer = setTimeout(async () => {
    searchNumber += 1;
    const number = searchNumber;
    const { results, error } = await api.search(query);
    // Ignore answers to searches the user has already typed past.
    if (number !== searchNumber) return;
    renderResults(results ?? []);
    if (error) showSearchMessage("Couldn't reach CoinGecko. Try again in a minute.");
    else if (results.length === 0) showSearchMessage('No coins found.');
  }, SEARCH_DELAY_MS);
});

async function refreshAlertHint() {
  view = await api.get();
  updateAlertHint();
}

el('alert-coin').addEventListener('change', refreshAlertHint);
el('alert-type').addEventListener('change', () => {
  showAlertError('');
  refreshAlertHint();
});
el('alert-value').addEventListener('input', () => showAlertError(''));
el('alert-test').addEventListener('click', () => api.testAlert());
el('alert-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const value = Number(el('alert-value').value);
  if (!el('alert-value').value || !Number.isFinite(value) || value <= 0) {
    showAlertError('Enter a number above zero.');
    el('alert-value').focus();
    return;
  }
  if (view.settings.alerts.length >= view.maxAlerts) {
    showAlertError(`You can have up to ${view.maxAlerts} alerts. Remove one to add another.`);
    return;
  }
  api.addAlert({ coinId: el('alert-coin').value, type: el('alert-type').value, value });
  el('alert-value').value = '';
  showAlertError('');
});

el('display').addEventListener('change', (event) => {
  api.update({ displayId: Number(event.target.value) });
});
el('currency').addEventListener('change', (event) => api.update({ currency: event.target.value }));
el('pollSeconds').addEventListener('change', (event) => {
  api.update({ pollSeconds: Number(event.target.value) });
});
// Resizing moves other windows, so apply it when the slider is released.
el('barHeight').addEventListener('input', (event) => {
  el('barHeight-value').textContent = `${event.target.value}px`;
});
el('barHeight').addEventListener('change', (event) => {
  api.update({ barHeight: Number(event.target.value) });
});
el('opacity').addEventListener('input', (event) => {
  const opacity = Number(event.target.value);
  el('opacity-value').textContent = `${Math.round(opacity * 100)}%`;
  api.update({ opacity });
});
for (const key of ['reserveSpace', 'pinned', 'ghost', 'startWithWindows']) {
  el(key).addEventListener('change', (event) => api.update({ [key]: event.target.checked }));
}

api.onAlertsBlocked(() => {
  showAlertError('Windows blocked this notification. Check that notifications are on in Windows Settings, under System, then Notifications.');
});
api.onChanged(render);
render(await api.get());
