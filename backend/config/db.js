const dns = require('dns');
const mongoose = require('mongoose');

/**
 * Establish a connection to MongoDB using the MONGO_URI environment variable.
 */
const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    console.error('MongoDB connection error: MONGO_URI is not defined in backend/.env');
    process.exit(1);
  }

  // On Windows setups where Node's DNS resolver defaults to loopback (127.0.0.1),
  // SRV lookups for mongodb+srv:// fail with ECONNREFUSED unless public DNS is set.
  if (
    mongoUri.startsWith('mongodb+srv://') &&
    dns.getServers().every((server) => server === '127.0.0.1' || server === '::1')
  ) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }

  try {
    await mongoose.connect(mongoUri);
    console.log('MongoDB connected successfully');
  } catch (error) {
    // Strip any URI/credentials if a driver error message includes them
    const safeMessage = (error && error.message ? error.message : 'Unknown connection error')
      .replace(/mongodb(\+srv)?:\/\/\S+/gi, '[REDACTED_URI]');
    console.error('MongoDB connection error:', safeMessage);
    process.exit(1);
  }
};

module.exports = connectDB;
