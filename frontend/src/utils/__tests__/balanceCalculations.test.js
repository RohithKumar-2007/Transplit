import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNetBalances,
  calculateSettlements,
  calculateTotalPaid,
  calculateTotalShares,
  verifyNetBalancesConsistency,
  verifySettlementsResult,
} from '../balanceCalculations.js';
import { calculateEqualSplit, calculateSubsetSplit } from '../splitCalculations.js';
import { calculateItemizedBill } from '../itemizedCalculations.js';

const aaravId = '65a000000000000000000001';
const bhavyaId = '65a000000000000000000002';
const charanId = '65a000000000000000000003';
const diyaId = '65a000000000000000000004';
const tripId = '65b000000000000000000010';

const participants = [
  { _id: aaravId, name: 'Aarav' },
  { _id: bhavyaId, name: 'Bhavya' },
  { _id: charanId, name: 'Charan' },
  { _id: diyaId, name: 'Diya' },
];

describe('balanceCalculations and settlements', () => {
  it('handles trip with one payer paying all expenses, equal split', () => {
    const expenses = [
      {
        tripId,
        title: 'Momos',
        amountPaise: 40000,
        paidBy: aaravId,
        splits: calculateEqualSplit(40000, [aaravId, bhavyaId, charanId, diyaId]),
      },
    ];
    const balances = calculateNetBalances(participants, expenses, tripId);
    assert.deepStrictEqual(
      balances.map((b) => ({ name: b.name, net: b.netBalancePaise, status: b.status })),
      [
        { name: 'Aarav', net: 30000, status: 'gets_back' },
        { name: 'Bhavya', net: -10000, status: 'owes' },
        { name: 'Charan', net: -10000, status: 'owes' },
        { name: 'Diya', net: -10000, status: 'owes' },
      ]
    );
    verifyNetBalancesConsistency(balances);
  });

  it('combines equal, subset, and itemized expenses with odd paise and non-payer', () => {
    const itemized = calculateItemizedBill({
      participants,
      items: [
        { itemName: 'Thukpa', baseAmountPaise: 60000, gstPercentage: 5, participantIds: [aaravId, bhavyaId, charanId] },
        { itemName: 'Special Platter', baseAmountPaise: 40000, gstPercentage: 18, participantIds: [diyaId] },
        { itemName: 'Water', baseAmountPaise: 800, gstPercentage: 0, participantIds: [aaravId, bhavyaId, charanId, diyaId] },
      ],
    });

    const expenses = [
      {
        tripId,
        title: 'Roadside Momos',
        amountPaise: 40000,
        paidBy: aaravId,
        splits: calculateEqualSplit(40000, [aaravId, bhavyaId, charanId, diyaId]),
      },
      {
        tripId,
        title: 'Shared Cab',
        amountPaise: 90000,
        paidBy: bhavyaId,
        splits: calculateSubsetSplit(
          90000,
          [bhavyaId, charanId, diyaId],
          [aaravId, bhavyaId, charanId, diyaId]
        ),
      },
      {
        tripId,
        title: 'Bomdila Restaurant',
        amountPaise: itemized.totalAmountPaise,
        paidBy: charanId,
        splits: itemized.splits,
      },
      {
        tripId,
        title: 'Odd Chai',
        amountPaise: 10000,
        paidBy: aaravId,
        splits: calculateSubsetSplit(
          10000,
          [aaravId, bhavyaId, charanId],
          [aaravId, bhavyaId, charanId, diyaId]
        ),
      },
    ];

    const paid = calculateTotalPaid(participants, expenses, tripId);
    const shares = calculateTotalShares(participants, expenses, tripId);
    const balances = calculateNetBalances(participants, expenses, tripId);
    const settlements = calculateSettlements(balances);

    const totalPaid = paid.reduce((sum, p) => sum + p.totalPaidPaise, 0);
    const totalShares = shares.reduce((sum, s) => sum + s.totalSharePaise, 0);
    assert.strictEqual(totalPaid, 251000);
    assert.strictEqual(totalShares, 251000);
    assert.strictEqual(paid[3].totalPaidPaise, 0); // Diya paid nothing
    verifyNetBalancesConsistency(balances);
    verifySettlementsResult(balances, settlements);
    assert.ok(settlements.every((t) => t.amountPaise > 0 && t.fromParticipantId !== t.toParticipantId));
  });

  it('handles empty trip and fully settled trip with zero transfers', () => {
    const emptyBalances = calculateNetBalances(participants, [], tripId);
    assert.ok(emptyBalances.every((b) => b.netBalancePaise === 0 && b.status === 'settled'));
    assert.deepStrictEqual(calculateSettlements(emptyBalances), []);

    const three = participants.slice(0, 3);
    const settledExpenses = [
      { tripId, title: 'Meal 1', amountPaise: 30000, paidBy: aaravId, splits: calculateEqualSplit(30000, [aaravId, bhavyaId, charanId]) },
      { tripId, title: 'Meal 2', amountPaise: 30000, paidBy: bhavyaId, splits: calculateEqualSplit(30000, [aaravId, bhavyaId, charanId]) },
      { tripId, title: 'Meal 3', amountPaise: 30000, paidBy: charanId, splits: calculateEqualSplit(30000, [aaravId, bhavyaId, charanId]) },
    ];
    const settledBalances = calculateNetBalances(three, settledExpenses, tripId);
    assert.ok(settledBalances.every((b) => b.netBalancePaise === 0 && b.status === 'settled'));
    assert.deepStrictEqual(calculateSettlements(settledBalances), []);
  });

  it('solves all core settlement scenarios cleanly without rounding loss', () => {
    // Scenario 1: A owes ₹100, B receives ₹100
    const s1 = calculateSettlements([
      { participantId: aaravId, name: 'Aarav', netBalancePaise: -10000 },
      { participantId: bhavyaId, name: 'Bhavya', netBalancePaise: 10000 },
    ]);
    assert.deepStrictEqual(s1, [
      { fromParticipantId: aaravId, fromName: 'Aarav', toParticipantId: bhavyaId, toName: 'Bhavya', amountPaise: 10000 },
    ]);

    // Scenario 2: A owes ₹100, B owes ₹50, C receives ₹150
    const b2 = [
      { participantId: aaravId, name: 'Aarav', netBalancePaise: -10000 },
      { participantId: bhavyaId, name: 'Bhavya', netBalancePaise: -5000 },
      { participantId: charanId, name: 'Charan', netBalancePaise: 15000 },
    ];
    const s2 = calculateSettlements(b2);
    assert.strictEqual(s2.length, 2);
    verifySettlementsResult(b2, s2);

    // Scenario 3: A receives ₹100, B receives ₹50, C owes ₹150
    const b3 = [
      { participantId: aaravId, name: 'Aarav', netBalancePaise: 10000 },
      { participantId: bhavyaId, name: 'Bhavya', netBalancePaise: 5000 },
      { participantId: charanId, name: 'Charan', netBalancePaise: -15000 },
    ];
    const s3 = calculateSettlements(b3);
    assert.strictEqual(s3.length, 2);
    verifySettlementsResult(b3, s3);

    // Scenario 5: Remainder paise balances settle to exact 0
    const b5 = [
      { participantId: aaravId, name: 'Aarav', netBalancePaise: 6666 },
      { participantId: bhavyaId, name: 'Bhavya', netBalancePaise: -3333 },
      { participantId: charanId, name: 'Charan', netBalancePaise: -3333 },
    ];
    const s5 = calculateSettlements(b5);
    verifySettlementsResult(b5, s5);
  });
});
