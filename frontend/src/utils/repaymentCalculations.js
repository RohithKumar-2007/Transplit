import { rupeesToPaise, validatePaise } from './currencyUtils.js';

export const PAYMENT_METHODS = ['UPI', 'Cash', 'Bank Transfer', 'Other'];

function buildPairKey(fromId, toId) {
  return `${String(fromId).trim()}->${String(toId).trim()}`;
}

function getRepaymentSortTimestamp(repayment) {
  const paidTime = repayment?.paidAt ? new Date(repayment.paidAt).getTime() : 0;
  if (!Number.isNaN(paidTime) && paidTime > 0) {
    return paidTime;
  }
  const createdTime = repayment?.createdAt ? new Date(repayment.createdAt).getTime() : 0;
  return Number.isNaN(createdTime) ? 0 : createdTime;
}

/**
 * Determine repayment status strictly from integer paise totals.
 */
export function getRepaymentStatus(originalAmountPaise, totalRepaidPaise) {
  validatePaise(originalAmountPaise, { allowZero: false, label: 'Original settlement amount' });
  validatePaise(totalRepaidPaise, { allowZero: true, label: 'Total repaid amount' });

  if (totalRepaidPaise > originalAmountPaise) {
    throw new Error('Total repaid amount cannot exceed the original settlement amount.');
  }

  const remainingAmountPaise = originalAmountPaise - totalRepaidPaise;

  if (totalRepaidPaise === 0) {
    return 'pending';
  }
  if (remainingAmountPaise > 0) {
    return 'partially_paid';
  }
  return 'paid';
}

/**
 * Derive outstanding balances, completion progress, and status for each suggested settlement
 * using saved repayment records without altering original expense or net balance calculations.
 * Ignores unrelated repayments or records belonging to a different trip.
 */
export function buildSettlementTrackers(settlements, repayments = [], tripId = null) {
  if (!Array.isArray(settlements)) {
    throw new Error('Settlements must be an array.');
  }

  if (!Array.isArray(repayments)) {
    throw new Error('Repayments must be an array.');
  }

  const normalizedTripId = tripId !== null && tripId !== undefined ? String(tripId).trim() : null;
  const validSettlementKeys = new Set();

  for (const settlement of settlements) {
    if (!settlement || typeof settlement !== 'object') {
      throw new Error('Every settlement entry must be a valid object.');
    }
    validatePaise(settlement.amountPaise, {
      allowZero: false,
      label: 'Settlement amount',
    });
    const key = buildPairKey(settlement.fromParticipantId, settlement.toParticipantId);
    if (validSettlementKeys.has(key)) {
      throw new Error('Duplicate settlement pair encountered.');
    }
    validSettlementKeys.add(key);
  }

  const repaidSumByKey = new Map();
  const repaymentsByKey = new Map();

  for (const repayment of repayments) {
    if (!repayment || typeof repayment !== 'object') {
      continue;
    }

    if (
      normalizedTripId &&
      repayment.tripId !== undefined &&
      repayment.tripId !== null &&
      String(repayment.tripId).trim() !== normalizedTripId
    ) {
      continue;
    }

    const fromId = repayment.fromParticipantId ? String(repayment.fromParticipantId).trim() : '';
    const toId = repayment.toParticipantId ? String(repayment.toParticipantId).trim() : '';
    if (!fromId || !toId || fromId === toId) {
      continue;
    }

    const key = buildPairKey(fromId, toId);
    if (!validSettlementKeys.has(key)) {
      continue;
    }

    validatePaise(repayment.amountPaise, {
      allowZero: false,
      label: 'Recorded repayment amount',
    });

    const nextSum = (repaidSumByKey.get(key) || 0) + repayment.amountPaise;
    if (!Number.isSafeInteger(nextSum)) {
      throw new Error('Total repaid amount exceeds safe integer limits.');
    }

    repaidSumByKey.set(key, nextSum);
    const list = repaymentsByKey.get(key) || [];
    list.push(repayment);
    repaymentsByKey.set(key, list);
  }

  let totalOriginalPaise = 0;
  let totalRepaidPaise = 0;
  let totalRemainingPaise = 0;
  let pendingCount = 0;

  const trackers = settlements.map((settlement) => {
    const key = buildPairKey(settlement.fromParticipantId, settlement.toParticipantId);
    const originalAmountPaise = settlement.amountPaise;
    const pairTotalRepaidPaise = repaidSumByKey.get(key) || 0;

    const status = getRepaymentStatus(originalAmountPaise, pairTotalRepaidPaise);
    const remainingAmountPaise = originalAmountPaise - pairTotalRepaidPaise;
    const progressPercent = Math.min(
      100,
      Math.floor((pairTotalRepaidPaise * 100) / originalAmountPaise)
    );

    if (status !== 'paid') {
      pendingCount += 1;
    }

    const nextOriginal = totalOriginalPaise + originalAmountPaise;
    const nextRepaid = totalRepaidPaise + pairTotalRepaidPaise;
    const nextRemaining = totalRemainingPaise + remainingAmountPaise;

    if (
      !Number.isSafeInteger(nextOriginal) ||
      !Number.isSafeInteger(nextRepaid) ||
      !Number.isSafeInteger(nextRemaining)
    ) {
      throw new Error('Combined settlement totals exceed safe integer limits.');
    }

    totalOriginalPaise = nextOriginal;
    totalRepaidPaise = nextRepaid;
    totalRemainingPaise = nextRemaining;

    const pairHistory = [...(repaymentsByKey.get(key) || [])].sort(
      (a, b) => getRepaymentSortTimestamp(b) - getRepaymentSortTimestamp(a)
    );

    return {
      fromParticipantId: String(settlement.fromParticipantId).trim(),
      fromName: settlement.fromName,
      toParticipantId: String(settlement.toParticipantId).trim(),
      toName: settlement.toName,
      originalAmountPaise,
      totalRepaidPaise: pairTotalRepaidPaise,
      remainingAmountPaise,
      status,
      progressPercent,
      repayments: pairHistory,
    };
  });

  const allCompleted = trackers.length > 0 && trackers.every((t) => t.status === 'paid');

  return {
    trackers,
    totalOriginalPaise,
    totalRepaidPaise,
    totalRemainingPaise,
    pendingCount,
    allCompleted,
  };
}

