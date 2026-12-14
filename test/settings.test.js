const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULTS, MAX_COINS, loadSettings, sanitize, saveSettings, pickDisplay, displayLabel } = require('../src/settings');

test('rejects invalid settings values', () => {
  assert.deepEqual(sanitize({
    currency: 'xyz', pollSeconds: 7, ghost: 'yes', coinIds: [], displayId: 'one', unknown: 1,
  }), {});
});

test('cleans the coin list: no duplicates, bad ids or excess coins', () => {
  assert.deepEqual(sanitize({ coinIds: ['bitcoin', 'bitcoin', '<script>', 'near'] }).coinIds, ['bitcoin', 'near']);
  const many = Array.from({ length: MAX_COINS + 5 }, (_, index) => `coin${index}`);
  assert.equal(sanitize({ coinIds: many }).coinIds.length, MAX_COINS);
});

test('keeps opacity in a visible range', () => {
  assert.equal(sanitize({ opacity: 0 }).opacity, 0.3);
  assert.equal(sanitize({ opacity: 5 }).opacity, 1);
});

test('keeps valid alerts and drops malformed ones', () => {
  const good = { id: 'a1', coinId: 'bitcoin', type: 'above', value: 100, currency: 'usd', armed: null };
  const move = { id: 'a2', coinId: 'bitcoin', type: 'move', value: 5, currency: null, armed: true };
  const bad = [
    { ...good, value: -1 },
    { ...good, type: 'sideways' },
    { ...good, currency: 'xyz' },
    { ...good, coinId: '<script>' },
    { ...move, currency: 'usd' },
    null,
  ];
  assert.deepEqual(sanitize({ alerts: [good, move, ...bad] }).alerts, [good, move]);
});

test('keeps bar height in a usable range', () => {
  assert.equal(sanitize({ barHeight: 10 }).barHeight, 40);
  assert.equal(sanitize({ barHeight: 500 }).barHeight, 96);
  assert.equal(sanitize({ barHeight: 63.6 }).barHeight, 64);
  assert.deepEqual(sanitize({ barHeight: 'tall' }), {});
});

test('older settings files pick up new defaults', () => {
  const file = tempFile();
  fs.writeFileSync(file, JSON.stringify({ ghost: true }));
  const settings = loadSettings(file);
  assert.equal(settings.ghost, true);
  assert.equal(settings.reserveSpace, true);
  assert.deepEqual(settings.coinIds, DEFAULTS.coinIds);
});

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crypto-pulse-'));
  return path.join(dir, 'settings.json');
}

test('uses defaults when there is no settings file', () => {
  assert.deepEqual(loadSettings(tempFile()), DEFAULTS);
});

test('saved settings survive a reload', () => {
  const file = tempFile();
  saveSettings(file, { ...DEFAULTS, displayId: 7, ghost: true });
  assert.equal(loadSettings(file).displayId, 7);
  assert.equal(loadSettings(file).ghost, true);
});

test('a corrupt settings file falls back to defaults', () => {
  const file = tempFile();
  fs.writeFileSync(file, '{not json');
  const original = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(loadSettings(file), DEFAULTS);
  } finally {
    console.error = original;
  }
});

test('picks the chosen monitor, or the primary if it is unplugged', () => {
  const primary = { id: 1 };
  const second = { id: 2 };
  assert.equal(pickDisplay([primary, second], 2, primary), second);
  assert.equal(pickDisplay([primary], 2, primary), primary);
  assert.equal(pickDisplay([primary, second], null, primary), primary);
});

test('labels monitors so identical ones can be told apart', () => {
  const display = { id: 1, label: 'Dell', size: { width: 1920, height: 1080 } };
  assert.equal(displayLabel(display, 0, 1), '1: Dell, 1920×1080 (main)');
  assert.equal(displayLabel({ ...display, label: '' }, 1, 9), '2: Display, 1920×1080');
});
