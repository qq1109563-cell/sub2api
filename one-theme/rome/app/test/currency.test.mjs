import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMoney, normalizeCurrencySymbol } from '../src/currency.ts';

test('normalizes only supported currency symbols', () => {
  assert.equal(normalizeCurrencySymbol('¥'), '¥');
  assert.equal(normalizeCurrencySymbol('CAD'), '$');
  assert.equal(normalizeCurrencySymbol(undefined, '€'), '€');
});

test('formats money with the configured symbol and existing precision rules', () => {
  assert.equal(formatMoney(12.5, '¥'), '¥12.50');
  assert.equal(formatMoney(1280, '€'), '€1,280');
});
