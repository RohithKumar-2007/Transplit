const mongoose = require('mongoose');
const { isTripOwnedByUser } = require('../middleware/authMiddleware');
const Expense = require('../models/Expense');
const Repayment = require('../models/Repayment');
const Trip = require('../models/Trip');

const ALLOWED_CATEGORIES = ['Food', 'Travel', 'Stay', 'Shopping', 'Activities', 'Other'];
const ALLOWED_SPLIT_TYPES = ['equal', 'subset', 'custom', 'itemized'];
const ALLOWED_GST_RATES = [0, 5, 12, 18, 28];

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
 * Calculate GST in integer paise using deterministic half-up rounding to the nearest paisa.
 */
const calculateItemGstPaise = (baseAmountPaise, gstPercentage) =>
  Math.floor((baseAmountPaise * gstPercentage + 50) / 100);

/**
 * Independently validate itemized restaurant bill items, GST math, per-item shares,
 * and aggregated splits against the Trip document.
 */
const validateAndNormalizeItemizedBill = ({ amountPaise, items, splits, tripParticipants }) => {
  if (!Array.isArray(items) || items.length === 0) {
    return { error: 'Itemized bills must include at least one item' };
  }

  const tripParticipantIds = tripParticipants.map((p) => p._id.toString());
  const tripParticipantSet = new Set(tripParticipantIds);
  const aggregatedByParticipant = new Map();
  const normalizedItems = [];
  let expectedBillTotalPaise = 0;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { error: `Item ${i + 1} must be a valid object` };
    }

    const itemName = typeof item.itemName === 'string' ? item.itemName.trim() : '';
    if (!itemName || itemName.length > 100) {
      return { error: `Item ${i + 1} name must be between 1 and 100 characters` };
    }

    if (!Number.isSafeInteger(item.baseAmountPaise) || item.baseAmountPaise <= 0) {
      return { error: `Item "${itemName}" base amount must be a positive safe integer in paise` };
    }

    if (!ALLOWED_GST_RATES.includes(item.gstPercentage)) {
      return { error: `Item "${itemName}" GST percentage must be 0, 5, 12, 18, or 28` };
    }

    const expectedGstPaise = calculateItemGstPaise(item.baseAmountPaise, item.gstPercentage);
    const expectedTotalPaise = item.baseAmountPaise + expectedGstPaise;

    if (!Number.isSafeInteger(expectedGstPaise) || !Number.isSafeInteger(expectedTotalPaise)) {
      return { error: `Item "${itemName}" exceeds safe integer limits` };
    }

    if (item.gstAmountPaise !== expectedGstPaise) {
      return { error: `Item "${itemName}" GST amount does not match ${item.gstPercentage}% calculation` };
    }

    if (item.totalAmountPaise !== expectedTotalPaise) {
      return { error: `Item "${itemName}" total amount does not equal base price plus GST` };
    }

    if (!Array.isArray(item.participantIds) || item.participantIds.length === 0) {
      return { error: `Item "${itemName}" must have at least one selected participant` };
    }

    const seenItemParticipants = new Set();
    const normalizedParticipantIds = [];
    for (const rawId of item.participantIds) {
      const pid = rawId ? String(rawId) : '';
      if (!mongoose.Types.ObjectId.isValid(pid) || !tripParticipantSet.has(pid)) {
        return { error: `Item "${itemName}" includes an invalid or non-trip participant` };
      }
      if (seenItemParticipants.has(pid)) {
        return { error: `Item "${itemName}" cannot include duplicate participants` };
      }
      seenItemParticipants.add(pid);
      normalizedParticipantIds.push(pid);
    }

    const expectedShares = buildDeterministicEqualSplits(
      expectedTotalPaise,
      normalizedParticipantIds
    );

    if (
      !Array.isArray(item.individualShares) ||
      item.individualShares.length !== expectedShares.length
    ) {
      return { error: `Item "${itemName}" individual shares do not match selected participants` };
    }

    for (let j = 0; j < expectedShares.length; j += 1) {
      const submittedShare = item.individualShares[j];
      const expectedShare = expectedShares[j];
      if (
        !submittedShare ||
        String(submittedShare.participantId) !== expectedShare.participantId ||
        submittedShare.amountPaise !== expectedShare.amountPaise
      ) {
        return { error: `Item "${itemName}" shares do not match deterministic equal split` };
      }

      const prev = aggregatedByParticipant.get(expectedShare.participantId) || 0;
      const next = prev + expectedShare.amountPaise;
      if (!Number.isSafeInteger(next)) {
        return { error: 'Aggregated participant share exceeds safe integer limits' };
      }
      aggregatedByParticipant.set(expectedShare.participantId, next);
    }

    const nextBillTotal = expectedBillTotalPaise + expectedTotalPaise;
    if (!Number.isSafeInteger(nextBillTotal)) {
      return { error: 'Itemized bill total exceeds safe integer limits' };
    }
    expectedBillTotalPaise = nextBillTotal;

    normalizedItems.push({
      itemName,
      baseAmountPaise: item.baseAmountPaise,
      gstPercentage: item.gstPercentage,
      gstAmountPaise: expectedGstPaise,
      totalAmountPaise: expectedTotalPaise,
      participantIds: normalizedParticipantIds,
      individualShares: expectedShares,
    });
  }

  if (amountPaise !== expectedBillTotalPaise) {
    return { error: 'Bill total amount does not equal the sum of all item totals' };
  }

  const expectedSplits = tripParticipantIds
    .filter((id) => aggregatedByParticipant.has(id))
    .map((participantId) => ({
      participantId,
      amountPaise: aggregatedByParticipant.get(participantId),
    }));

  if (!Array.isArray(splits) || splits.length !== expectedSplits.length) {
    return { error: 'Submitted itemized splits do not match aggregated participant shares' };
  }

  const submittedMap = new Map();
  for (const s of splits) {
    if (!s || typeof s !== 'object') {
      return { error: 'Each split entry must be a valid object' };
    }
    const pid = s.participantId ? String(s.participantId) : '';
    if (submittedMap.has(pid) || !Number.isSafeInteger(s.amountPaise)) {
      return { error: 'Invalid or duplicate participant in submitted splits' };
    }
    submittedMap.set(pid, s.amountPaise);
  }

  const matchesAggregatedSplits = expectedSplits.every(
    (expected) => submittedMap.get(expected.participantId) === expected.amountPaise
  );
  if (!matchesAggregatedSplits) {
    return { error: 'Submitted splits do not match aggregated itemized bill shares' };
  }

  return { error: null, normalizedItems, expectedSplits };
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

    if (!Number.isSafeInteger(split.amountPaise) || split.amountPaise < 0) {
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

/**
 * Normalize an expense date input into a valid UTC Date instance.
 * Strict YYYY-MM-DD strings are anchored to UTC midnight without calendar rollover.
 */
const normalizeExpenseDate = (expenseDate) => {
  if (expenseDate === undefined) {
    return { error: null, date: undefined };
  }

  if (expenseDate === null || typeof expenseDate === 'boolean') {
    return { error: 'Invalid expense date' };
  }

  if (typeof expenseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate.trim())) {
    const [year, month, day] = expenseDate.trim().split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return { error: 'Invalid expense date' };
    }
    return { error: null, date: parsed };
  }

  const parsed = new Date(expenseDate);
  if (Number.isNaN(parsed.getTime())) {
    return { error: 'Invalid expense date' };
  }

  return { error: null, date: parsed };
};

