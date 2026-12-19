const dns = require('dns');
const path = require('path');
const cookieParser = require('cookie-parser');
const express = require('express');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

const Trip = require('../models/Trip');
const Expense = require('../models/Expense');
const Repayment = require('../models/Repayment');
const User = require('../models/User');
const {
  createOriginValidationMiddleware,
  parseAllowedOrigins,
} = require('../middleware/csrfMiddleware');
const authRoutes = require('../routes/authRoutes');
const tripRoutes = require('../routes/tripRoutes');
const expenseRoutes = require('../routes/expenseRoutes');
const repaymentRoutes = require('../routes/repaymentRoutes');
const { resetRateLimitStore } = require('../middleware/rateLimitMiddleware');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'transplit-isolated-test-suite-secret-key';
}

async function connectTestDb() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    throw new Error('MONGO_URI is required in backend/.env to run integration tests.');
  }

  if (
    mongoUri.startsWith('mongodb+srv://') &&
    dns.getServers().every((server) => server === '127.0.0.1' || server === '::1')
  ) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(mongoUri, { dbName: 'transplit_test' });
  }
}

async function startTestServer() {
  await connectTestDb();
  resetRateLimitStore();

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    '/api',
    createOriginValidationMiddleware(() => parseAllowedOrigins(process.env.CLIENT_URL))
  );
  app.use('/api/auth', authRoutes);
  app.use('/api/trips', tripRoutes);
  app.use('/api/trips', expenseRoutes);
  app.use('/api/repayments', repaymentRoutes);

  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function extractCookieHeader(headers) {
  const rawList = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
  if (rawList.length === 0) {
    const single = headers.get('set-cookie');
    if (single) {
      rawList.push(single);
    }
  }
  return rawList
    .map((entry) => String(entry).split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

async function requestJson(baseUrl, method, urlPath, body, { cookie = '', headers: extraHeaders = {} } = {}) {
  const headers = { 'Content-Type': 'application/json', ...extraHeaders };
  if (cookie) {
    headers.Cookie = cookie;
  }

  const options = { method, headers };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`${baseUrl}${urlPath}`, options);
  const data = await response.json();
  const nextCookie = extractCookieHeader(response.headers);
  const setCookieHeaders =
    typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];

  return {
    status: response.status,
    body: data,
    cookie: nextCookie,
    setCookieHeaders,
  };
}

async function createAuthenticatedUser(baseUrl, {
  name = 'Test Traveler',
  email = `traveler-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@transplit.test`,
  password = 'Password123',
} = {}) {
  const res = await requestJson(baseUrl, 'POST', '/api/auth/register', {
    name,
    email,
    password,
    confirmPassword: password,
  });
  if (res.status !== 201 || !res.cookie) {
    throw new Error(`Failed to register test user: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return {
    user: res.body.data.user,
    cookie: res.cookie,
    email,
    password,
  };
}

async function cleanupTestTrips(tripIds, userIds = []) {
  const tasks = [];
  if (Array.isArray(tripIds) && tripIds.length > 0) {
    tasks.push(
      Repayment.deleteMany({ tripId: { $in: tripIds } }),
      Expense.deleteMany({ tripId: { $in: tripIds } }),
      Trip.deleteMany({ _id: { $in: tripIds } })
    );
  }
  if (Array.isArray(userIds) && userIds.length > 0) {
    tasks.push(
      Repayment.deleteMany({ userId: { $in: userIds } }),
      Expense.deleteMany({ userId: { $in: userIds } }),
      Trip.deleteMany({ userId: { $in: userIds } }),
      User.deleteMany({ _id: { $in: userIds } })
    );
  }
  await Promise.all(tasks);
}

async function closeTestServer(server, tripIds, userIds = []) {
  await cleanupTestTrips(tripIds, userIds);
  resetRateLimitStore();
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
}

module.exports = {
  startTestServer,
  requestJson,
  createAuthenticatedUser,
  closeTestServer,
};
