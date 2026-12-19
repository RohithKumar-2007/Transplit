const mongoose = require('mongoose');

const ALLOWED_PAYMENT_METHODS = ['UPI', 'Cash', 'Bank Transfer', 'Other'];

const repaymentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: [true, 'Trip ID is required'],
      index: true,
    },
    fromParticipantId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Payer participant ID is required'],
    },
    toParticipantId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Receiver participant ID is required'],
      validate: {
        validator: function (value) {
          if (!this.fromParticipantId || !value) {
            return true;
          }
          return this.fromParticipantId.toString() !== value.toString();
        },
        message: 'Payer and receiver must be different participants',
      },
    },
    amountPaise: {
      type: Number,
      required: [true, 'Repayment amount in paise is required'],
      validate: {
        validator: function (value) {
          return Number.isSafeInteger(value) && value > 0;
        },
        message: 'Repayment amount must be a positive safe integer in paise',
      },
    },
    paymentMethod: {
      type: String,
      required: [true, 'Payment method is required'],
      enum: {
        values: ALLOWED_PAYMENT_METHODS,
        message: 'Payment method must be UPI, Cash, Bank Transfer, or Other',
      },
    },
    note: {
      type: String,
      trim: true,
      maxlength: [200, 'Note cannot exceed 200 characters'],
    },
    paidAt: {
      type: Date,
      required: [true, 'Payment date is required'],
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

repaymentSchema.index({ tripId: 1, paidAt: -1, createdAt: -1 });
repaymentSchema.index({ tripId: 1, fromParticipantId: 1, toParticipantId: 1 });

module.exports = mongoose.models.Repayment || mongoose.model('Repayment', repaymentSchema);
module.exports.ALLOWED_PAYMENT_METHODS = ALLOWED_PAYMENT_METHODS;