/**
 * Validate and normalize expense fields for both create and update operations.
 */
const validateAndPrepareExpensePayload = ({ body, trip }) => {
  const {
    title,
    amountPaise,
    paidBy,
    splitType,
    category,
    expenseDate,
    splits,
    items,
    notes,
  } = body || {};

  if (typeof title !== 'string' || title.trim().length === 0) {
    return { error: 'Expense title is required' };
  }

  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return { error: 'Amount must be a positive integer in paise' };
  }

  if (!ALLOWED_SPLIT_TYPES.includes(splitType)) {
    return { error: 'Split type must be equal, subset, custom, or itemized' };
  }

  if (category !== undefined && !ALLOWED_CATEGORIES.includes(category)) {
    return { error: 'Category must be one of Food, Travel, Stay, Shopping, Activities, or Other' };
  }

  const dateValidation = normalizeExpenseDate(expenseDate);
  if (dateValidation.error) {
    return { error: dateValidation.error };
  }

  const paidById = paidBy ? String(paidBy) : '';
  if (!mongoose.Types.ObjectId.isValid(paidById)) {
    return { error: 'Invalid payer participant ID' };
  }

  const tripParticipantSet = new Set(trip.participants.map((p) => p._id.toString()));
  if (!tripParticipantSet.has(paidById)) {
    return { error: 'Payer must belong to the current trip' };
  }

  let normalizedSplits = [];
  let normalizedItems;

  if (splitType === 'itemized') {
    const itemizedValidation = validateAndNormalizeItemizedBill({
      amountPaise,
      items,
      splits,
      tripParticipants: trip.participants,
    });

    if (itemizedValidation.error) {
      return { error: itemizedValidation.error };
    }

    normalizedItems = itemizedValidation.normalizedItems;
    normalizedSplits = itemizedValidation.expectedSplits;
  } else {
    const splitValidationError = validateSubmittedSplits({
      amountPaise,
      splitType,
      splits,
      tripParticipants: trip.participants,
    });

    if (splitValidationError) {
      return { error: splitValidationError };
    }

    normalizedSplits = splits.map((split) => ({
      participantId: String(split.participantId),
      amountPaise: split.amountPaise,
    }));
  }

  return {
    error: null,
    data: {
      title: title.trim(),
      amountPaise,
      paidBy: paidById,
      splitType,
      expenseType: splitType === 'itemized' ? 'itemized' : 'standard',
      category: category ?? (splitType === 'itemized' ? 'Food' : 'Other'),
      expenseDate: dateValidation.date,
      splits: normalizedSplits,
      items: normalizedItems,
      notes,
    },
  };
};

const serializeSplitsForCompare = (splits = []) =>
  [...splits]
    .map((split) => `${String(split.participantId)}:${split.amountPaise}`)
    .sort()
    .join('|');

