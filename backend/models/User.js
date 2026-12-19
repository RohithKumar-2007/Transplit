const mongoose = require('mongoose');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters long'],
      maxlength: [80, 'Full name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email address is required'],
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: [160, 'Email address cannot exceed 160 characters'],
      validate: {
        validator: function (value) {
          return EMAIL_REGEX.test(String(value || ''));
        },
        message: 'Please provide a valid email address',
      },
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

const stripSensitiveFields = (_doc, ret) => {
  delete ret.passwordHash;
  delete ret.tokenVersion;
  delete ret.__v;
  return ret;
};

userSchema.set('toJSON', { transform: stripSensitiveFields });
userSchema.set('toObject', { transform: stripSensitiveFields });

module.exports = mongoose.models.User || mongoose.model('User', userSchema);
module.exports.EMAIL_REGEX = EMAIL_REGEX;
