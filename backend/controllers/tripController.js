const mongoose = require('mongoose');
const { isTripOwnedByUser } = require('../middleware/authMiddleware');
const Expense = require('../models/Expense');
const Repayment = require('../models/Repayment');
const Trip = require('../models/Trip');

/**
 * Send a clean error response for validation, cast, or unexpected server errors.
 */
const handleControllerError = (res, error, fallbackMessage) => {
  if (error.name === 'ValidationError') {
    const messages = Object.values(error.errors).map((err) => err.message);
    return res.status(400).json({
      success: false,
      message: messages.join('. '),
    });
  }

  if (error.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: `Invalid value provided for ${error.path}`,
    });
  }

  console.error(fallbackMessage, error.message);
  return res.status(500).json({
    success: false,
    message: fallbackMessage,
  });
};

/**
 * Validate strict YYYY-MM-DD calendar strings when provided without rolling invalid dates forward.
 */
const isValidDateInput = (value) => {
  if (value === null || typeof value === 'boolean') {
    return false;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    const [year, month, day] = value.trim().split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    );
  }
  return !Number.isNaN(new Date(value).getTime());
};

// POST /api/trips
const createTrip = async (req, res) => {
  try {
    const {
      name,
      destination,
      startDate,
      endDate,
      description,
      participants,
      includeCreator,
    } = req.body || {};

    if (
      typeof name !== 'string' ||
      name.trim().length === 0 ||
      !startDate ||
      !endDate
    ) {
      return res.status(400).json({
        success: false,
        message: 'Name, startDate, and endDate are required',
      });
    }

    if (destination !== undefined && destination !== null && typeof destination !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Destination must be a valid text value',
      });
    }

    const sanitizedDestination = typeof destination === 'string' ? destination.trim() : '';

    if (!isValidDateInput(startDate) || !isValidDateInput(endDate)) {
      return res.status(400).json({
        success: false,
        message: 'Start date and end date must be valid calendar dates',
      });
    }

    const normalizedParticipants = [];
    const seenNames = new Set();

    if (participants !== undefined) {
      if (!Array.isArray(participants)) {
        return res.status(400).json({
          success: false,
          message: 'Participants must be an array of participant objects',
        });
      }

      for (const participant of participants) {
        if (
          !participant ||
          typeof participant !== 'object' ||
          Array.isArray(participant) ||
          typeof participant.name !== 'string' ||
          participant.name.trim().length === 0
        ) {
          return res.status(400).json({
            success: false,
            message: 'Each participant must be an object with a non-empty name',
          });
        }

        const trimmedName = participant.name.trim();
        const normalizedName = trimmedName.toLowerCase();
        if (seenNames.has(normalizedName)) {
          return res.status(409).json({
            success: false,
            message: 'Duplicate participant names are not allowed in a trip',
          });
        }
        seenNames.add(normalizedName);
        normalizedParticipants.push({
          name: trimmedName,
          isCreator: Boolean(participant.isCreator),
          userId: participant.isCreator ? req.user._id : null,
        });
      }
    }

    if (includeCreator === true && typeof req.user?.name === 'string' && req.user.name.trim()) {
      const creatorName = req.user.name.trim();
      const creatorKey = creatorName.toLowerCase();
      const existingCreatorIndex = normalizedParticipants.findIndex(
        (participant) =>
          participant.isCreator || participant.name.trim().toLowerCase() === creatorKey
      );

      if (existingCreatorIndex >= 0) {
        normalizedParticipants[existingCreatorIndex] = {
          ...normalizedParticipants[existingCreatorIndex],
          isCreator: true,
          userId: req.user._id,
        };
      } else {
        normalizedParticipants.unshift({
          name: creatorName,
          isCreator: true,
          userId: req.user._id,
        });
      }
    }

    const trip = new Trip({
      userId: req.user._id,
      name,
      destination: sanitizedDestination,
      startDate,
      endDate,
      description,
      participants: participants === undefined && includeCreator !== true ? undefined : normalizedParticipants,
    });

    const savedTrip = await trip.save();

    return res.status(201).json({
      success: true,
      message: 'Trip created successfully',
      data: savedTrip,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to create trip');
  }
};

