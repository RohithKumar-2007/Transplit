const path = require('path');
const cookieParser = require('cookie-parser');
const express = require('express');
const dotenv = require('dotenv');
const connectDB = require('./config/db');
const {
  createOriginValidationMiddleware,
  parseAllowedOrigins,
} = require('./middleware/csrfMiddleware');
const authRoutes = require('./routes/authRoutes');
const expenseRoutes = require('./routes/expenseRoutes');
const repaymentRoutes = require('./routes/repaymentRoutes');
const tripRoutes = require('./routes/tripRoutes');

dotenv.config({ path: path.join(__dirname, '.env') });

const app = express();
app.set('trust proxy', 1);

const PORT = process.env.PORT || 5000;
const allowedOrigins = parseAllowedOrigins(process.env.CLIENT_URL);

app.use((req, res, next) => {
  const requestOrigin = typeof req.headers.origin === 'string'
    ? req.headers.origin.replace(/\/+$/, '')
    : '';

  if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
    res.header('Access-Control-Allow-Origin', requestOrigin);
    res.header('Vary', 'Origin');
  } else if (allowedOrigins.length === 1) {
    res.header('Access-Control-Allow-Origin', allowedOrigins[0]);
  }

  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json());
app.use(cookieParser());
app.use('/api', createOriginValidationMiddleware(() => allowedOrigins));

// Return clean JSON error if request body has invalid JSON syntax
app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON request body',
    });
  }
  return next(err);
});

app.get('/', (req, res) => {
  res.send('Transplit backend is running!');
});

app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    status: 'ok',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/trips', expenseRoutes);
app.use('/api/repayments', repaymentRoutes);

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
};

startServer();
