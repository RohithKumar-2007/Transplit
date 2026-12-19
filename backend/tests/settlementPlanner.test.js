const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  EXACT_SETTLEMENT_PARTICIPANT_LIMIT,
  solveMinimumSettlements,
} = require('../utils/settlementPlanner');

describe('Backend settlementPlanner optimality and fallback', () => {
  it('computes exact minimum transfers when greedy two-pointer would use extra transfers', () => {
    const creditors = [
      { participantId: 'c1', name: 'C1', remainingPaise: 70000 },
      { participantId: 'c2', name: 'C2', remainingPaise: 60000 },
    ];
    const debtors = [
      { participantId: 'd1', name: 'D1', remainingPaise: 50000 },
      { participantId: 'd2', name: 'D2', remainingPaise: 35000 },
      { participantId: 'd3', name: 'D3', remainingPaise: 25000 },
      { participantId: 'd4', name: 'D4', remainingPaise: 20000 },
    ];

    const settlements = solveMinimumSettlements(creditors, debtors);
    assert.strictEqual(settlements.length, 4);

    const totalOutgoing = settlements.reduce((sum, s) => sum + s.amountPaise, 0);
    assert.strictEqual(totalOutgoing, 130000);
  });

  it('handles groups larger than EXACT_SETTLEMENT_PARTICIPANT_LIMIT via deterministic fallback', () => {
    const debtors = [];
    let total = 0;
    for (let i = 1; i <= EXACT_SETTLEMENT_PARTICIPANT_LIMIT + 1; i += 1) {
      const amount = i * 101;
      total += amount;
      debtors.push({ participantId: `d${i}`, name: `D${i}`, remainingPaise: amount });
    }
    const creditors = [{ participantId: 'c1', name: 'C1', remainingPaise: total }];

    const settlements = solveMinimumSettlements(creditors, debtors);
    assert.strictEqual(settlements.length, EXACT_SETTLEMENT_PARTICIPANT_LIMIT + 1);
    assert.strictEqual(
      settlements.reduce((sum, s) => sum + s.amountPaise, 0),
      total
    );
  });
});
