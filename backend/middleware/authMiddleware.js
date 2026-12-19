const User = require('../models/User');
const { AUTH_COOKIE_NAME, verifyAuthToken } = require('../utils/authTokens');

/**
 * Verify the HTTP-only session cookie, load the user record, check tokenVersion,
 * and attach req.user for downstream route handlers.
 */
const requireAuth = async (req, res, next) => {
  try {
    const token = req.cookies?.[AUTH_COOKIE_NAME];
    if (!token || typeof token !== 'string') {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in.',
      });
    }

    let decoded;
    try {
      decoded = verifyAuthToken(token);
    } catch {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired session. Please log in again.',
      });
    }

    if (!decoded || typeof decoded.sub !== 'string') {
      return res.status(401).json({
        success: false,
        message: 'Invalid session. Please log in again.',
      });
    }

    const user = await User.findById(decoded.sub).select('+tokenVersion name email');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Account no longer exists. Please log in again.',
      });
    }

    const currentVersion = Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0;
    if (decoded.tokenVersion !== currentVersion) {
      return res.status(401).json({
        success: false,
        message: 'Session has been logged out. Please log in again.',
      });
    }

    req.user = {
      _id: user._id,
      id: user._id.toString(),
      name: user.name,
      email: user.email,
    };

    return next();
  } catch (error) {
    console.error('Authentication check failed:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to verify authentication session',
    });
  }
};

/**
 * Verify whether the authenticated user owns the target trip document.
 * Legacy unowned trips (userId: null/undefined) return false and stay inaccessible.
 */
const isTripOwnedByUser = (trip, userId) =>
  Boolean(trip && trip.userId && userId && trip.userId.toString() === userId.toString());

module.exports = {
  requireAuth,
  isTripOwnedByUser,
};