// GET /api/trips
const getAllTrips = async (req, res) => {
  try {
    const trips = await Trip.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
    const tripIds = trips.map((trip) => trip._id);

    const expenseSummaries = tripIds.length > 0
      ? await Expense.aggregate([
          {
            $match: { tripId: { $in: tripIds } },
          },
          {
            $group: {
              _id: '$tripId',
              totalExpensesPaise: { $sum: '$amountPaise' },
              expenseCount: { $sum: 1 },
            },
          },
        ])
      : [];

    const summaryByTripId = new Map(
      expenseSummaries.map((entry) => [
        String(entry._id),
        {
          totalExpensesPaise: Number.isSafeInteger(entry.totalExpensesPaise)
            ? entry.totalExpensesPaise
            : 0,
          expenseCount: Number.isSafeInteger(entry.expenseCount) ? entry.expenseCount : 0,
        },
      ])
    );

    const enrichedTrips = trips.map((trip) => {
      const summary = summaryByTripId.get(String(trip._id));
      return {
        ...trip,
        totalExpensesPaise: summary ? summary.totalExpensesPaise : 0,
        expenseCount: summary ? summary.expenseCount : 0,
      };
    });

    return res.status(200).json({
      success: true,
      count: enrichedTrips.length,
      data: enrichedTrips,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to retrieve trips');
  }
};

// GET /api/trips/:id
const getTripById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid trip ID',
      });
    }

    const trip = await Trip.findById(id);

    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'Trip not found',
      });
    }

    if (!isTripOwnedByUser(trip, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you do not own this trip',
      });
    }

    return res.status(200).json({
      success: true,
      data: trip,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to retrieve trip');
  }
};

// POST /api/trips/:id/participants
const addParticipant = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, isCreator } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid trip ID',
      });
    }

    if (typeof name !== 'string' || name.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Participant name is required',
      });
    }

    const trimmedName = name.trim();
    const trip = await Trip.findById(id);

    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'Trip not found',
      });
    }

    if (!isTripOwnedByUser(trip, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you do not own this trip',
      });
    }

    const normalizedName = trimmedName.toLowerCase();
    const isDuplicate = trip.participants.some(
      (participant) => participant.name.trim().toLowerCase() === normalizedName
    );

    if (isDuplicate) {
      return res.status(409).json({
        success: false,
        message: 'A participant with this name already exists in this trip',
      });
    }

    if (isCreator === true && trip.participants.some((participant) => participant.isCreator)) {
      return res.status(409).json({
        success: false,
        message: 'You are already included as a participant in this trip',
      });
    }

    trip.participants.push({
      name: trimmedName,
      isCreator: Boolean(isCreator),
      userId: isCreator === true ? req.user._id : null,
    });
    const updatedTrip = await trip.save();
    const newParticipant = updatedTrip.participants[updatedTrip.participants.length - 1];

    return res.status(201).json({
      success: true,
      message: 'Participant added successfully',
      data: newParticipant,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to add participant');
  }
};

// DELETE /api/trips/:id/participants/:participantId
const removeParticipant = async (req, res) => {
  try {
    const { id, participantId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid trip ID',
      });
    }

    if (!mongoose.Types.ObjectId.isValid(participantId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid participant ID',
      });
    }

    const trip = await Trip.findById(id);

    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'Trip not found',
      });
    }

    if (!isTripOwnedByUser(trip, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you do not own this trip',
      });
    }

    const participant = trip.participants.id(participantId);

    if (!participant) {
      return res.status(404).json({
        success: false,
        message: 'Participant not found in this trip',
      });
    }

    const [referencedInExpense, referencedInRepayment] = await Promise.all([
      Expense.exists({
        tripId: id,
        $or: [
          { paidBy: participantId },
          { 'splits.participantId': participantId },
          { 'items.participantIds': participantId },
        ],
      }),
      Repayment.exists({
        tripId: id,
        $or: [{ fromParticipantId: participantId }, { toParticipantId: participantId }],
      }),
    ]);

    if (referencedInExpense || referencedInRepayment) {
      return res.status(409).json({
        success: false,
        message: 'Cannot remove a participant who is already part of saved expenses or repayments',
      });
    }

    trip.participants.pull({ _id: participantId });
    await trip.save();

    return res.status(200).json({
      success: true,
      message: 'Participant removed successfully',
      data: { _id: participantId },
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to remove participant');
  }
};

module.exports = {
  createTrip,
  getAllTrips,
  getTripById,
  addParticipant,
  removeParticipant,
};
