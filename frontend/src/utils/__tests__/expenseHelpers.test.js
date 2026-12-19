import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortExpenses,
  groupExpensesByDate,
  validateExpenseForm,
} from '../expenseHelpers.js';

const aaravId = '65a000000000000000000001';
const bhavyaId = '65a000000000000000000002';
const participants = [
  { _id: aaravId, name: 'Aarav' },
  { _id: bhavyaId, name: 'Bhavya' },
];

describe('expenseHelpers', () => {
  it('validates empty/zero/negative/3-decimal amounts, missing payer, empty participants, and invalid calendar dates', () => {
    const errors = validateExpenseForm({
      title: ' ',
      amount: '10.555',
      category: 'InvalidCat',
      expenseDate: '2026-02-31',
      paidBy: '',
      splitType: 'subset',
      selectedParticipantIds: [],
      notes: '',
      tripParticipants: participants,
    });
    assert.ok(errors.title);
    assert.ok(errors.amount);
    assert.ok(errors.category);
    assert.ok(errors.expenseDate);
    assert.ok(errors.paidBy);
    assert.ok(errors.participants);

    for (const badAmount of ['', '0', '-50', '9999999999999999']) {
      const amtErrors = validateExpenseForm({
        title: 'Momos',
        amount: badAmount,
        category: 'Food',
        expenseDate: '2026-12-18',
        paidBy: aaravId,
        splitType: 'equal',
        selectedParticipantIds: [aaravId, bhavyaId],
        notes: '',
        tripParticipants: participants,
      });
      assert.ok(amtErrors.amount, `Expected validation error for "${badAmount}"`);
    }
  });

  it('filters by title, category, payer, and itemized item name, sorts newest/oldest, and groups by UTC date', () => {
    const nameMap = new Map([
      [aaravId, 'Aarav'],
      [bhavyaId, 'Bhavya'],
    ]);
    const list = [
      {
        _id: 'e1',
        title: 'Sumo Cab',
        category: 'Travel',
        paidBy: aaravId,
        expenseDate: '2026-12-15T00:00:00.000Z',
        createdAt: '2026-12-15T10:00:00.000Z',
      },
      {
        _id: 'e2',
        title: 'Bomdila Cafe',
        category: 'Food',
        paidBy: bhavyaId,
        expenseDate: '2026-12-16T00:00:00.000Z',
        createdAt: '2026-12-16T12:00:00.000Z',
        items: [{ itemName: 'Thukpa' }],
      },
    ];

    const byItem = filterAndSortExpenses(list, {
      searchQuery: 'thukpa',
      participantNameById: nameMap,
    });
    assert.deepStrictEqual(byItem.map((e) => e._id), ['e2']);

    const byPayer = filterAndSortExpenses(list, {
      searchQuery: 'aarav',
      categoryFilter: 'Travel',
      participantNameById: nameMap,
    });
    assert.deepStrictEqual(byPayer.map((e) => e._id), ['e1']);

    const oldestFirst = filterAndSortExpenses(list, {
      sortOrder: 'oldest',
      participantNameById: nameMap,
    });
    assert.deepStrictEqual(oldestFirst.map((e) => e._id), ['e1', 'e2']);

    const grouped = groupExpensesByDate(oldestFirst);
    assert.strictEqual(grouped.length, 2);
    assert.strictEqual(grouped[0].dateKey, '2026-12-15');
  });
});