const serializeItemsForCompare = (items = []) =>
  JSON.stringify(
    (items || []).map((item) => ({
      name: item.name,
      quantity: item.quantity,
      basePricePaise: item.basePricePaise,
      gstPercentage: item.gstPercentage,
      gstPaise: item.gstPaise,
      totalPaise: item.totalPaise,
      participantIds: [...(item.participantIds || [])].map(String).sort(),
    }))
  );

const haveFinancialFieldsChanged = (existingExpense, prepared) => {
  if (existingExpense.amountPaise !== prepared.amountPaise) {
    return true;
  }
  if (String(existingExpense.paidBy) !== String(prepared.paidBy)) {
    return true;
  }
  if (existingExpense.splitType !== prepared.splitType) {
    return true;
  }
  if (
    serializeSplitsForCompare(existingExpense.splits) !== serializeSplitsForCompare(prepared.splits)
  ) {
    return true;
  }
  if (
    serializeItemsForCompare(existingExpense.items) !== serializeItemsForCompare(prepared.items)
  ) {
    return true;
  }
  return false;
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

    if (!isTripOwnedByUser(trip, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you do not own this trip',
      });
    }

    const validation = validateAndPrepareExpensePayload({ body: req.body, trip });
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const expense = new Expense({
      userId: req.user._id,
      tripId,
      ...validation.data,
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

// PUT /api/trips/:tripId/expenses/:expenseId
const updateExpense = async (req, res) => {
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

    if (!isTripOwnedByUser(trip, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you do not own this trip',
      });
    }

    const existingExpense = await Expense.findOne({ _id: expenseId, tripId });
    if (!existingExpense) {
      return res.status(404).json({
        success: false,
        message: 'Expense not found',
      });
    }

    const validation = validateAndPrepareExpensePayload({ body: req.body, trip });
    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const prepared = validation.data;
    const financialChanged = haveFinancialFieldsChanged(existingExpense, prepared);
    const resetRepayments =
      req.body?.resetRepayments === true || req.query?.resetRepayments === 'true';

    let clearedRepaymentsCount = 0;
    if (financialChanged) {
      const existingRepaymentCount = await Repayment.countDocuments({ tripId });
      if (existingRepaymentCount > 0) {
        if (!resetRepayments) {
          return res.status(409).json({
            success: false,
            code: 'REPAYMENTS_EXIST',
            requiresRepaymentReset: true,
            repaymentCount: existingRepaymentCount,
            message:
              'Modifying this expense amount, payer, or splits changes balances after repayments were recorded. Confirm clearing existing repayments to update it.',
          });
        }
        const deleteResult = await Repayment.deleteMany({ tripId });
        clearedRepaymentsCount = deleteResult.deletedCount || 0;
      }
    }

    existingExpense.title = prepared.title;
    existingExpense.amountPaise = prepared.amountPaise;
    existingExpense.paidBy = prepared.paidBy;
    existingExpense.splitType = prepared.splitType;
    existingExpense.expenseType = prepared.expenseType;
    existingExpense.category = prepared.category;
    if (prepared.expenseDate !== undefined) {
      existingExpense.expenseDate = prepared.expenseDate;
    }
    existingExpense.splits = prepared.splits;
    existingExpense.items = prepared.items;
    existingExpense.notes = prepared.notes;

    const updatedExpense = await existingExpense.save();

    return res.status(200).json({
      success: true,
      message: 'Expense updated successfully',
      data: updatedExpense,
      clearedRepaymentsCount,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to update expense');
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

    if (!isTripOwnedByUser(trip, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you do not own this trip',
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

    if (!isTripOwnedByUser(trip, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you do not own this trip',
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

    if (!isTripOwnedByUser(trip, req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: you do not own this trip',
      });
    }

    const existingExpense = await Expense.findOne({ _id: expenseId, tripId });
    if (!existingExpense) {
      return res.status(404).json({
        success: false,
        message: 'Expense not found',
      });
    }

    const resetRepayments =
      req.query?.resetRepayments === 'true' || req.body?.resetRepayments === true;
    const existingRepaymentCount = await Repayment.countDocuments({ tripId });
    if (existingRepaymentCount > 0 && !resetRepayments) {
      return res.status(409).json({
        success: false,
        code: 'REPAYMENTS_EXIST',
        requiresRepaymentReset: true,
        repaymentCount: existingRepaymentCount,
        message: 'Cannot delete an expense after repayments have been recorded for this trip',
      });
    }

    let clearedRepaymentsCount = 0;
    if (existingRepaymentCount > 0 && resetRepayments) {
      const deleteResult = await Repayment.deleteMany({ tripId });
      clearedRepaymentsCount = deleteResult.deletedCount || 0;
    }

    await Expense.deleteOne({ _id: expenseId, tripId });

    return res.status(200).json({
      success: true,
      message: 'Expense deleted successfully',
      data: { _id: expenseId, clearedRepaymentsCount },
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to delete expense');
  }
};

module.exports = {
  createExpense,
  getTripExpenses,
  getExpenseById,
  updateExpense,
  deleteExpense,
};
