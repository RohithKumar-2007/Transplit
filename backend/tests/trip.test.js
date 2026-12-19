const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  closeTestServer,
  createAuthenticatedUser,
  requestJson,
  startTestServer,
} = require('./testHelper');

describe('Trip Management & Participant APIs', () => {
  let server;
  let baseUrl;
  let cookie;
  const createdTripIds = [];
  const createdUserIds = [];

  before(async () => {
    ({ server, baseUrl } = await startTestServer());
    const auth = await createAuthenticatedUser(baseUrl, { name: 'Trip Suite User' });
    cookie = auth.cookie;
    createdUserIds.push(auth.user._id);
  });

  after(async () => {
    await closeTestServer(server, createdTripIds, createdUserIds);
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
    }, { cookie });
    assert.strictEqual(createRes.status, 201);
    assert.strictEqual(createRes.body.success, true);
    const tripId = createRes.body.data._id;
    createdTripIds.push(tripId);

    // Ensure secrets/MONGO_URI are never leaked in responses
    assert.strictEqual(JSON.stringify(createRes.body).includes('mongodb+srv://'), false);

    // 2. Reject missing fields, invalid date, endDate < startDate, duplicate initial participants
    const missingRes = await requestJson(baseUrl, 'POST', '/api/trips', { name: 'Incomplete' }, { cookie });
    assert.strictEqual(missingRes.status, 400);

    const invalidDateRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Bad Date Trip',
      destination: 'Goa',
      startDate: 'not-a-date',
      endDate: '2026-12-25',
    }, { cookie });
    assert.strictEqual(invalidDateRes.status, 400);

    const rolloverDateRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Feb 31 Trip',
      destination: 'Goa',
      startDate: '2026-02-31',
      endDate: '2026-03-05',
    }, { cookie });
    assert.strictEqual(rolloverDateRes.status, 400);

    const reversedDatesRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Reversed Trip',
      destination: 'Goa',
      startDate: '2026-12-25',
      endDate: '2026-12-20',
    }, { cookie });
    assert.strictEqual(reversedDatesRes.status, 400);

    const dupInitRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Dup Friends Trip',
      destination: 'Goa',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      participants: [{ name: 'Aarav' }, { name: ' aarav ' }],
    }, { cookie });
    assert.strictEqual(dupInitRes.status, 409);

    // 3. Retrieve trips & single trip + invalid ID / nonexistent ID
    const allRes = await requestJson(baseUrl, 'GET', '/api/trips', undefined, { cookie });
    assert.strictEqual(allRes.status, 200);
    assert.ok(allRes.body.data.some((t) => t._id === tripId));

    const getOneRes = await requestJson(baseUrl, 'GET', `/api/trips/${tripId}`, undefined, { cookie });
    assert.strictEqual(getOneRes.status, 200);
    assert.strictEqual(getOneRes.body.data.name, 'Test Arunachal Trip');

    const badIdRes = await requestJson(baseUrl, 'GET', '/api/trips/invalid-id', undefined, { cookie });
    assert.strictEqual(badIdRes.status, 400);

    const missingTripRes = await requestJson(baseUrl, 'GET', '/api/trips/65a000000000000000000999', undefined, { cookie });
    assert.strictEqual(missingTripRes.status, 404);

    // 4. Add participant, block case-insensitive duplicate, remove participant
    const addRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/participants`, {
      name: 'Bhavya',
    }, { cookie });
    assert.strictEqual(addRes.status, 201);
    const bhavyaId = addRes.body.data._id;

    const dupAddRes = await requestJson(baseUrl, 'POST', `/api/trips/${tripId}/participants`, {
      name: ' bhavya ',
    }, { cookie });
    assert.strictEqual(dupAddRes.status, 409);

    const delRes = await requestJson(
      baseUrl,
      'DELETE',
      `/api/trips/${tripId}/participants/${bhavyaId}`,
      undefined,
      { cookie }
    );
    assert.strictEqual(delRes.status, 200);

    // 5. Isolation between trips
    const trip2Res = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Test Second Trip',
      destination: 'Coorg',
      startDate: '2026-12-26',
      endDate: '2026-12-28',
      participants: [{ name: 'Charan' }],
    }, { cookie });
    assert.strictEqual(trip2Res.status, 201);
    createdTripIds.push(trip2Res.body.data._id);

    const t1After = await requestJson(baseUrl, 'GET', `/api/trips/${tripId}`, undefined, { cookie });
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
    }, { cookie });
    assert.strictEqual(expCreate.status, 201);

    const allTripsWithSums = await requestJson(baseUrl, 'GET', '/api/trips', undefined, { cookie });
    const enrichedT1 = allTripsWithSums.body.data.find((t) => t._id === tripId);
    const enrichedT2 = allTripsWithSums.body.data.find((t) => t._id === trip2Res.body.data._id);
    assert.strictEqual(enrichedT1.totalExpensesPaise, 45000);
    assert.strictEqual(enrichedT1.expenseCount, 1);
    assert.strictEqual(enrichedT2.totalExpensesPaise, 0);
    assert.strictEqual(enrichedT2.expenseCount, 0);

    // 7. Create trip with optional destination omitted
    const noDestRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Weekend Getaway',
      startDate: '2026-12-27',
      endDate: '2026-12-28',
    }, { cookie });
    assert.strictEqual(noDestRes.status, 201);
    assert.strictEqual(noDestRes.body.data.destination, '');
    createdTripIds.push(noDestRes.body.data._id);
  });

  it('supports creator opt-in without duplicates and creator opt-out cleanly', async () => {
    const optInRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Creator Included Trip',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      includeCreator: true,
      participants: [{ name: 'Trip Suite User' }, { name: 'Bhavya' }],
    }, { cookie });
    assert.strictEqual(optInRes.status, 201);
    const optInTripId = optInRes.body.data._id;
    createdTripIds.push(optInTripId);

    assert.strictEqual(optInRes.body.data.participants.length, 2);
    const creatorRows = optInRes.body.data.participants.filter((p) => p.isCreator);
    assert.strictEqual(creatorRows.length, 1);
    assert.strictEqual(creatorRows[0].name, 'Trip Suite User');

    // Duplicate creator addition via participant endpoint must return 409
    const dupCreatorRes = await requestJson(baseUrl, 'POST', `/api/trips/${optInTripId}/participants`, {
      name: 'Someone Else',
      isCreator: true,
    }, { cookie });
    assert.strictEqual(dupCreatorRes.status, 409);

    const optOutRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Organizer Only Trip',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      includeCreator: false,
      participants: [{ name: 'Bhavya' }],
    }, { cookie });
    assert.strictEqual(optOutRes.status, 201);
    createdTripIds.push(optOutRes.body.data._id);
    assert.strictEqual(optOutRes.body.data.participants.length, 1);
    assert.strictEqual(optOutRes.body.data.participants[0].isCreator, false);
  });
});
