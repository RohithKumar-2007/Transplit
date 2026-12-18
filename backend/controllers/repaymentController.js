const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const Repayment = require('../models/Repayment');
const Trip = require('../models/Trip');

const { ALLOWED_PAYMENT_METHODS } = Repayment;

// In-process per-(trip, payer, receiver) mutex queue to serialize concurrent repayment requests.
const pairLockQueues = new Map();

function withPairLock(lockKey, task) {
  const previous = pairLockQueues.get(lockKey) || Promise.resolve();
  const next = previous.then(task, task);
  // Swallow rejection on the queued tail sentinel so failed requests never trigger
  // an unhandledRejection crash while callers still receive the rejection from `next`.
  const cleanup = next.catch(() => {}).finally(() => {
    if (pairLockQueues.get(lockKey) === cleanup) {
      pairLockQueues.delete(lockKey);
    }
  });
  pairLockQueues.set(lockKey, cleanup);
  return next;
}

const handleControllerError = (res, error, fallbackMessage) => {
  if (error.statusCode && error.message) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
  }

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

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Deterministic comparator matching frontend calculateSettlements() ordering.
 */
function compareOutstandingDescending(a, b) {
  if (b.remainingPaise !== a.remainingPaise) {
    return b.remainingPaise > a.remainingPaise ? 1 : -1;
  }
  const nameCompare = a.name.localeCompare(b.name);
  if (nameCompare !== 0) {
    return nameCompare;
  }
  return a.participantId.localeCompare(b.participantId);
}

/**
 * Compute authoritative greedy two-pointer settlement instructions for a trip
 * directly from saved Trip participants and MongoDB Expense records.
 */
function computeAuthoritativeSettlements(participants, expenses) {
  const paidById = new Map();
  const shareById = new Map();
  const nameById = new Map();

  for (const participant of participants) {
    const id = participant._id.toString();
    paidById.set(id, 0);
    shareById.set(id, 0);
    nameById.set(id, participant.name);
  }

  for (const expense of expenses) {
    const payerId = expense.paidBy ? expense.paidBy.toString() : '';
    if (!paidById.has(payerId)) {
      throw createHttpError(400, 'Expense references a payer who does not belong to this trip');
    }
    paidById.set(payerId, paidById.get(payerId) + expense.amountPaise);

    for (const split of expense.splits || []) {
      const splitId = split.participantId ? split.participantId.toString() : '';
      if (!shareById.has(splitId)) {
        throw createHttpError(400, 'Expense references a split participant not in this trip');
      }
      shareById.set(splitId, shareById.get(splitId) + split.amountPaise);
    }
  }

  const creditors = [];
  const debtors = [];

  for (const participant of participants) {
    const id = participant._id.toString();
    const netBalance = paidById.get(id) - shareById.get(id);

    if (netBalance > 0) {
      creditors.push({ participantId: id, name: nameById.get(id), remainingPaise: netBalance });
    } else if (netBalance < 0) {
      debtors.push({ participantId: id, name: nameById.get(id), remainingPaise: -netBalance });
    }
  }

  creditors.sort(compareOutstandingDescending);
  debtors.sort(compareOutstandingDescending);

  const settlements = [];
  let debtorIdx = 0;
  let creditorIdx = 0;

  while (debtorIdx < debtors.length && creditorIdx < creditors.length) {
    const debtor = debtors[debtorIdx];
    const creditor = creditors[creditorIdx];
    const amountPaise = Math.min(debtor.remainingPaise, creditor.remainingPaise);

    settlements.push({
      fromParticipantId: debtor.participantId,
      toParticipantId: creditor.participantId,
      amountPaise,
    });

    debtor.remainingPaise -= amountPaise;
    creditor.remainingPaise -= amountPaise;

    if (debtor.remainingPaise === 0) debtorIdx += 1;
    if (creditor.remainingPaise === 0) creditorIdx += 1;
  }

  return settlements;
}

