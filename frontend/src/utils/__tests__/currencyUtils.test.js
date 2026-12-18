import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCurrency,
  paiseToRupees,
  rupeesToPaise,
  validatePaise,
} from '../currencyUtils.js';

describe('currencyUtils', () => {
  it('converts valid rupee inputs to exact integer paise', () => {
    assert.strictEqual(rupeesToPaise(100), 10000);
    assert.strictEqual(rupeesToPaise('100.50'), 10050);
    assert.strictEqual(rupeesToPaise(100.5), 10050);
    assert.strictEqual(rupeesToPaise(0.01), 1);
    assert.strictEqual(rupeesToPaise('0.01'), 1);
    // Floating point trap: 19.99 * 100 is 1998.9999999999998 in IEEE 754
    assert.strictEqual(rupeesToPaise(19.99), 1999);
    assert.strictEqual(rupeesToPaise('0.10') + rupeesToPaise('0.20'), 30);
  });

  it('converts paise to display rupees and formats Indian INR currency', () => {
    assert.strictEqual(paiseToRupees(10050), 100.5);
    assert.strictEqual(paiseToRupees(10000), 100);
    assert.strictEqual(formatCurrency(10000), '₹100.00');
    assert.strictEqual(formatCurrency(1), '₹0.01');
    assert.strictEqual(formatCurrency(100000), '₹1,000.00');
    assert.strictEqual(formatCurrency(-87400), '-₹874.00');
  });

  it('rejects invalid, negative, >2-decimal, zero (default), and unsafe integer inputs', () => {
    assert.strictEqual(rupeesToPaise(-100), null);
    assert.strictEqual(rupeesToPaise('-100'), null);
    assert.strictEqual(rupeesToPaise(''), null);
    assert.strictEqual(rupeesToPaise('   '), null);
    assert.strictEqual(rupeesToPaise('abc'), null);
    assert.strictEqual(rupeesToPaise('100.555'), null);
    assert.strictEqual(rupeesToPaise(100.555), null);
    assert.strictEqual(rupeesToPaise(0), null);
    assert.strictEqual(rupeesToPaise('0.00'), null);
    assert.strictEqual(rupeesToPaise(0, { allowZero: true }), 0);
    assert.strictEqual(rupeesToPaise(Number.MAX_SAFE_INTEGER), null);

    assert.throws(() => validatePaise(-1), /non-negative safe integer/i);
    assert.throws(() => validatePaise(10.5), /safe integer/i);
    assert.throws(() => validatePaise(Number.MAX_SAFE_INTEGER + 1), /safe integer/i);
    assert.throws(() => validatePaise(0, { allowZero: false }), /positive safe integer/i);
    assert.throws(() => paiseToRupees(1e20), /safe integer/i);
    assert.throws(() => formatCurrency(1e20), /safe integer/i);
  });
});
