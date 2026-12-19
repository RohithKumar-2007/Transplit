const mongoose = require('mongoose');

const ALLOWED_SPLIT_TYPES = ['equal', 'subset', 'custom', 'itemized'];
const ALLOWED_EXPENSE_TYPES = ['standard', 'itemized'];
const ALLOWED_CATEGORIES = ['Food', 'Travel', 'Stay', 'Shopping', 'Activities', 'Other'];
const ALLOWED_GST_RATES = [0, 5, 12, 18, 28];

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

const itemSchema = new mongoose.Schema(
  {
    itemName: {
      type: String,
      required: [true, 'Item name is required'],
      trim: true,
      minlength: [1, 'Item name cannot be empty'],
      maxlength: [100, 'Item name cannot exceed 100 characters'],
    },
    baseAmountPaise: {
      type: Number,
      required: [true, 'Item base amount in paise is required'],
      validate: {
        validator: function (value) {
          return Number.isSafeInteger(value) && value > 0;
        },
        message: 'Item base amount must be a positive integer in paise',
      },
    },
    gstPercentage: {
      type: Number,
      required: [true, 'GST percentage is required'],
      enum: {
        values: ALLOWED_GST_RATES,
        message: 'GST percentage must be 0, 5, 12, 18, or 28',
      },
    },
    gstAmountPaise: {
      type: Number,
      required: [true, 'Item GST amount in paise is required'],
      validate: {
        validator: function (value) {
          return Number.isSafeInteger(value) && value >= 0;
        },
        message: 'Item GST amount must be a non-negative integer in paise',
      },
    },
    totalAmountPaise: {
      type: Number,
      required: [true, 'Item total amount in paise is required'],
      validate: {
        validator: function (value) {
          return Number.isSafeInteger(value) && value > 0;
        },
        message: 'Item total amount must be a positive integer in paise',
      },
    },
    participantIds: {
      type: [mongoose.Schema.Types.ObjectId],
      required: [true, 'Item participant IDs are required'],
      validate: {
        validator: function (value) {
          return Array.isArray(value) && value.length > 0;
        },
        message: 'Each item must include at least one participant',
      },
    },
    individualShares: {
      type: [splitSchema],
      required: [true, 'Item individual shares are required'],
      validate: {
        validator: function (value) {
          return Array.isArray(value) && value.length > 0;
        },
        message: 'Each item must include at least one individual share',
      },
    },
  },
  { _id: false }
);

const expenseSchema = new mongoose.Schema(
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
        message: 'Split type must be equal, subset, custom, or itemized',
      },
    },
    expenseType: {
      type: String,
      default: 'standard',
      enum: {
        values: ALLOWED_EXPENSE_TYPES,
        message: 'Expense type must be either standard or itemized',
      },
    },
    items: {
      type: [itemSchema],
      default: undefined,
      validate: {
        validator: function (value) {
          if (this.splitType !== 'itemized') {
            return true;
          }
          return Array.isArray(value) && value.length > 0;
        },
        message: 'Itemized expenses must contain at least one item',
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
