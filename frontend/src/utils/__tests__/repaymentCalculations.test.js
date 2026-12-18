import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSettlementTrackers,
  getRepaymentStatus,
  validateRepaymentForm,
} from '../repaymentCalculations.js';
import { calculateNetBalances } from '../balanceCalculations.js';
import { calculateEqualSplit } from '../splitCalculations.js';

const aaravId = '65a000000000000000000001';
const bhavyaId = '65a000000000000000000002';
const tripId = '65b000000000000000000010';
const otherTripId = '65b000000000000000000099';

const settlement500 = [
  {
    fromParticipantId: bhavyaId,
    fromName: 'Bhavya',
    toParticipantId: aaravId,
    toName: 'Aarav',
    amountPaise: 50000,
  },
];

describe('repaymentCalculations', () => {
  it('tracks ₹500 settlement across ₹100 + ₹150 + ₹250 repayments to Paid without mutating net balances', () => {
    const participants = [
      { _id: aaravId, name: 'Aarav' },
      { _id: bhavyaId, name: 'Bhavya' },
    ];
    const expenses = [
      {
        tripId,
        title: 'Hotel Stay',
        amountPaise: 100000,
        paidBy: aaravId,
        splits: calculateEqualSplit(100000, [aaravId, bhavyaId]),
      },
    ];
    const netBefore = calculateNetBalances(participants, expenses, tripId);

    const r1 = { _id: 'r1', tripId, fromParticipantId: bhavyaId, toParticipantId: aaravId, amountPaise: 10000, paymentMethod: 'UPI' };
    const r2 = { _id: 'r2', tripId, fromParticipantId: bhavyaId, toParticipantId: aaravId, amountPaise: 15000, paymentMethod: 'Cash' };
    const r3 = { _id: 'r3', tripId, fromParticipantId: bhavyaId, toParticipantId: aaravId, amountPaise: 25000, paymentMethod: 'Bank Transfer' };

    const afterTwo = buildSettlementTrackers(settlement500, [r1, r2], tripId);
    assert.strictEqual(afterTwo.trackers[0].totalRepaidPaise, 25000);
    assert.strictEqual(afterTwo.trackers[0].remainingAmountPaise, 25000);
    assert.strictEqual(afterTwo.trackers[0].status, 'partially_paid');

    const afterThree = buildSettlementTrackers(settlement500, [r1, r2, r3], tripId);
    assert.strictEqual(afterThree.trackers[0].totalRepaidPaise, 50000);
    assert.strictEqual(afterThree.trackers[0].remainingAmountPaise, 0);
    assert.strictEqual(afterThree.trackers[0].status, 'paid');
    assert.strictEqual(afterThree.allCompleted, true);

    const netAfter = calculateNetBalances(participants, expenses, tripId);
    assert.deepStrictEqual(netAfter, netBefore);
  });

  it('ignores repayments belonging to another trip or unrelated pair', () => {
    const summary = buildSettlementTrackers(
      settlement500,
      [
        { _id: 'other', tripId: otherTripId, fromParticipantId: bhavyaId, toParticipantId: aaravId, amountPaise: 30000 },
        { _id: 'wrong-dir', tripId, fromParticipantId: aaravId, toParticipantId: bhavyaId, amountPaise: 10000 },
      ],
      tripId
    );
    assert.strictEqual(summary.totalRepaidPaise, 0);
    assert.strictEqual(summary.totalRemainingPaise, 50000);
    assert.strictEqual(summary.trackers[0].status, 'pending');
  });

  it('validates overpayment, zero/negative/3-decimal amounts, same payer/receiver, and invalid payment method', () => {
    assert.throws(() => getRepaymentStatus(50000, 50001), /cannot exceed/i);

    for (const amount of ['', '0', '-20', '10.555', '600']) {
      const { errors } = validateRepaymentForm({
        fromParticipantId: bhavyaId,
        toParticipantId: aaravId,
        amount,
        paymentMethod: 'UPI',
        note: '',
        remainingAmountPaise: 50000,
        hasValidSettlement: true,
      });
      assert.ok(errors.amount, `Expected error for "${amount}"`);
    }

    const samePerson = validateRepaymentForm({
      fromParticipantId: aaravId,
      toParticipantId: aaravId,
      amount: '10',
      paymentMethod: 'UPI',
      note: '',
      remainingAmountPaise: 50000,
      hasValidSettlement: true,
    });
    assert.ok(samePerson.errors.toParticipantId);

    const badMethod = validateRepaymentForm({
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amount: '10',
      paymentMethod: 'Cheque',
      note: '',
      remainingAmountPaise: 50000,
      hasValidSettlement: true,
    });
    assert.ok(badMethod.errors.paymentMethod);
  });
});
