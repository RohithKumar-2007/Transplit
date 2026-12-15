const mongoose = require('mongoose');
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

// POST /api/trips
const createTrip = async (req, res) => {
  try {
    const { name, destination, startDate, endDate, description, participants } = req.body || {};

    if (!name || !destination || !startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: 'Name, destination, startDate, and endDate are required',
      });
    }

    if (participants !== undefined) {
      if (!Array.isArray(participants)) {
        return res.status(400).json({
          success: false,
          message: 'Participants must be an array of participant objects',
        });
      }

      const hasInvalidParticipant = participants.some(
        (participant) =>
          !participant ||
          typeof participant !== 'object' ||
          Array.isArray(participant) ||
          typeof participant.name !== 'string' ||
          participant.name.trim().length === 0
      );

      if (hasInvalidParticipant) {
        return res.status(400).json({
          success: false,
          message: 'Each participant must be an object with a non-empty name',
        });
      }
    }

    const trip = new Trip({
      name,
      destination,
      startDate,
      endDate,
      description,
      participants,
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
    const trips = await Trip.find().sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: trips.length,
      data: trips,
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

    return res.status(200).json({
      success: true,
      data: trip,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to retrieve trip');
  }
};

module.exports = {
  createTrip,
  getAllTrips,
  getTripById,
};
