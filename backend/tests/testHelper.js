const dns = require('dns');
const path = require('path');
const express = require('express');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

const Trip = require('../models/Trip');
const Expense = require('../models/Expense');
const Repayment = require('../models/Repayment');
const tripRoutes = require('../routes/tripRoutes');
const expenseRoutes = require('../routes/expenseRoutes');
const repaymentRoutes = require('../routes/repaymentRoutes');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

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

  const app = express();
  app.use(express.json());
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

async function requestJson(baseUrl, method, urlPath, body) {
  const options = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}${urlPath}`, options);
  const data = await response.json();
  return { status: response.status, body: data };
}

async function cleanupTestTrips(tripIds) {
  if (!Array.isArray(tripIds) || tripIds.length === 0) {
    return;
  }
  await Promise.all([
    Repayment.deleteMany({ tripId: { $in: tripIds } }),
    Expense.deleteMany({ tripId: { $in: tripIds } }),
    Trip.deleteMany({ _id: { $in: tripIds } }),
  ]);
}

async function closeTestServer(server, tripIds) {
  await cleanupTestTrips(tripIds);
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
}

module.exports = {
  startTestServer,
  requestJson,
  closeTestServer,
};