/**
 * Compute original settlement, total repaid, and remaining balance for one payer-receiver pair.
 */
async function getPairBalanceSnapshot(trip, fromId, toId, session = null) {
  const queryOpts = session ? { session } : {};
  const [expenses, pairRepayments] = await Promise.all([
    Expense.find({ tripId: trip._id }, null, queryOpts),
    Repayment.find(
      {
        tripId: trip._id,
        fromParticipantId: fromId,
        toParticipantId: toId,
      },
      null,
      queryOpts
    ).sort({ paidAt: -1, createdAt: -1 }),
  ]);

  const settlements = computeAuthoritativeSettlements(trip.participants, expenses);
  const matchingSettlement = settlements.find(
    (s) => s.fromParticipantId === fromId && s.toParticipantId === toId
  );

  const originalAmountPaise = matchingSettlement ? matchingSettlement.amountPaise : 0;
  let totalRepaidPaise = 0;

  for (const rep of pairRepayments) {
    totalRepaidPaise += rep.amountPaise;
  }

  const remainingAmountPaise = Math.max(0, originalAmountPaise - totalRepaidPaise);

  return {
    matchingSettlement,
    originalAmountPaise,
    totalRepaidPaise,
    remainingAmountPaise,
    pairRepayments,
  };
}

// POST /api/repayments
const createRepayment = async (req, res) => {
  try {
    const {
      tripId,
      fromParticipantId,
      toParticipantId,
      amountPaise,
      paymentMethod,
      note,
      paidAt,
    } = req.body || {};

    const cleanTripId = tripId ? String(tripId).trim() : '';
    const fromId = fromParticipantId ? String(fromParticipantId).trim() : '';
    const toId = toParticipantId ? String(toParticipantId).trim() : '';

    if (!mongoose.Types.ObjectId.isValid(cleanTripId)) {
      return res.status(400).json({ success: false, message: 'Invalid trip ID' });
    }

    if (!mongoose.Types.ObjectId.isValid(fromId) || !mongoose.Types.ObjectId.isValid(toId)) {
      return res.status(400).json({
        success: false,
        message: 'Valid payer and receiver participant IDs are required',
      });
    }

    if (fromId === toId) {
      return res.status(400).json({
        success: false,
        message: 'Payer and receiver must be different participants',
      });
    }

    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Repayment amount must be a positive safe integer in paise',
      });
    }

    if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: 'Payment method must be UPI, Cash, Bank Transfer, or Other',
      });
    }

    if (note !== undefined && typeof note !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Note must be text',
      });
    }

    const trimmedNote = typeof note === 'string' ? note.trim() : '';
    if (trimmedNote.length > 200) {
      return res.status(400).json({
        success: false,
        message: 'Note cannot exceed 200 characters',
      });
    }

    let parsedPaidAt;
    if (paidAt !== undefined) {
      if (paidAt === null || typeof paidAt === 'boolean') {
        return res.status(400).json({ success: false, message: 'Invalid payment date' });
      }
      parsedPaidAt = new Date(paidAt);
      if (Number.isNaN(parsedPaidAt.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid payment date' });
      }
    }

    const lockKey = `${cleanTripId}:${fromId}:${toId}`;

    const savedRepayment = await withPairLock(lockKey, async () => {
      const executeWrite = async (session = null) => {
        const queryOpts = session ? { session } : {};
        const trip = await Trip.findById(cleanTripId, null, queryOpts);
        if (!trip) {
          throw createHttpError(404, 'Trip not found');
        }

        const participantIds = new Set(trip.participants.map((p) => p._id.toString()));
        if (!participantIds.has(fromId) || !participantIds.has(toId)) {
          throw createHttpError(400, 'Both participants must belong to the selected trip');
        }

        const {
          matchingSettlement,
          originalAmountPaise,
          totalRepaidPaise,
          remainingAmountPaise,
        } = await getPairBalanceSnapshot(trip, fromId, toId, session);

        if (!matchingSettlement || originalAmountPaise <= 0) {
          throw createHttpError(
            400,
            'No suggested settlement exists between the selected payer and receiver'
          );
        }

        if (remainingAmountPaise <= 0 || totalRepaidPaise >= originalAmountPaise) {
          throw createHttpError(400, 'This settlement has already been fully paid');
        }

        if (amountPaise > remainingAmountPaise) {
          throw createHttpError(
            400,
            `Repayment exceeds the remaining outstanding balance of ₹${(remainingAmountPaise / 100).toFixed(2)}`
          );
        }

        const repayment = new Repayment({
          tripId: cleanTripId,
          fromParticipantId: fromId,
          toParticipantId: toId,
          amountPaise,
          paymentMethod,
          note: trimmedNote || undefined,
          paidAt: parsedPaidAt,
        });

        return session ? repayment.save({ session }) : repayment.save();
      };

      // Use a MongoDB transaction when supported by the cluster (e.g., Atlas replica set),
      // falling back cleanly to the serialized pair lock if transactions are unavailable.
      const session = await mongoose.startSession();
      try {
        let createdDoc;
        await session.withTransaction(async () => {
          createdDoc = await executeWrite(session);
        });
        return createdDoc;
      } catch (err) {
        const isStandaloneTxError =
          err.code === 20 ||
          (typeof err.message === 'string' &&
            err.message.includes('Transaction numbers are only allowed on a replica set member'));
        if (isStandaloneTxError) {
          return executeWrite(null);
        }
        throw err;
      } finally {
        await session.endSession();
      }
    });

    return res.status(201).json({
      success: true,
      message: 'Repayment recorded successfully',
      data: savedRepayment,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to record repayment');
  }
};

// GET /api/repayments/trip/:tripId
const getTripRepayments = async (req, res) => {
  try {
    const { tripId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(tripId)) {
      return res.status(400).json({ success: false, message: 'Invalid trip ID' });
    }

    const trip = await Trip.findById(tripId);
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found' });
    }

    const repayments = await Repayment.find({ tripId }).sort({ paidAt: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: repayments.length,
      data: repayments,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to retrieve trip repayments');
  }
};

// GET /api/repayments/trip/:tripId/pair/:fromParticipantId/:toParticipantId
const getPairRepayments = async (req, res) => {
  try {
    const { tripId, fromParticipantId, toParticipantId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(tripId)) {
      return res.status(400).json({ success: false, message: 'Invalid trip ID' });
    }

    if (
      !mongoose.Types.ObjectId.isValid(fromParticipantId) ||
      !mongoose.Types.ObjectId.isValid(toParticipantId)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payer or receiver participant ID',
      });
    }

    if (fromParticipantId === toParticipantId) {
      return res.status(400).json({
        success: false,
        message: 'Payer and receiver must be different participants',
      });
    }

    const trip = await Trip.findById(tripId);
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found' });
    }

    const participantIds = new Set(trip.participants.map((p) => p._id.toString()));
    if (!participantIds.has(fromParticipantId) || !participantIds.has(toParticipantId)) {
      return res.status(400).json({
        success: false,
        message: 'Both participants must belong to the selected trip',
      });
    }

    const {
      originalAmountPaise,
      totalRepaidPaise,
      remainingAmountPaise,
      pairRepayments,
    } = await getPairBalanceSnapshot(trip, fromParticipantId, toParticipantId);

    return res.status(200).json({
      success: true,
      count: pairRepayments.length,
      summary: {
        originalAmountPaise,
        totalRepaidPaise,
        remainingAmountPaise,
      },
      data: pairRepayments,
    });
  } catch (error) {
    return handleControllerError(res, error, 'Failed to retrieve settlement repayment details');
  }
};

module.exports = {
  createRepayment,
  getTripRepayments,
  getPairRepayments,
};
