const { after, before, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Trip = require('../models/Trip');
const User = require('../models/User');
const { getAuthCookieOptions } = require('../utils/authTokens');
const {
  MAX_FAILED_ATTEMPTS_PER_PAIR,
  WINDOW_MS,
  getRateLimitStoreSize,
  pruneExpiredBuckets,
  recordFailedLoginAttempt,
  resetRateLimitStore,
} = require('../middleware/rateLimitMiddleware');
const {
  closeTestServer,
  createAuthenticatedUser,
  requestJson,
  startTestServer,
} = require('./testHelper');

describe('Authentication, Authorization & Ownership Isolation APIs', () => {
  let server;
  let baseUrl;
  const createdTripIds = [];
  const createdUserIds = [];

  before(async () => {
    ({ server, baseUrl } = await startTestServer());
  });

  after(async () => {
    await closeTestServer(server, createdTripIds, createdUserIds);
  });

  it('registers users safely, prevents duplicate/invalid registration, verifies login/logout/rate-limit, and hides hashes', async () => {
    // 1. Invalid registration validation
    const shortNameRes = await requestJson(baseUrl, 'POST', '/api/auth/register', {
      name: 'A',
      email: 'bad-email',
      password: '123',
      confirmPassword: '456',
    });
    assert.strictEqual(shortNameRes.status, 400);

    const mismatchRes = await requestJson(baseUrl, 'POST', '/api/auth/register', {
      name: 'Valid Name',
      email: 'valid-mismatch@transplit.test',
      password: 'Password123',
      confirmPassword: 'Password999',
    });
    assert.strictEqual(mismatchRes.status, 400);

    // 2. Successful registration + HTTP-only cookie + bcrypt hash stored & hidden
    const email = `aarav-auth-${Date.now()}@transplit.test`;
    const regRes = await requestJson(baseUrl, 'POST', '/api/auth/register', {
      name: 'Aarav Auth',
      email,
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.strictEqual(regRes.status, 201);
    assert.strictEqual(regRes.body.success, true);
    assert.strictEqual(regRes.body.data.user.email, email.toLowerCase());
    assert.strictEqual(regRes.body.data.user.passwordHash, undefined);
    assert.ok(regRes.cookie.includes('transplit_token='));
    assert.ok(
      regRes.setCookieHeaders.some((header) => /HttpOnly/i.test(header))
    );
    const userId = regRes.body.data.user._id;
    createdUserIds.push(userId);

    const storedUser = await User.findById(userId).select('+passwordHash');
    assert.ok(storedUser.passwordHash);
    assert.notStrictEqual(storedUser.passwordHash, 'Password123');
    assert.ok(storedUser.passwordHash.startsWith('$2'));

    // 3. Duplicate email registration (case-insensitive)
    const dupRes = await requestJson(baseUrl, 'POST', '/api/auth/register', {
      name: 'Another Aarav',
      email: email.toUpperCase(),
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    assert.strictEqual(dupRes.status, 409);

    // 4. Logout invalidates token server-side
    const meBeforeLogout = await requestJson(baseUrl, 'GET', '/api/auth/me', undefined, {
      cookie: regRes.cookie,
    });
    assert.strictEqual(meBeforeLogout.status, 200);
    assert.strictEqual(meBeforeLogout.body.data.user.name, 'Aarav Auth');

    const logoutRes = await requestJson(baseUrl, 'POST', '/api/auth/logout', undefined, {
      cookie: regRes.cookie,
    });
    assert.strictEqual(logoutRes.status, 200);

    // Replay old cookie after logout -> must be rejected
    const replayRes = await requestJson(baseUrl, 'GET', '/api/auth/me', undefined, {
      cookie: regRes.cookie,
    });
    assert.strictEqual(replayRes.status, 401);

    // 5. Wrong password returns 401, triggers rate limiter after MAX_FAILED_ATTEMPTS_PER_PAIR
    for (let i = 0; i < MAX_FAILED_ATTEMPTS_PER_PAIR; i += 1) {
      const wrongRes = await requestJson(baseUrl, 'POST', '/api/auth/login', {
        email,
        password: 'WrongPassword1',
      });
      assert.strictEqual(wrongRes.status, 401);
    }

    const rateLimitedRes = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email,
      password: 'Password123',
    });
    assert.strictEqual(rateLimitedRes.status, 429);

    // Clear rate-limit window and confirm real login works
    resetRateLimitStore();
    const loginRes = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email,
      password: 'Password123',
    });
    assert.strictEqual(loginRes.status, 200);
    assert.strictEqual(loginRes.body.data.user.name, 'Aarav Auth');
    assert.strictEqual(loginRes.body.data.user.passwordHash, undefined);
  });

  it('blocks unauthenticated API access, isolates users from each other trips/expenses/repayments, and hides legacy trips', async () => {
    // 1. Unauthenticated access rejected with 401
    const unauthTrips = await requestJson(baseUrl, 'GET', '/api/trips');
    assert.strictEqual(unauthTrips.status, 401);

    const unauthCreate = await requestJson(baseUrl, 'POST', '/api/trips', {
      name: 'Unauth Trip',
      startDate: '2026-12-20',
      endDate: '2026-12-21',
    });
    assert.strictEqual(unauthCreate.status, 401);

    // 2. Register User A and User B
    const userA = await createAuthenticatedUser(baseUrl, { name: 'User Alpha' });
    const userB = await createAuthenticatedUser(baseUrl, { name: 'User Beta' });
    createdUserIds.push(userA.user._id, userB.user._id);

    // 3. Create legacy unowned trip in DB directly (userId: null)
    const legacyTrip = await Trip.create({
      userId: null,
      name: 'Legacy Unowned Trip',
      destination: 'Hampi',
      startDate: '2026-12-10',
      endDate: '2026-12-12',
      participants: [{ name: 'Legacy Friend' }],
    });
    createdTripIds.push(legacyTrip._id);

    // 4. User A creates a trip + expense + repayment (even passing forged userId in body!)
    const tripRes = await requestJson(baseUrl, 'POST', '/api/trips', {
      userId: userB.user._id, // forged ownership attempt must be ignored
      name: 'Alpha Private Trip',
      destination: 'Munnar',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      participants: [{ name: 'Aarav' }, { name: 'Bhavya' }],
    }, { cookie: userA.cookie });
    assert.strictEqual(tripRes.status, 201);
    assert.strictEqual(String(tripRes.body.data.userId), userA.user._id);
    const alphaTripId = tripRes.body.data._id;
    createdTripIds.push(alphaTripId);
    const [aaravId, bhavyaId] = tripRes.body.data.participants.map((p) => p._id);

    const expRes = await requestJson(baseUrl, 'POST', `/api/trips/${alphaTripId}/expenses`, {
      title: 'Tea Estate Stay',
      amountPaise: 20000,
      paidBy: aaravId,
      splitType: 'equal',
      splits: [
        { participantId: aaravId, amountPaise: 10000 },
        { participantId: bhavyaId, amountPaise: 10000 },
      ],
    }, { cookie: userA.cookie });
    assert.strictEqual(expRes.status, 201);
    const alphaExpenseId = expRes.body.data._id;

    const repRes = await requestJson(baseUrl, 'POST', '/api/repayments', {
      tripId: alphaTripId,
      fromParticipantId: bhavyaId,
      toParticipantId: aaravId,
      amountPaise: 5000,
      paymentMethod: 'UPI',
    }, { cookie: userA.cookie });
    assert.strictEqual(repRes.status, 201);

    // 5. Legacy trip & User A's trip must never leak to User B; Legacy trip also hidden from User A
    const alphaTripsList = await requestJson(baseUrl, 'GET', '/api/trips', undefined, {
      cookie: userA.cookie,
    });
    assert.strictEqual(alphaTripsList.status, 200);
    assert.strictEqual(alphaTripsList.body.count, 1);
    assert.strictEqual(alphaTripsList.body.data[0]._id, alphaTripId);

    const betaTripsList = await requestJson(baseUrl, 'GET', '/api/trips', undefined, {
      cookie: userB.cookie,
    });
    assert.strictEqual(betaTripsList.status, 200);
    assert.strictEqual(betaTripsList.body.count, 0);

    // Direct lookup of legacy trip returns 403 and preserves record in MongoDB
    const legacyGet = await requestJson(baseUrl, 'GET', `/api/trips/${legacyTrip._id}`, undefined, {
      cookie: userA.cookie,
    });
    assert.strictEqual(legacyGet.status, 403);
    const legacyStillExists = await Trip.findById(legacyTrip._id);
    assert.ok(legacyStillExists);

    // 6. User B cannot access, modify, or delete User A's trip, participants, expenses, or repayments
    const betaGetTrip = await requestJson(baseUrl, 'GET', `/api/trips/${alphaTripId}`, undefined, {
      cookie: userB.cookie,
    });
    assert.strictEqual(betaGetTrip.status, 403);

    const betaAddFriend = await requestJson(baseUrl, 'POST', `/api/trips/${alphaTripId}/participants`, {
      name: 'Intruder',
    }, { cookie: userB.cookie });
    assert.strictEqual(betaAddFriend.status, 403);

    const betaDelFriend = await requestJson(
      baseUrl,
      'DELETE',
      `/api/trips/${alphaTripId}/participants/${bhavyaId}`,
      undefined,
      { cookie: userB.cookie }
    );
    assert.strictEqual(betaDelFriend.status, 403);

    const betaListExpenses = await requestJson(
      baseUrl,
      'GET',
      `/api/trips/${alphaTripId}/expenses`,
      undefined,
      { cookie: userB.cookie }
    );
    assert.strictEqual(betaListExpenses.status, 403);

    const betaGetExpense = await requestJson(
      baseUrl,
      'GET',
      `/api/trips/${alphaTripId}/expenses/${alphaExpenseId}`,
      undefined,
      { cookie: userB.cookie }
    );
    assert.strictEqual(betaGetExpense.status, 403);

    const betaCreateExpense = await requestJson(
      baseUrl,
      'POST',
      `/api/trips/${alphaTripId}/expenses`,
      {
        title: 'Unauthorized Expense',
        amountPaise: 1000,
        paidBy: aaravId,
        splitType: 'equal',
        splits: [
          { participantId: aaravId, amountPaise: 500 },
          { participantId: bhavyaId, amountPaise: 500 },
        ],
      },
      { cookie: userB.cookie }
    );
    assert.strictEqual(betaCreateExpense.status, 403);

    const betaDeleteExpense = await requestJson(
      baseUrl,
      'DELETE',
      `/api/trips/${alphaTripId}/expenses/${alphaExpenseId}`,
      undefined,
      { cookie: userB.cookie }
    );
    assert.strictEqual(betaDeleteExpense.status, 403);

    const betaListRepayments = await requestJson(
      baseUrl,
      'GET',
      `/api/repayments/trip/${alphaTripId}`,
      undefined,
      { cookie: userB.cookie }
    );
    assert.strictEqual(betaListRepayments.status, 403);

    const betaPairRepayments = await requestJson(
      baseUrl,
      'GET',
      `/api/repayments/trip/${alphaTripId}/pair/${bhavyaId}/${aaravId}`,
      undefined,
      { cookie: userB.cookie }
    );
    assert.strictEqual(betaPairRepayments.status, 403);

    const betaCreateRepayment = await requestJson(
      baseUrl,
      'POST',
      '/api/repayments',
      {
        tripId: alphaTripId,
        fromParticipantId: bhavyaId,
        toParticipantId: aaravId,
        amountPaise: 2000,
        paymentMethod: 'Cash',
      },
      { cookie: userB.cookie }
    );
    assert.strictEqual(betaCreateRepayment.status, 403);
  });

  it('enforces CSRF Origin checks on state-changing requests, configures prod cookies securely, and prunes rate-limit buckets', async () => {
    // 1. Cookie config check: localhost HTTP vs Vercel+Render HTTPS production
    const prevNodeEnv = process.env.NODE_ENV;
    const prevClientUrl = process.env.CLIENT_URL;
    try {
      process.env.NODE_ENV = 'development';
      process.env.CLIENT_URL = 'http://localhost:5173';
      assert.deepStrictEqual(getAuthCookieOptions(), {
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });

      process.env.NODE_ENV = 'production';
      process.env.CLIENT_URL = 'https://transplit-expense-splitter.vercel.app';
      assert.deepStrictEqual(getAuthCookieOptions(), {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
    } finally {
      if (prevNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = prevNodeEnv;
      }
      if (prevClientUrl === undefined) {
        delete process.env.CLIENT_URL;
      } else {
        process.env.CLIENT_URL = prevClientUrl;
      }
    }

    // 2. CSRF Origin defense on cookie-authenticated POST/DELETE requests
    const csrfUser = await createAuthenticatedUser(baseUrl, { name: 'CSRF Checker' });
    createdUserIds.push(csrfUser.user._id);

    const blockedByOrigin = await requestJson(
      baseUrl,
      'POST',
      '/api/trips',
      { name: 'Evil Trip', startDate: '2026-12-20', endDate: '2026-12-21' },
      { cookie: csrfUser.cookie, headers: { Origin: 'https://evil.example' } }
    );
    assert.strictEqual(blockedByOrigin.status, 403);

    const blockedByReferer = await requestJson(
      baseUrl,
      'POST',
      '/api/auth/logout',
      undefined,
      { cookie: csrfUser.cookie, headers: { Referer: 'https://evil.example/form.html' } }
    );
    assert.strictEqual(blockedByReferer.status, 403);

    const blockedByNullOrigin = await requestJson(
      baseUrl,
      'POST',
      '/api/trips',
      { name: 'Null Origin Trip', startDate: '2026-12-20', endDate: '2026-12-21' },
      { cookie: csrfUser.cookie, headers: { Origin: 'null' } }
    );
    assert.strictEqual(blockedByNullOrigin.status, 403);

    const blockedMissingOriginBrowser = await requestJson(
      baseUrl,
      'POST',
      '/api/trips',
      { name: 'Missing Origin Browser Trip', startDate: '2026-12-20', endDate: '2026-12-21' },
      {
        cookie: csrfUser.cookie,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      }
    );
    assert.strictEqual(blockedMissingOriginBrowser.status, 403);

    const blockedMissingOriginSecFetch = await requestJson(
      baseUrl,
      'POST',
      '/api/trips',
      { name: 'SecFetch Trip', startDate: '2026-12-20', endDate: '2026-12-21' },
      {
        cookie: csrfUser.cookie,
        headers: { 'Sec-Fetch-Site': 'cross-site' },
      }
    );
    assert.strictEqual(blockedMissingOriginSecFetch.status, 403);

    const blockedMissingOriginFormType = await requestJson(
      baseUrl,
      'POST',
      '/api/trips',
      { name: 'Form Content Type Trip', startDate: '2026-12-20', endDate: '2026-12-21' },
      {
        cookie: csrfUser.cookie,
        headers: { 'Content-Type': 'text/plain' },
      }
    );
    assert.strictEqual(blockedMissingOriginFormType.status, 403);

    const allowedNonBrowserClient = await requestJson(
      baseUrl,
      'POST',
      '/api/trips',
      { name: 'Non Browser CLI Trip', startDate: '2026-12-20', endDate: '2026-12-21' },
      {
        cookie: csrfUser.cookie,
        headers: { 'User-Agent': 'curl/8.5.0' },
      }
    );
    assert.strictEqual(allowedNonBrowserClient.status, 201);
    createdTripIds.push(allowedNonBrowserClient.body.data._id);

    const allowedOriginRes = await requestJson(
      baseUrl,
      'POST',
      '/api/trips',
      { name: 'Trusted Origin Trip', startDate: '2026-12-20', endDate: '2026-12-21' },
      { cookie: csrfUser.cookie, headers: { Origin: 'http://localhost:5173' } }
    );
    assert.strictEqual(allowedOriginRes.status, 201);
    createdTripIds.push(allowedOriginRes.body.data._id);

    // 3. Expired rate-limit bucket pruning
    resetRateLimitStore();
    recordFailedLoginAttempt({ ip: '10.0.0.1', body: { email: 'prune@transplit.test' } });
    assert.ok(getRateLimitStoreSize() >= 2);
    const removed = pruneExpiredBuckets(Date.now() + WINDOW_MS + 1000);
    assert.ok(removed >= 2);
    assert.strictEqual(getRateLimitStoreSize(), 0);
  });
});
