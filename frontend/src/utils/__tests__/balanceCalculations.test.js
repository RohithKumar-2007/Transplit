import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNetBalances,
  calculateSettlementPlan,
  calculateSettlements,
  calculateTotalPaid,
  calculateTotalShares,
  EXACT_SETTLEMENT_PARTICIPANT_LIMIT,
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

  it('finds exact minimum transfers where greedy two-pointer is suboptimal', () => {
    // Counterexample 1: 1-to-1 pair + 3-subset -> optimal 3 transfers (greedy takes 4)
    const balancesWithPair = [
      { participantId: '65a000000000000000000101', name: 'P1', netBalancePaise: -50000 },
      { participantId: '65a000000000000000000102', name: 'P2', netBalancePaise: -40000 },
      { participantId: '65a000000000000000000103', name: 'P3', netBalancePaise: -10000 },
      { participantId: '65a000000000000000000104', name: 'P4', netBalancePaise: 60000 },
      { participantId: '65a000000000000000000105', name: 'P5', netBalancePaise: 40000 },
    ];
    const plan1 = calculateSettlementPlan(balancesWithPair);
    assert.strictEqual(plan1.strategy, 'exact_minimum');
    assert.strictEqual(plan1.settlements.length, 3);
    verifySettlementsResult(balancesWithPair, plan1.settlements);

    // Counterexample 2: No opposite pairs exist; partitions into two 3-person zero-sum subsets -> 4 transfers (greedy takes 5)
    const balancesNoPairs = [
      { participantId: '65a000000000000000000201', name: 'D1', netBalancePaise: -50000 },
      { participantId: '65a000000000000000000202', name: 'D2', netBalancePaise: -35000 },
      { participantId: '65a000000000000000000203', name: 'D3', netBalancePaise: -25000 },
      { participantId: '65a000000000000000000204', name: 'D4', netBalancePaise: -20000 },
      { participantId: '65a000000000000000000205', name: 'C1', netBalancePaise: 70000 },
      { participantId: '65a000000000000000000206', name: 'C2', netBalancePaise: 60000 },
    ];
    const plan2 = calculateSettlementPlan(balancesNoPairs);
    assert.strictEqual(plan2.strategy, 'exact_minimum');
    assert.strictEqual(plan2.settlements.length, 4);
    verifySettlementsResult(balancesNoPairs, plan2.settlements);
  });

  it('falls back deterministically when unmatched balances exceed exact optimization limit', () => {
    const largeBalances = [];
    let runningDebt = 0;
    for (let i = 1; i <= EXACT_SETTLEMENT_PARTICIPANT_LIMIT + 1; i += 1) {
      const debtPaise = i * 101; // prime-ish distinct amounts with zero 1-to-1 pair match against single creditor
      runningDebt += debtPaise;
      largeBalances.push({
        participantId: `65a0000000000000000003${String(i).padStart(2, '0')}`,
        name: `Debtor${i}`,
        netBalancePaise: -debtPaise,
      });
    }
    largeBalances.push({
      participantId: '65a000000000000000000399',
      name: 'CreditorMain',
      netBalancePaise: runningDebt,
    });

    const largePlan = calculateSettlementPlan(largeBalances);
    assert.strictEqual(largePlan.strategy, 'greedy_fallback');
    assert.strictEqual(largePlan.settlements.length, EXACT_SETTLEMENT_PARTICIPANT_LIMIT + 1);
    verifySettlementsResult(largeBalances, largePlan.settlements);
  });

  it('matches the exact 3-stop Arunachal worked example from the recruitment rubric', () => {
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
        title: 'Shared Sumo Cab',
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
    ];

    const balances = calculateNetBalances(participants, expenses, tripId);
    assert.deepStrictEqual(
      balances.map((b) => ({ name: b.name, paid: b.totalPaidPaise, share: b.totalSharePaise, net: b.netBalancePaise })),
      [
        { name: 'Aarav', paid: 40000, share: 31200, net: 8800 },
        { name: 'Bhavya', paid: 90000, share: 61200, net: 28800 },
        { name: 'Charan', paid: 111000, share: 61200, net: 49800 },
        { name: 'Diya', paid: 0, share: 87400, net: -87400 },
      ]
    );

    const plan = calculateSettlementPlan(balances);
    assert.strictEqual(plan.strategy, 'exact_minimum');
    assert.deepStrictEqual(
      plan.settlements.map((t) => ({ from: t.fromName, to: t.toName, amountPaise: t.amountPaise })),
      [
        { from: 'Diya', to: 'Charan', amountPaise: 49800 },
        { from: 'Diya', to: 'Bhavya', amountPaise: 28800 },
        { from: 'Diya', to: 'Aarav', amountPaise: 8800 },
      ]
    );
    verifySettlementsResult(balances, plan.settlements);
  });
});
