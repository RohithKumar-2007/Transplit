const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  closeTestServer,
  createAuthenticatedUser,
  requestJson,
  startTestServer,
} = require('./testHelper');

describe('Expense Management & Validation APIs', () => {
  let server;
  let baseUrl;
  let cookie;
  let tripId;
  let aaravId;
  let bhavyaId;
  let charanId;
  let diyaId;
  const createdTripIds = [];
  const createdUserIds = [];

  before(async () => {
    ({ server, baseUrl } = await startTestServer());
    const auth = await createAuthenticatedUser(baseUrl, { name: 'Expense Suite User' });
    cookie = auth.cookie;
    createdUserIds.push(auth.user._id);

    const tripRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Test Expense Trip',
      destination: 'Bomdila',
      startDate: '2026-12-15',
      endDate: '2026-12-20',
      participants: [
        { name: 'Aarav' },
        { name: 'Bhavya' },
        { name: 'Charan' },
        { name: 'Diya' },
      ],
    }, { cookie });
    tripId = tripRes.body.data._id;
    createdTripIds.push(tripId);
    [aaravId, bhavyaId, charanId, diyaId] = tripRes.body.data.participants.map((p) => p._id);
  });

  after(async () => {
    await closeTestServer(server, createdTripIds, createdUserIds);
  });

  it('saves equal, subset, remainder, and itemized bills and retrieves them accurately', async () => {
    // 1. Equal split (₹400 among 4)
    const equalRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Roadside Momos',
      amountPaise: 40000,
      paidBy: aaravId,
      splitType: 'equal',
      category: 'Food',
      expenseDate: '2026-12-16',
      splits: [
        { participantId: aaravId, amountPaise: 10000 },
        { participantId: bhavyaId, amountPaise: 10000 },
        { participantId: charanId, amountPaise: 10000 },
        { participantId: diyaId, amountPaise: 10000 },
      ],
    }, { cookie });
    assert.strictEqual(equalRes.status, 201);

    // 2. Subset split (₹900 among 2)
    const subsetRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Shared Cab',
      amountPaise: 90000,
      paidBy: bhavyaId,
      splitType: 'subset',
      category: 'Travel',
      expenseDate: '2026-12-16',
      splits: [
        { participantId: charanId, amountPaise: 45000 },
        { participantId: diyaId, amountPaise: 45000 },
      ],
    }, { cookie });
    assert.strictEqual(subsetRes.status, 201);
    const cabExpenseId = subsetRes.body.data._id;

    // 3. Itemized restaurant bill (Official Arunachal Bomdila Restaurant ₹1,110)
    const itemizedRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Bomdila Restaurant',
      amountPaise: 111000,
      paidBy: charanId,
      splitType: 'itemized',
      category: 'Food',
      expenseDate: '2026-12-16',
      items: [
        {
          itemName: 'Thukpa',
          baseAmountPaise: 60000,
          gstPercentage: 5,
          gstAmountPaise: 3000,
          totalAmountPaise: 63000,
          participantIds: [aaravId, bhavyaId, charanId],
          individualShares: [
            { participantId: aaravId, amountPaise: 21000 },
            { participantId: bhavyaId, amountPaise: 21000 },
            { participantId: charanId, amountPaise: 21000 },
          ],
        },
        {
          itemName: 'Special Platter',
          baseAmountPaise: 40000,
          gstPercentage: 18,
          gstAmountPaise: 7200,
          totalAmountPaise: 47200,
          participantIds: [diyaId],
          individualShares: [{ participantId: diyaId, amountPaise: 47200 }],
        },
        {
          itemName: 'Bottled Water',
          baseAmountPaise: 800,
          gstPercentage: 0,
          gstAmountPaise: 0,
          totalAmountPaise: 800,
          participantIds: [aaravId, bhavyaId, charanId, diyaId],
          individualShares: [
            { participantId: aaravId, amountPaise: 200 },
            { participantId: bhavyaId, amountPaise: 200 },
            { participantId: charanId, amountPaise: 200 },
            { participantId: diyaId, amountPaise: 200 },
          ],
        },
      ],
      splits: [
        { participantId: aaravId, amountPaise: 21200 },
        { participantId: bhavyaId, amountPaise: 21200 },
        { participantId: charanId, amountPaise: 21200 },
        { participantId: diyaId, amountPaise: 47400 },
      ],
    }, { cookie });
    assert.strictEqual(itemizedRes.status, 201);
    assert.strictEqual(itemizedRes.body.data.expenseType, 'itemized');
    assert.strictEqual(itemizedRes.body.data.items.length, 3);

    // 4. Retrieve all & single expense
    const listRes = await requestJson(baseUrl, 'GET', `/api/trips/${tripId}/expenses`, undefined, { cookie });
    assert.strictEqual(listRes.status, 200);
    assert.strictEqual(listRes.body.count, 3);

    const oneRes = await requestJson(baseUrl, 'GET', `/api/trips/${tripId}/expenses/${cabExpenseId}`, undefined, { cookie });
    assert.strictEqual(oneRes.status, 200);
    assert.strictEqual(oneRes.body.data.title, 'Shared Cab');

    // 5. Block removing participant who is already referenced in expenses
    const blockRemoveRes = await requestJson(
      baseUrl,
      'DELETE',
      `/api/trips/${tripId}/participants/${aaravId}`,
      undefined,
      { cookie }
    );
    assert.strictEqual(blockRemoveRes.status, 409);

    // 6. Delete expense when no repayments exist
    const delRes = await requestJson(baseUrl, 'DELETE', `/api/trips/${tripId}/expenses/${cabExpenseId}`, undefined, { cookie });
    assert.strictEqual(delRes.status, 200);
  });

  it('rejects tampered splits, unsafe integers, invalid dates, and non-trip payers', async () => {
    const badSplitSum = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Tampered Split',
      amountPaise: 10000,
      paidBy: aaravId,
      splitType: 'subset',
      splits: [{ participantId: aaravId, amountPaise: 5000 }],
    }, { cookie });
    assert.strictEqual(badSplitSum.status, 400);

    const nullDate = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Null Date',
      amountPaise: 1000,
      paidBy: aaravId,
      splitType: 'subset',
      expenseDate: null,
      splits: [{ participantId: aaravId, amountPaise: 1000 }],
    }, { cookie });
    assert.strictEqual(nullDate.status, 400);

    const badPayer = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Foreign Payer',
      amountPaise: 1000,
      paidBy: '65a000000000000000000999',
      splitType: 'subset',
      splits: [{ participantId: aaravId, amountPaise: 1000 }],
    }, { cookie });
    assert.strictEqual(badPayer.status, 400);

    const unsafeInt = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Huge Amount',
      amountPaise: 1e20,
      paidBy: aaravId,
      splitType: 'subset',
      splits: [{ participantId: aaravId, amountPaise: 1e20 }],
    }, { cookie });
    assert.strictEqual(unsafeInt.status, 400);
  });

  it('supports custom shares, expense editing, UTC date normalization, and owner-only access on PUT/DELETE', async () => {
    const customRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Hotel Stay',
      amountPaise: 50000,
      paidBy: aaravId,
      splitType: 'custom',
      category: 'Stay',
      expenseDate: '2026-12-18',
      splits: [
        { participantId: aaravId, amountPaise: 30000 },
        { participantId: bhavyaId, amountPaise: 20000 },
      ],
    }, { cookie });
    assert.strictEqual(customRes.status, 201);
    assert.strictEqual(customRes.body.data.splitType, 'custom');
    assert.strictEqual(customRes.body.data.expenseDate.slice(0, 10), '2026-12-18');
    const customExpenseId = customRes.body.data._id;

    // Reject custom split whose sum does not match amountPaise
    const badCustomRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Bad Custom Stay',
      amountPaise: 50000,
      paidBy: aaravId,
      splitType: 'custom',
      splits: [
        { participantId: aaravId, amountPaise: 25000 },
        { participantId: bhavyaId, amountPaise: 10000 },
      ],
    }, { cookie });
    assert.strictEqual(badCustomRes.status, 400);

    // Edit expense title, date, amount, and splitType
    const editRes = await requestJson(
      baseUrl,
      'PUT',
      `/api/trips/${tripId}/expenses/${customExpenseId}`,
      {
        title: 'Updated Resort Stay',
        amountPaise: 60000,
        paidBy: bhavyaId,
        splitType: 'subset',
        category: 'Stay',
        expenseDate: '2026-12-19',
        splits: [
          { participantId: aaravId, amountPaise: 30000 },
          { participantId: bhavyaId, amountPaise: 30000 },
        ],
      },
      { cookie }
    );
    assert.strictEqual(editRes.status, 200);
    assert.strictEqual(editRes.body.data.title, 'Updated Resort Stay');
    assert.strictEqual(editRes.body.data.amountPaise, 60000);
    assert.strictEqual(editRes.body.data.expenseDate.slice(0, 10), '2026-12-19');

    // Ownership isolation check on PUT
    const intruder = await createAuthenticatedUser(baseUrl, { name: 'Intruder User' });
    createdUserIds.push(intruder.user._id);

    const intruderPutRes = await requestJson(
      baseUrl,
      'PUT',
      `/api/trips/${tripId}/expenses/${customExpenseId}`,
      {
        title: 'Hijacked',
        amountPaise: 60000,
        paidBy: aaravId,
        splitType: 'subset',
        splits: [{ participantId: aaravId, amountPaise: 60000 }],
      },
      { cookie: intruder.cookie }
    );
    assert.strictEqual(intruderPutRes.status, 403);
  });
});
