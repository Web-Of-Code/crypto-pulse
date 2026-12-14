import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { formatPrice } from '../src/renderer/format.mjs';

const require = createRequire(import.meta.url);
const { describeAlert, evaluateAlerts } = require('../src/alerts.js');

const coin = (price, change24h = 0) => ({ id: 'bitcoin', symbol: 'BTC', price, change24h });
const alert = (changes) => ({
  id: 'a', coinId: 'bitcoin', type: 'above', value: 100, currency: 'usd', armed: true, ...changes,
});

test('fires when a price crosses its target', () => {
  const { fired, alerts, changed } = evaluateAlerts([alert()], [coin(101)], 'usd');
  assert.equal(fired.length, 1);
  assert.equal(alerts[0].armed, false);
  assert.equal(changed, true);
});

test('fires once while the price stays past the target', () => {
  const first = evaluateAlerts([alert()], [coin(101)], 'usd');
  const second = evaluateAlerts(first.alerts, [coin(105)], 'usd');
  assert.equal(second.fired.length, 0);
  assert.equal(second.changed, false);
});

test('re-arms after the price returns, then fires again', () => {
  let current = evaluateAlerts([alert()], [coin(101)], 'usd').alerts;
  current = evaluateAlerts(current, [coin(99)], 'usd').alerts;
  assert.equal(current[0].armed, true);
  assert.equal(evaluateAlerts(current, [coin(102)], 'usd').fired.length, 1);
});

test('a new alert already past its target waits for a fresh crossing', () => {
  const first = evaluateAlerts([alert({ armed: null })], [coin(150)], 'usd');
  assert.equal(first.fired.length, 0);
  assert.equal(first.alerts[0].armed, false);
  const dipped = evaluateAlerts(first.alerts, [coin(90)], 'usd');
  assert.equal(evaluateAlerts(dipped.alerts, [coin(120)], 'usd').fired.length, 1);
});

test('below alerts fire under the target', () => {
  assert.equal(evaluateAlerts([alert({ type: 'below' })], [coin(99)], 'usd').fired.length, 1);
  assert.equal(evaluateAlerts([alert({ type: 'below' })], [coin(101)], 'usd').fired.length, 0);
});

test('move alerts fire in either direction', () => {
  const move = alert({ type: 'move', value: 5, currency: null });
  assert.equal(evaluateAlerts([move], [coin(1, 6)], 'usd').fired.length, 1);
  assert.equal(evaluateAlerts([move], [coin(1, -6)], 'usd').fired.length, 1);
  assert.equal(evaluateAlerts([move], [coin(1, 4)], 'usd').fired.length, 0);
});

test('price alerts pause when the currency differs', () => {
  const { fired, changed } = evaluateAlerts([alert()], [coin(101)], 'eur');
  assert.equal(fired.length, 0);
  assert.equal(changed, false);
});

test('alerts for coins not in the bar do nothing', () => {
  assert.equal(evaluateAlerts([alert({ coinId: 'near' })], [coin(101)], 'usd').fired.length, 0);
});

test('missing data neither fires nor changes state', () => {
  const { fired, changed } = evaluateAlerts([alert()], [coin(null)], 'usd');
  assert.equal(fired.length, 0);
  assert.equal(changed, false);
});

test('writes readable notifications', () => {
  const above = describeAlert({ alert: alert(), coin: coin(101) }, 'usd', formatPrice);
  assert.deepEqual(above, { title: 'BTC is above $100.00', body: 'Now $101.00' });
  const move = describeAlert({ alert: alert({ type: 'move' }), coin: coin(50, -6.214) }, 'usd', formatPrice);
  assert.deepEqual(move, { title: 'BTC is down 6.21% in 24h', body: 'Now $50.00' });
});
