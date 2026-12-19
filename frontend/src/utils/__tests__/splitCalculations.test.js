import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCustomSplit,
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

  it('distributes remainder paise deterministically for ₹1,000 among 3 (₹333.34, ₹333.33, ₹333.33)', () => {
    const splits = calculateEqualSplit(100000, [aarav, bhavya, charan]);
    assert.deepStrictEqual(splits, [
      { participantId: aarav, amountPaise: 33334 },
      { participantId: bhavya, amountPaise: 33333 },
      { participantId: charan, amountPaise: 33333 },
    ]);
    assert.strictEqual(
      splits.reduce((sum, s) => sum + s.amountPaise, 0),
      100000
    );
  });

  it('divides ₹900 among 3 of 4 selected participants in subset split (₹300 each, 4th excluded)', () => {
    const splits = calculateSubsetSplit(
      90000,
      [bhavya, charan, diya],
      [aarav, bhavya, charan, diya]
    );
    assert.deepStrictEqual(splits, [
      { participantId: bhavya, amountPaise: 30000 },
      { participantId: charan, amountPaise: 30000 },
      { participantId: diya, amountPaise: 30000 },
    ]);
    assert.strictEqual(
      splits.some((s) => s.participantId === aarav),
      false
    );
  });

  it('supports smallest ₹0.01 (1 paisa) and 5+ participants cleanly', () => {
    const fifth = '65a000000000000000000005';
    const onePaisa = calculateEqualSplit(1, [aarav, bhavya]);
    assert.deepStrictEqual(onePaisa, [
      { participantId: aarav, amountPaise: 1 },
      { participantId: bhavya, amountPaise: 0 },
    ]);

    const fiveWay = calculateEqualSplit(10003, [aarav, bhavya, charan, diya, fifth]);
    assert.deepStrictEqual(
      fiveWay.map((s) => s.amountPaise),
      [2001, 2001, 2001, 2000, 2000]
    );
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

  it('validates custom shares strictly in integer paise and rejects mismatches', () => {
    const custom = calculateCustomSplit(
      100000,
      [
        { participantId: aarav, amountPaise: 60000 },
        { participantId: bhavya, amountPaise: 40000 },
      ],
      [aarav, bhavya, charan, diya]
    );
    assert.deepStrictEqual(custom, [
      { participantId: aarav, amountPaise: 60000 },
      { participantId: bhavya, amountPaise: 40000 },
    ]);

    assert.throws(
      () =>
        calculateCustomSplit(
          100000,
          [
            { participantId: aarav, amountPaise: 50000 },
            { participantId: bhavya, amountPaise: 40000 },
          ],
          [aarav, bhavya]
        ),
      /must equal the total/i
    );

    assert.throws(
      () =>
        calculateCustomSplit(
          10000,
          [{ participantId: aarav, amountPaise: -100 }],
          [aarav, bhavya]
        ),
      /non-negative/i
    );
  });
});
