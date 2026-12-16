const mongoose = require('mongoose');

const ALLOWED_SPLIT_TYPES = ['equal', 'subset'];
const ALLOWED_CATEGORIES = ['Food', 'Travel', 'Stay', 'Shopping', 'Activities', 'Other'];

const splitSchema = new mongoose.Schema(
  {
    participantId: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'Participant ID is required in each split'],
    },
    amountPaise: {
      type: Number,
      required: [true, 'Split amount in paise is required'],
      validate: {
        validator: function (value) {
          return Number.isInteger(value) && value >= 0;
        },
        message: 'Split amount must be a non-negative integer in paise',
      },
    },
  },
  { _id: false }
);

const expenseSchema = new mongoose.Schema(
  {
    tripId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Trip',
      required: [true, 'Trip ID is required'],
    },
    title: {
      type: String,
      required: [true, 'Expense title is required'],
      trim: true,
      minlength: [2, 'Expense title must be at least 2 characters long'],
      maxlength: [100, 'Expense title cannot exceed 100 characters'],
    },
    amountPaise: {
      type: Number,
      required: [true, 'Expense amount in paise is required'],
      validate: {
        validator: function (value) {
          return Number.isInteger(value) && value > 0;
        },
        message: 'Amount must be a positive integer in paise',
      },
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, 'PaidBy participant ID is required'],
    },
    splitType: {
      type: String,
      required: [true, 'Split type is required'],
      enum: {
        values: ALLOWED_SPLIT_TYPES,
        message: 'Split type must be either equal or subset',
      },
    },
    splits: {
      type: [splitSchema],
      required: [true, 'Splits are required'],
      validate: [
        {
          validator: function (value) {
            return Array.isArray(value) && value.length > 0;
          },
          message: 'Splits must be a non-empty array',
        },
        {
          validator: function (value) {
            if (!Array.isArray(value)) {
              return true;
            }
            const seen = new Set();
            for (const split of value) {
              if (!split || !split.participantId) {
                continue;
              }
              const idStr = split.participantId.toString();
              if (seen.has(idStr)) {
                return false;
              }
              seen.add(idStr);
            }
            return true;
          },
          message: 'Duplicate participants are not allowed in splits',
        },
        {
          validator: function (value) {
            if (!Array.isArray(value) || value.length === 0) {
              return true;
            }
            if (!Number.isInteger(this.amountPaise) || this.amountPaise <= 0) {
              return true;
            }
            const allValidAmounts = value.every(
              (split) => split && Number.isInteger(split.amountPaise) && split.amountPaise >= 0
            );
            if (!allValidAmounts) {
              return true;
            }
            const totalSplitPaise = value.reduce((sum, split) => sum + split.amountPaise, 0);
            return totalSplitPaise === this.amountPaise;
          },
          message: 'Sum of split amounts must equal the total expense amount',
        },
      ],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      default: 'Other',
      enum: {
        values: ALLOWED_CATEGORIES,
        message: 'Category must be one of Food, Travel, Stay, Shopping, Activities, or Other',
      },
    },
    expenseDate: {
      type: Date,
      required: [true, 'Expense date is required'],
      default: Date.now,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [300, 'Notes cannot exceed 300 characters'],
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for fetching a trip's expenses ordered by date
expenseSchema.index({ tripId: 1, expenseDate: -1 });

module.exports = mongoose.models.Expense || mongoose.model('Expense', expenseSchema);
