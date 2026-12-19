const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  closeTestServer,
  requestJson,
  startTestServer,
} = require('./testHelper');

describe('Trip Management & Participant APIs', () => {
  let server;
  let baseUrl;
  const createdTripIds = [];

  before(async () => {
    ({ server, baseUrl } = await startTestServer());
  });

  after(async () => {
    await closeTestServer(server, createdTripIds);
  });

  it('creates, retrieves, and manages participants cleanly while preventing invalid requests', async () => {
    // 1. Valid trip creation
    const createRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Test Arunachal Trip',
      destination: 'Tawang',
      startDate: '2026-12-20',
      endDate: '2026-12-25',
      description: 'Winter group trip',
      participants: [{ name: 'Aarav' }],
    });
    assert.strictEqual(createRes.status, 201);
    assert.strictEqual(createRes.body.success, true);
    const tripId = createRes.body.data._id;
    createdTripIds.push(tripId);

    // Ensure secrets/MONGO_URI are never leaked in responses
    assert.strictEqual(JSON.stringify(createRes.body).includes('mongodb+srv://'), false);

    // 2. Reject missing fields, invalid date, endDate < startDate, duplicate initial participants
    const missingRes = await requestJson(baseUrl, 'POST', '/api/trips', { name: 'Incomplete' });
    assert.strictEqual(missingRes.status, 400);

    const invalidDateRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Bad Date Trip',
      destination: 'Goa',
      startDate: 'not-a-date',
      endDate: '2026-12-25',
    });
    assert.strictEqual(invalidDateRes.status, 400);

    const rolloverDateRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Feb 31 Trip',
      destination: 'Goa',
      startDate: '2026-02-31',
      endDate: '2026-03-05',
    });
    assert.strictEqual(rolloverDateRes.status, 400);

    const reversedDatesRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Reversed Trip',
      destination: 'Goa',
      startDate: '2026-12-25',
      endDate: '2026-12-20',
    });
    assert.strictEqual(reversedDatesRes.status, 400);

    const dupInitRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Dup Friends Trip',
      destination: 'Goa',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      participants: [{ name: 'Aarav' }, { name: ' aarav ' }],
    });
    assert.strictEqual(dupInitRes.status, 409);

    // 3. Retrieve trips & single trip + invalid ID / nonexistent ID
    const allRes = await requestJson(baseUrl, 'GET', '/api/trips');
    assert.strictEqual(allRes.status, 200);
    assert.ok(allRes.body.data.some((t) => t._id === tripId));

    const getOneRes = await requestJson(baseUrl, 'GET', `/api/trips/${tripId}`);
    assert.strictEqual(getOneRes.status, 200);
    assert.strictEqual(getOneRes.body.data.name, 'Test Arunachal Trip');

    const badIdRes = await requestJson(baseUrl, 'GET', '/api/trips/invalid-id');
    assert.strictEqual(badIdRes.status, 400);

    const missingTripRes = await requestJson(baseUrl, 'GET', '/api/trips/65a000000000000000000999');
    assert.strictEqual(missingTripRes.status, 404);

    // 4. Add participant, block case-insensitive duplicate, remove participant
    const addRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/participants`, {
      name: 'Bhavya',
    });
    assert.strictEqual(addRes.status, 201);
    const bhavyaId = addRes.body.data._id;

    const dupAddRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/participants`, {
      name: ' bhavya ',
    });
    assert.strictEqual(dupAddRes.status, 409);

    const delRes = await requestJson(
      baseUrl,
      'DELETE',
      `/api/trips/${tripId}/participants/${bhavyaId}`
    );
    assert.strictEqual(delRes.status, 200);

    // 5. Isolation between trips
    const trip2Res = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Test Second Trip',
      destination: 'Coorg',
      startDate: '2026-12-26',
      endDate: '2026-12-28',
      participants: [{ name: 'Charan' }],
    });
    assert.strictEqual(trip2Res.status, 201);
    createdTripIds.push(trip2Res.body.data._id);

    const t1After = await requestJson(baseUrl, 'GET', `/api/trips/${tripId}`);
    assert.strictEqual(t1After.body.data.participants.length, 1);
    assert.strictEqual(t1After.body.data.participants[0].name, 'Aarav');

    // 6. Verify aggregated totalExpensesPaise & expenseCount in GET /api/trips
    const aaravId = t1After.body.data.participants[0]._id;
    const expCreate = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/expenses`, {
      title: 'Bus Ticket',
      amountPaise: 45000,
      paidBy: aaravId,
      splitType: 'equal',
      category: 'Travel',
      expenseDate: '2026-12-21',
      splits: [{ participantId: aaravId, amountPaise: 45000 }],
    });
    assert.strictEqual(expCreate.status, 201);

    const allTripsWithSums = await requestJson(baseUrl, 'GET', '/api/trips');
    const enrichedT1 = allTripsWithSums.body.data.find((t) => t._id === tripId);
    const enrichedT2 = allTripsWithSums.body.data.find((t) => t._id === trip2Res.body.data._id);
    assert.strictEqual(enrichedT1.totalExpensesPaise, 45000);
    assert.strictEqual(enrichedT1.expenseCount, 1);
    assert.strictEqual(enrichedT2.totalExpensesPaise, 0);
    assert.strictEqual(enrichedT2.expenseCount, 0);
  });
});
