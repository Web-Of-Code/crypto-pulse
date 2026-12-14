import test from 'node:test';
import assert from 'node:assert/strict';
import { formatPrice, moveClass } from '../src/renderer/format.mjs';

test('formats prices the way the DeskPulse screenshot does', () => {
  assert.equal(formatPrice(78481), '$78,481.00');
  assert.equal(formatPrice(4.28), '$4.28');
  assert.equal(formatPrice(0.0757), '$0.0757');
});

test('formats other currencies', () => {
  assert.equal(formatPrice(1234.5, 'eur'), '€1,234.50');
  assert.equal(formatPrice(1234.5, 'gbp'), '£1,234.50');
});

test('compact mode drops cents only from large prices', () => {
  assert.equal(formatPrice(78481.4, 'usd', true), '$78,481');
  assert.equal(formatPrice(4.28, 'usd', true), '$4.28');
});

test('keeps tiny prices readable', () => {
  assert.equal(formatPrice(0.00001234), '$0.00001234');
});

test('handles missing values', () => {
  assert.equal(formatPrice(null), '—');
});

test('colours a price by its latest move', () => {
  assert.equal(moveClass(null, 5), null);
  assert.equal(moveClass(5, 5), null);
  assert.equal(moveClass(5, 6), 'up');
  assert.equal(moveClass(5, 4), 'down');
});
