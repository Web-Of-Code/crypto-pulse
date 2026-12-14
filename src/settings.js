const fs = require('node:fs');
const { COIN_IDS } = require('./coingecko');

const MAX_COINS = 12;
const CURRENCIES = ['usd', 'eur', 'gbp', 'cad', 'aud', 'jpy'];
// The same choices DeskPulse offers.
const POLL_SECONDS = [1, 5, 15, 30, 60];
const MIN_OPACITY = 0.3;
const MIN_BAR_HEIGHT = 40;
const MAX_BAR_HEIGHT = 96;
const MAX_ALERTS = 50;
const ALERT_TYPES = ['above', 'below', 'move'];

const DEFAULTS = {
  displayId: null,
  visible: true,
  pinned: true,
  ghost: false,
  reserveSpace: true,
  startWithWindows: true,
  coinIds: COIN_IDS,
  currency: 'usd',
  pollSeconds: 30,
  opacity: 0.94,
  barHeight: 48,
  alerts: [],
};

const COIN_ID_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

function isValidAlert(alert) {
  if (!alert || typeof alert !== 'object') return false;
  const { id, coinId, type, value, currency, armed } = alert;
  return typeof id === 'string' && COIN_ID_PATTERN.test(id)
    && typeof coinId === 'string' && COIN_ID_PATTERN.test(coinId)
    && ALERT_TYPES.includes(type)
    && typeof value === 'number' && Number.isFinite(value) && value > 0
    && (type === 'move' ? currency === null : CURRENCIES.includes(currency))
    && (armed === null || typeof armed === 'boolean');
}

// Keeps only valid values, so a bad file or message can't break the app.
function sanitize(changes) {
  const clean = {};
  if (!changes || typeof changes !== 'object') return clean;

  for (const key of ['visible', 'pinned', 'ghost', 'reserveSpace', 'startWithWindows']) {
    if (typeof changes[key] === 'boolean') clean[key] = changes[key];
  }
  if (changes.displayId === null || Number.isSafeInteger(changes.displayId)) {
    if ('displayId' in changes) clean.displayId = changes.displayId;
  }
  if (Array.isArray(changes.coinIds)) {
    const ids = [...new Set(changes.coinIds)]
      .filter((id) => typeof id === 'string' && COIN_ID_PATTERN.test(id))
      .slice(0, MAX_COINS);
    if (ids.length > 0) clean.coinIds = ids;
  }
  if (Array.isArray(changes.alerts)) {
    clean.alerts = changes.alerts
      .filter(isValidAlert)
      .slice(0, MAX_ALERTS)
      .map(({ id, coinId, type, value, currency, armed }) => ({ id, coinId, type, value, currency, armed }));
  }
  if (CURRENCIES.includes(changes.currency)) clean.currency = changes.currency;
  if (POLL_SECONDS.includes(changes.pollSeconds)) clean.pollSeconds = changes.pollSeconds;
  if (typeof changes.opacity === 'number' && Number.isFinite(changes.opacity)) {
    clean.opacity = Math.min(1, Math.max(MIN_OPACITY, changes.opacity));
  }
  if (typeof changes.barHeight === 'number' && Number.isFinite(changes.barHeight)) {
    clean.barHeight = Math.round(Math.min(MAX_BAR_HEIGHT, Math.max(MIN_BAR_HEIGHT, changes.barHeight)));
  }
  return clean;
}

function loadSettings(filePath) {
  try {
    return { ...DEFAULTS, ...sanitize(JSON.parse(fs.readFileSync(filePath, 'utf8'))) };
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(`Could not read settings: ${error.message}`);
  }
  return { ...DEFAULTS };
}

// Write to a temp file first so a crash mid-save can't corrupt the settings.
function saveSettings(filePath, settings) {
  try {
    const tempPath = `${filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(settings, null, 2));
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    console.error(`Could not save settings: ${error.message}`);
  }
}

// Falls back to the primary monitor while the chosen one is unplugged.
function pickDisplay(displays, displayId, primary) {
  return displays.find((display) => display.id === displayId) ?? primary;
}

function displayLabel(display, index, primaryId) {
  const name = display.label || 'Display';
  const { width, height } = display.size;
  const main = display.id === primaryId ? ' (main)' : '';
  return `${index + 1}: ${name}, ${width}×${height}${main}`;
}

module.exports = {
  CURRENCIES,
  DEFAULTS,
  MAX_ALERTS,
  MAX_COINS,
  POLL_SECONDS,
  displayLabel,
  loadSettings,
  pickDisplay,
  sanitize,
  saveSettings,
};
