const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  closeTestServer,
  createAuthenticatedUser,
  requestJson,
  startTestServer,
} = require('./testHelper');

describe('Repayment Tracking & Concurrency APIs', () => {
  let server;
  let baseUrl;
  let cookie;
  let tripId;
  let expenseId;
  let aaravId;
  let bhavyaId;
  const createdTripIds = [];
  const createdUserIds = [];

  before(async () => {
    ({ server, baseUrl } = await startTestServer());
    const auth = await createAuthenticatedUser(baseUrl, { name: 'Repayment Suite User' });
    cookie = auth.cookie;
    createdUserIds.push(auth.user._id);

    const tripRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Test Repayment Trip',
      destination: 'Shillong',
      startDate: '2026-12-15',
      endDate: '2026-12-20',
      participants: [{ name: 'Aarav' }, { name: 'Bhavya' }],
    }, { cookie });
    tripId = tripRes.body.data._id;
    createdTripIds.push(tripId);
    [aaravId, bhavyaId] = tripRes.body.data.participants.map((p) => p._id);

    // Aarav pays ₹1,000 equal split -> Bhavya owes Aarav ₹500 (50000 paise)
    const expRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Hotel Stay',
      amountPaise: 100000,
      paidBy: aaravId,
      splitType: 'equal',
      category: 'Stay',
      expenseDate: '2026-12-16',
      splits: [
        { participantId: aaravId, amountPaise: 50000 },
        { participantId: bhavyaId, amountPaise: 50000 },
      ],
    }, { cookie });
    expenseId = expRes.body.data._id;
  });

  after(async () => {
    await closeTestServer(server, createdTripIds, createdUserIds);
  });

  it('records partial repayments safely, blocks concurrent overpayment, and preserves expenses', async () => {
    // 1. Reject invalid repayments (zero, negative, same person, wrong direction, invalid method, overpayment)
    const zeroRes = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId,
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amountPaise: 0,
      paymentMethod: 'UPI',
    }, { cookie });
    assert.strictEqual(zeroRes.status, 400);

    const samePersonRes = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId,
      fromParticipantId: bhavyaId,
      toParticipantId: bhavyaId,
      amountPaise: 1000,
      paymentMethod: 'UPI',
    }, { cookie });
    assert.strictEqual(samePersonRes.status, 400);

    const wrongDirectionRes = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId,
      fromParticipantId: aaravId,
      toParticipantId: bhavyaId,
      amountPaise: 1000,
      paymentMethod: 'UPI',
    }, { cookie });
    assert.strictEqual(wrongDirectionRes.status, 400);

    const badMethodRes = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId,
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amountPaise: 1000,
      paymentMethod: 'Crypto',
    }, { cookie });
    assert.strictEqual(badMethodRes.status, 400);

    const nullDateRes = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId,
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amountPaise: 1000,
      paymentMethod: 'UPI',
      paidAt: null,
    }, { cookie });
    assert.strictEqual(nullDateRes.status, 400);

    const overpayRes = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId,
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amountPaise: 60000,
      paymentMethod: 'UPI',
    }, { cookie });
    assert.strictEqual(overpayRes.status, 400);

    // 2. Partial repayments: ₹100 + ₹150 -> ₹250 remaining
    const r1 = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId,
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amountPaise: 10000,
      paymentMethod: 'UPI',
      note: 'Part 1',
    }, { cookie });
    assert.strictEqual(r1.status, 201);

    const r2 = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId,
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amountPaise: 15000,
      paymentMethod: 'Cash',
      note: 'Part 2',
    }, { cookie });
    assert.strictEqual(r2.status, 201);

    const pairRes = await requestJson(
      baseUrl,
      'GET',
      `/api/repayments/trip/${tripId}/pair/${bhavyaId}/${aaravId}`,
      undefined,
      { cookie }
    );
    assert.strictEqual(pairRes.status, 200);
    assert.deepStrictEqual(pairRes.body.summary, {
      originalAmountPaise: 50000,
      totalRepaidPaise: 25000,
      remainingAmountPaise: 25000,
    });

    // 3. Block deleting expense while repayments exist
    const delExpBlocked = await requestJson(
      baseUrl,
      'DELETE',
      `/api/trips/${tripId}/expenses/${expenseId}`,
      undefined,
      { cookie }
    );
    assert.strictEqual(delExpBlocked.status, 409);

    // 4. Concurrent final repayment race test: two simultaneous 25000-paise requests -> [201, 400]
    const finalPayload = {
      tripId,
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amountPaise: 25000,
      paymentMethod: 'Bank Transfer',
      note: 'Final settlement',
    };

    const [c1, c2] = await Promise.all([
      requestJson(baseUrl, 'POST', '/api/repayments', finalPayload, { cookie }),
      requestJson(baseUrl, 'POST', '/api/repayments', finalPayload, { cookie }),
    ]);
    const sortedStatuses = [c1.status, c2.status].sort();
    assert.deepStrictEqual(sortedStatuses, [201, 400]);

    // 5. Verify all 3 repayments persisted and original expense is untouched
    const historyRes = await requestJson(baseUrl, 'GET', `/api/repayments/trip/${tripId}`, undefined, { cookie });
    assert.strictEqual(historyRes.status, 200);
    assert.strictEqual(historyRes.body.count, 3);

    const expAfter = await requestJson(baseUrl, 'GET', `/api/trips/${tripId}/expenses/${expenseId}`, undefined, { cookie });
    assert.strictEqual(expAfter.status, 200);
    assert.strictEqual(expAfter.body.data.amountPaise, 100000);

    // 6. Non-financial edit preserves repayments, while financial edit requires reset confirmation
    const metaEditRes = await requestJson(
      baseUrl,
      'PUT',
      `/api/trips/${tripId}/expenses/${expenseId}`,
      {
        title: 'Hotel Room Stay',
        amountPaise: 100000,
        paidBy: aaravId,
        splitType: 'equal',
        category: 'Stay',
        expenseDate: '2026-12-20',
        splits: [
          { participantId: aaravId, amountPaise: 50000 },
          { participantId: bhavyaId, amountPaise: 50000 },
        ],
      },
      { cookie }
    );
    assert.strictEqual(metaEditRes.status, 200);

    const blockedAmountEdit = await requestJson(
      baseUrl,
      'PUT',
      `/api/trips/${tripId}/expenses/${expenseId}`,
      {
        title: 'Hotel Room Stay',
        amountPaise: 80000,
        paidBy: aaravId,
        splitType: 'equal',
        category: 'Stay',
        expenseDate: '2026-12-20',
        splits: [
          { participantId: aaravId, amountPaise: 40000 },
          { participantId: bhavyaId, amountPaise: 40000 },
        ],
      },
      { cookie }
    );
    assert.strictEqual(blockedAmountEdit.status, 409);
    assert.strictEqual(blockedAmountEdit.body.requiresRepaymentReset, true);

    const confirmedResetDelete = await requestJson(
      baseUrl,
      'DELETE',
      `/api/trips/${tripId}/expenses/${expenseId}?resetRepayments=true`,
      undefined,
      { cookie }
    );
    assert.strictEqual(confirmedResetDelete.status, 200);
    assert.strictEqual(confirmedResetDelete.body.data.clearedRepaymentsCount, 3);

    const remainingRepayments = await requestJson(
      baseUrl,
      'GET',
      `/api/repayments/trip/${tripId}`,
      undefined,
      { cookie }
    );
    assert.strictEqual(remainingRepayments.status, 200);
    assert.strictEqual(remainingRepayments.body.count, 0);
  });
});