/**
 * Validate RepaymentForm submission fields against an active settlement's remaining balance.
 */
export function validateRepaymentForm({
  fromParticipantId,
  toParticipantId,
  amount,
  paymentMethod,
  note,
  remainingAmountPaise,
  hasValidSettlement,
}) {
  const errors = {};

  if (!fromParticipantId) {
    errors.fromParticipantId = 'Select the participant paying.';
  }

  if (!toParticipantId) {
    errors.toParticipantId = 'Select the participant receiving.';
  } else if (fromParticipantId && String(fromParticipantId) === String(toParticipantId)) {
    errors.toParticipantId = 'Payer and receiver must be different participants.';
  }

  if (!errors.fromParticipantId && !errors.toParticipantId && !hasValidSettlement) {
    errors.pair = 'No active settlement exists between the selected payer and receiver.';
  } else if (hasValidSettlement && remainingAmountPaise <= 0) {
    errors.pair = 'This settlement has already been fully repaid.';
  }

  const rawAmount = String(amount ?? '').trim();
  const parsedAmountPaise = rupeesToPaise(rawAmount);

  if (!rawAmount) {
    errors.amount = 'Repayment amount is required.';
  } else if (Number.isNaN(Number(rawAmount))) {
    errors.amount = 'Enter a valid numeric amount.';
  } else if (Number(rawAmount) <= 0) {
    errors.amount = 'Repayment amount must be greater than zero.';
  } else if (!/^\d+(\.\d{1,2})?$/.test(rawAmount)) {
    errors.amount = 'Enter a valid amount with up to two decimal places.';
  } else if (parsedAmountPaise === null) {
    errors.amount = 'Enter a valid positive amount within supported limits.';
  } else if (hasValidSettlement && parsedAmountPaise > remainingAmountPaise) {
    errors.amount = 'Repayment amount cannot exceed the remaining outstanding balance.';
  }

  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    errors.paymentMethod = 'Select a valid payment method.';
  }

  if (String(note ?? '').trim().length > 200) {
    errors.note = 'Note cannot exceed 200 characters.';
  }

  return { errors, amountPaise: parsedAmountPaise };
}
