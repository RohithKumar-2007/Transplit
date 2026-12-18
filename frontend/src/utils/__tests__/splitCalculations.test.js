import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateEqualSplit,
  calculateSubsetSplit,
} from '../splitCalculations.js';

const aarav = '65a000000000000000000001';
const bhavya = '65a000000000000000000002';
const charan = '65a000000000000000000003';
const diya = '65a000000000000000000004';

describe('splitCalculations', () => {
  it('divides ₹900 equally among 3 participants (₹300 each)', () => {
    const splits = calculateEqualSplit(90000, [aarav, bhavya, charan]);
    assert.deepStrictEqual(splits, [
      { participantId: aarav, amountPaise: 30000 },
      { participantId: bhavya, amountPaise: 30000 },
      { participantId: charan, amountPaise: 30000 },
    ]);
  });

  it('distributes remainder paise deterministically for ₹100 among 3 (₹33.34, ₹33.33, ₹33.33)', () => {
    const splits = calculateEqualSplit(10000, [aarav, bhavya, charan]);
    assert.deepStrictEqual(splits, [
      { participantId: aarav, amountPaise: 3334 },
      { participantId: bhavya, amountPaise: 3333 },
      { participantId: charan, amountPaise: 3333 },
    ]);
    assert.strictEqual(
      splits.reduce((sum, s) => sum + s.amountPaise, 0),
      10000
    );
  });

  it('divides ₹900 among 2 selected participants in subset split (₹450 each)', () => {
    const splits = calculateSubsetSplit(90000, [bhavya, charan], [aarav, bhavya, charan, diya]);
    assert.deepStrictEqual(splits, [
      { participantId: bhavya, amountPaise: 45000 },
      { participantId: charan, amountPaise: 45000 },
    ]);
  });

  it('supports single participant and all participants splits cleanly', () => {
    const solo = calculateSubsetSplit(50000, [diya], [aarav, bhavya, charan, diya]);
    assert.deepStrictEqual(solo, [{ participantId: diya, amountPaise: 50000 }]);

    const all = calculateEqualSplit(10001, [aarav, bhavya, charan, diya]);
    assert.deepStrictEqual(
      all.map((s) => s.amountPaise),
      [2501, 2500, 2500, 2500]
    );
  });

  it('rejects empty selection, invalid amounts, duplicate IDs, and outsiders', () => {
    assert.throws(() => calculateEqualSplit(0, [aarav]), /positive safe integer/i);
    assert.throws(() => calculateEqualSplit(-500, [aarav]), /positive safe integer/i);
    assert.throws(() => calculateEqualSplit(100.5, [aarav]), /positive safe integer/i);
    assert.throws(() => calculateEqualSplit(1e20, [aarav]), /safe integer/i);
    assert.throws(() => calculateEqualSplit(1000, []), /At least one participant/i);
    assert.throws(() => calculateEqualSplit(1000, [aarav, aarav]), /Duplicate/i);
    assert.throws(() => calculateSubsetSplit(1000, [], [aarav, bhavya]), /Select at least one/i);
    assert.throws(
      () => calculateSubsetSplit(1000, ['65a000000000000000000999'], [aarav, bhavya]),
      /must belong to the current trip/i
    );
  });
});
