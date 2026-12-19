const mongoose = require('mongoose');

// Embedded schema for trip participants (each gets an automatic _id ObjectId)
const participantSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Participant name is required'],
    trim: true,
  },
  isCreator: {
    type: Boolean,
    default: false,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
});

const tripSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Trip name is required'],
      trim: true,
      minlength: [2, 'Trip name must be at least 2 characters long'],
      maxlength: [80, 'Trip name cannot exceed 80 characters'],
    },
    destination: {
      type: String,
      trim: true,
      default: '',
      maxlength: [120, 'Destination cannot exceed 120 characters'],
    },
    startDate: {
      type: Date,
      required: [true, 'Start date is required'],
    },
    endDate: {
      type: Date,
      required: [true, 'End date is required'],
      validate: {
        validator: function (value) {
          if (!this.startDate || !value) {
            return true;
          }
          return value >= this.startDate;
        },
        message: 'End date cannot be earlier than start date',
      },
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    participants: {
      type: [participantSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.models.Trip || mongoose.model('Trip', tripSchema);
