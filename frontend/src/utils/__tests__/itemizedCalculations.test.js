import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGstPaise,
  calculateItemBreakdown,
  calculateItemizedBill,
  validateItemizedBillForm,
} from '../itemizedCalculations.js';

const aaravId = '65a000000000000000000001';
const bhavyaId = '65a000000000000000000002';
const charanId = '65a000000000000000000003';
const diyaId = '65a000000000000000000004';

const participants = [
  { _id: aaravId, name: 'Aarav' },
  { _id: bhavyaId, name: 'Bhavya' },
  { _id: charanId, name: 'Charan' },
  { _id: diyaId, name: 'Diya' },
];

describe('itemizedCalculations and GST', () => {
  it('reproduces the official Arunachal worked restaurant example (Bomdila Restaurant = ₹1,110)', () => {
    const result = calculateItemizedBill({
      participants,
      items: [
        {
          itemName: 'Thukpa',
          baseAmountPaise: 60000,
          gstPercentage: 5,
          participantIds: [aaravId, bhavyaId, charanId],
        },
        {
          itemName: 'Special Platter',
          baseAmountPaise: 40000,
          gstPercentage: 18,
          participantIds: [diyaId],
        },
        {
          itemName: 'Bottled Water',
          baseAmountPaise: 800,
          gstPercentage: 0,
          participantIds: [aaravId, bhavyaId, charanId, diyaId],
        },
      ],
    });

    assert.strictEqual(result.baseTotalPaise, 100800);
    assert.strictEqual(result.gstTotalPaise, 10200);
    assert.strictEqual(result.totalAmountPaise, 111000);
    assert.deepStrictEqual(result.participantTotals, [
      { participantId: aaravId, name: 'Aarav', amountPaise: 21200 },
      { participantId: bhavyaId, name: 'Bhavya', amountPaise: 21200 },
      { participantId: charanId, name: 'Charan', amountPaise: 21200 },
      { participantId: diyaId, name: 'Diya', amountPaise: 47400 },
    ]);
    assert.strictEqual(
      result.splits.reduce((sum, s) => sum + s.amountPaise, 0),
      result.totalAmountPaise
    );
  });

  it('supports all GST slabs (0%, 5%, 12%, 18%, 28%) and integer half-up rounding', () => {
    assert.strictEqual(calculateGstPaise(10000, 0), 0);
    assert.strictEqual(calculateGstPaise(10000, 5), 500);
    assert.strictEqual(calculateGstPaise(10000, 12), 1200);
    assert.strictEqual(calculateGstPaise(10000, 18), 1800);
    assert.strictEqual(calculateGstPaise(10000, 28), 2800);
    assert.strictEqual(calculateGstPaise(105, 5), 5);
    assert.strictEqual(calculateGstPaise(110, 5), 6);
  });

  it('distributes remainder paise across selected participants and excludes non-consumers', () => {
    const item = calculateItemBreakdown({
      itemName: 'Momos',
      baseAmountPaise: 10000,
      gstPercentage: 0,
      participantIds: [aaravId, bhavyaId, charanId],
      tripParticipantIds: [aaravId, bhavyaId, charanId, diyaId],
    });
    assert.deepStrictEqual(item.individualShares, [
      { participantId: aaravId, amountPaise: 3334 },
      { participantId: bhavyaId, amountPaise: 3333 },
      { participantId: charanId, amountPaise: 3333 },
    ]);
  });

  it('rejects invalid GST rates, empty item names, invalid prices, empty consumers, and invalid calendar dates', () => {
    assert.throws(() => calculateGstPaise(10000, 15), /0%, 5%, 12%, 18%, or 28%/i);
    assert.throws(
      () =>
        calculateItemBreakdown({
          itemName: '   ',
          baseAmountPaise: 1000,
          gstPercentage: 5,
          participantIds: [aaravId],
        }),
      /Item name is required/i
    );
    assert.throws(
      () =>
        calculateItemizedBill({
          participants,
          items: [
            { itemName: 'Tea', baseAmountPaise: 1000, gstPercentage: 5, participantIds: [] },
          ],
        }),
      /at least one participant/i
    );

    const { errors } = validateItemizedBillForm({
      title: 'Cafe',
      paidBy: aaravId,
      expenseDate: '2026-02-31',
      notes: '',
      tripParticipants: participants,
      items: [{ id: 'i1', itemName: 'Tea', basePrice: '-10', gstPercentage: 5, participantIds: [] }],
    });
    assert.ok(errors.expenseDate);
    assert.ok(errors.itemErrors.i1.basePrice);
    assert.ok(errors.itemErrors.i1.participantIds);
  });
});
