const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const Trip = require('../models/Trip');

const ALLOWED_CATEGORIES = ['Food', 'Travel', 'Stay', 'Shopping', 'Activities', 'Other'];
const ALLOWED_SPLIT_TYPES = ['equal', 'subset'];

/**
 * Send a clean error response without exposing internal stack traces or secrets.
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
 * Deterministic integer-paise equal-split algorithm matching the frontend utility.
 */
const buildDeterministicEqualSplits = (amountPaise, participantIds) => {
  const count = participantIds.length;
  const baseShare = Math.floor(amountPaise / count);
  const remainder = amountPaise % count;

  return participantIds.map((participantId, index) => ({
    participantId,
    amountPaise: baseShare + (index < remainder ? 1 : 0),
  }));
};

/**
 * Independently validate split participants and amounts against the Trip document.
 * Returns an error message string if invalid, or null if valid.
 */
const validateSubmittedSplits = ({ amountPaise, splitType, splits, tripParticipants }) => {
  if (!Array.isArray(splits) || splits.length === 0) {
    return 'Splits must be a non-empty array';
  }

  const tripParticipantIds = tripParticipants.map((p) => p._id.toString());
  const tripParticipantSet = new Set(tripParticipantIds);
  const seenSplitParticipants = new Set();
  const submittedAmountByParticipant = new Map();
  let totalSplitPaise = 0;

  for (const split of splits) {
    if (!split || typeof split !== 'object' || Array.isArray(split)) {
      return 'Each split entry must be a valid object';
    }

    const participantId = split.participantId ? String(split.participantId) : '';
    if (!mongoose.Types.ObjectId.isValid(participantId)) {
      return 'Invalid participant ID in splits';
    }

    if (!tripParticipantSet.has(participantId)) {
      return 'Every split participant must belong to the current trip';
    }

    if (seenSplitParticipants.has(participantId)) {
      return 'Duplicate participants are not allowed in splits';
    }

    if (!Number.isInteger(split.amountPaise) || split.amountPaise < 0) {
      return 'Every split amount must be a non-negative integer in paise';
    }

    seenSplitParticipants.add(participantId);
    submittedAmountByParticipant.set(participantId, split.amountPaise);
    totalSplitPaise += split.amountPaise;
  }

  if (totalSplitPaise !== amountPaise) {
    return 'Sum of split amounts must equal the total expense amount';
  }

  if (splitType === 'equal') {
    if (splits.length !== tripParticipantIds.length) {
      return 'Equal split must include every participant in the trip exactly once';
    }

    const expectedEqualSplits = buildDeterministicEqualSplits(amountPaise, tripParticipantIds);
    const matchesEqualAllocation = expectedEqualSplits.every(
      (expected) => submittedAmountByParticipant.get(expected.participantId) === expected.amountPaise
    );

    if (!matchesEqualAllocation) {
      return 'Submitted equal split amounts do not match the deterministic equal-split allocation';
    }
  } else if (splitType === 'subset') {
    const selectedIds = splits.map((s) => String(s.participantId));
    const expectedSubsetSplits = buildDeterministicEqualSplits(amountPaise, selectedIds);
    const matchesSubsetAllocation = expectedSubsetSplits.every(
      (expected, index) => splits[index].amountPaise === expected.amountPaise
    );

    if (!matchesSubsetAllocation) {
      return 'Submitted subset split amounts do not match the equal-split allocation for selected participants';
    }
  }

  return null;
};

// POST /api/trips/:tripId/expenses
const createExpense = async (req, res) => {
  try {
    const { tripId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(tripId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid trip ID',
      });
    }

    const trip = await Trip.findById(tripId);
    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'Trip not found',
      });
    }

    const {
      title,
      amountPaise,
      paidBy,
      splitType,
      category,
      expenseDate,
      splits,
      notes,
    } = req.body || {};

    if (typeof title !== 'string' || title.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Expense title is required',
      });
    }

    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Amount must be a positive integer in paise',
      });
    }

    if (!ALLOWED_SPLIT_TYPES.includes(splitType)) {
      return res.status(400).json({
        success: false,
        message: 'Split type must be either equal or subset',
      });
    }

    if (category !== undefined && !ALLOWED_CATEGORIES.includes(category)) {
      return res.status(400).json({
        success: false,
        message: 'Category must be one of Food, Travel, Stay, Shopping, Activities, or Other',
      });
    }

    if (expenseDate !== undefined && Number.isNaN(new Date(expenseDate).getTime())) {
      return res.status(400).json({
        success: false,
        message: 'Invalid expense date',
      });
    }

    const paidById = paidBy ? String(paidBy) : '';
    if (!mongoose.Types.ObjectId.isValid(paidById)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payer participant ID',
      });
    }

    const tripParticipantSet = new Set(trip.participants.map((p) => p._id.toString()));
    if (!tripParticipantSet.has(paidById)) {
      return res.status(400).json({
        success: false,
        message: 'Payer must belong to the current trip',
      });
    }

    const splitValidationError = validateSubmittedSplits({
      amountPaise,
      splitType,
      splits,
      tripParticipants: trip.participants,
    });

    if (splitValidationError) {
      return res.status(400).json({
        success: false,
        message: splitValidationError,
      });
    }

    const normalizedSplits = splits.map((split) => ({
      participantId: String(split.participantId),
      amountPaise: split.amountPaise,
    }));

    const expense = new Expense({
      tripId,
      title: title.trim(),
      amountPaise,
      paidBy: paidById,
      splitType,
      category,
      expenseDate,
      splits: normalizedSplits,
      notes,
    });

    const savedExpense = await expense.save();

    return res.status(201).json({
      success: true,
      message: 'Expense created successfully',
      data: savedExpense,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to create expense');
  }
};

// GET /api/trips/:tripId/expenses
const getTripExpenses = async (req, res) => {
  try {
    const { tripId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(tripId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid trip ID',
      });
    }

    const trip = await Trip.findById(tripId);
    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'Trip not found',
      });
    }

    const expenses = await Expense.find({ tripId }).sort({ expenseDate: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: expenses.length,
      data: expenses,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to retrieve expenses');
  }
};

// GET /api/trips/:tripId/expenses/:expenseId
const getExpenseById = async (req, res) => {
  try {
    const { tripId, expenseId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(tripId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid trip ID',
      });
    }

    if (!mongoose.Types.ObjectId.isValid(expenseId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid expense ID',
      });
    }

    const trip = await Trip.findById(tripId);
    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'Trip not found',
      });
    }

    const expense = await Expense.findOne({ _id: expenseId, tripId });
    if (!expense) {
      return res.status(404).json({
        success: false,
        message: 'Expense not found',
      });
    }

    return res.status(200).json({
      success: true,
      data: expense,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to retrieve expense');
  }
};

// DELETE /api/trips/:tripId/expenses/:expenseId
const deleteExpense = async (req, res) => {
  try {
    const { tripId, expenseId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(tripId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid trip ID',
      });
    }

    if (!mongoose.Types.ObjectId.isValid(expenseId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid expense ID',
      });
    }

    const trip = await Trip.findById(tripId);
    if (!trip) {
      return res.status(404).json({
        success: false,
        message: 'Trip not found',
      });
    }

    const deletedExpense = await Expense.findOneAndDelete({ _id: expenseId, tripId });
    if (!deletedExpense) {
      return res.status(404).json({
        success: false,
        message: 'Expense not found',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Expense deleted successfully',
      data: { _id: expenseId },
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to delete expense');
  }
};

module.exports = {
  createExpense,
  getTripExpenses,
  getExpenseById,
  deleteExpense,
};
