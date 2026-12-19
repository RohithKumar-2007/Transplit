const bcrypt = require('bcryptjs');
const User = require('../models/User');
const {
  clearFailedLoginAttempts,
  recordFailedLoginAttempt,
} = require('../middleware/rateLimitMiddleware');
const {
  AUTH_COOKIE_NAME,
  clearAuthCookie,
  setAuthCookie,
  signAuthToken,
  verifyAuthToken,
} = require('../utils/authTokens');

const { EMAIL_REGEX } = User;
const BCRYPT_SALT_ROUNDS = 12;

function sanitizePublicUser(user) {
  return {
    _id: user._id.toString(),
    name: user.name,
    email: user.email,
  };
}

function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long';
  }
  if (password.length > 128) {
    return 'Password cannot exceed 128 characters';
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include at least one letter and one number';
  }
  return null;
}

// POST /api/auth/register
const register = async (req, res) => {
  try {
    const { name, email, password, confirmPassword } = req.body || {};

    if (typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Full name must be at least 2 characters long',
      });
    }

    if (name.trim().length > 80) {
      return res.status(400).json({
        success: false,
        message: 'Full name cannot exceed 80 characters',
      });
    }

    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
      });
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      return res.status(400).json({
        success: false,
        message: passwordError,
      });
    }

    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Passwords do not match',
      });
    }

    const existingUser = await User.exists({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
    const user = new User({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      tokenVersion: 0,
    });

    const savedUser = await user.save();
    const token = signAuthToken(savedUser);
    setAuthCookie(res, token);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: {
        user: sanitizePublicUser(savedUser),
      },
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists',
      });
    }
    if (error && error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((err) => err.message);
      return res.status(400).json({
        success: false,
        message: messages.join('. '),
      });
    }
    console.error('User registration error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to create account. Please try again.',
    });
  }
};

// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail) || typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address and password',
      });
    }

    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash +tokenVersion');
    if (!user) {
      recordFailedLoginAttempt(req);
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      recordFailedLoginAttempt(req);
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password',
      });
    }

    clearFailedLoginAttempts(req);
    const token = signAuthToken(user);
    setAuthCookie(res, token);

    return res.status(200).json({
      success: true,
      message: 'Logged in successfully',
      data: {
        user: sanitizePublicUser(user),
      },
    });
  } catch (error) {
    console.error('User login error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Unable to log in right now. Please try again.',
    });
  }
};

// POST /api/auth/logout
const logout = async (req, res) => {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME];
    if (token && typeof token === 'string') {
      try {
        const decoded = verifyAuthToken(token, { ignoreExpiration: true });
        if (decoded && typeof decoded.sub === 'string') {
          await User.updateOne(
            { _id: decoded.sub, tokenVersion: decoded.tokenVersion },
            { $inc: { tokenVersion: 1 } }
          );
        }
      } catch {
        // Invalid token still results in clearing client cookie cleanly
      }
    }

    clearAuthCookie(res);

    return res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    console.error('User logout error:', error.message);
    clearAuthCookie(res);
    return res.status(500).json({
      success: false,
      message: 'Unable to complete logout cleanly',
    });
  }
};

// GET /api/auth/me
const getCurrentUser = async (req, res) =>
  res.status(200).json({
    success: true,
    data: {
      user: {
        _id: req.user.id,
        name: req.user.name,
        email: req.user.email,
      },
    },
  });

module.exports = {
  register,
  login,
  logout,
  getCurrentUser,
};
