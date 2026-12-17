/**
 * Normalize a participant or trip ID (string or MongoDB ObjectId-like value) into a trimmed string.
 */
function normalizeId(value, label) {
  if (value === null || value === undefined) {
    throw new Error(`${label} is required.`);
  }

  const raw = typeof value === 'object' && value._id !== undefined ? value._id : value;
  const normalized = String(raw).trim();

  if (!normalized || normalized === '[object Object]') {
    throw new Error(`${label} must be a valid non-empty ID.`);
  }

  return normalized;
}

/**
 * Verify that the sum of all participant paid totals exactly matches
 * the combined valid expense total in integer paise.
 */
export function verifyTotalPaidMatchesExpenses(paidTotals, expectedTotalPaise) {
  if (!Array.isArray(paidTotals)) {
    throw new Error('Paid totals must be an array.');
  }

  if (!Number.isSafeInteger(expectedTotalPaise) || expectedTotalPaise < 0) {
    throw new Error('Expected total must be a non-negative safe integer in paise.');
  }

  let combinedPaidPaise = 0;
  for (const entry of paidTotals) {
    if (!entry || !Number.isSafeInteger(entry.totalPaidPaise) || entry.totalPaidPaise < 0) {
      throw new Error('Every participant paid total must be a non-negative safe integer in paise.');
    }

    const nextCombined = combinedPaidPaise + entry.totalPaidPaise;
    if (!Number.isSafeInteger(nextCombined)) {
      throw new Error('Combined paid total exceeds safe integer limits.');
    }
    combinedPaidPaise = nextCombined;
  }

  if (combinedPaidPaise !== expectedTotalPaise) {
    throw new Error(
      `Paid total consistency check failed: sum is ${combinedPaidPaise} paise, expected ${expectedTotalPaise} paise.`
    );
  }

  return combinedPaidPaise;
}

/**
 * Calculate the total amount paid (in integer paise) by each trip participant across all expenses.
 * Preserves original participant order and initializes non-payers with 0 paise.
 */
export function calculateTotalPaid(participants, expenses, tripId = null) {
  if (!Array.isArray(participants)) {
    throw new Error('Participants must be an array.');
  }

  if (!Array.isArray(expenses)) {
    throw new Error('Expenses must be an array.');
  }

  let resolvedTripId = tripId !== null && tripId !== undefined
    ? normalizeId(tripId, 'Trip ID')
    : null;

  const totalsList = [];
  const totalsById = new Map();

  for (const participant of participants) {
    if (!participant || typeof participant !== 'object') {
      throw new Error('Every participant entry must be a valid object.');
    }

    const participantId = normalizeId(participant._id, 'Participant ID');
    if (totalsById.has(participantId)) {
      throw new Error(`Duplicate participant ID detected: ${participantId}.`);
    }

    const name = typeof participant.name === 'string' ? participant.name.trim() : '';
    if (!name) {
      throw new Error(`Participant ${participantId} must have a non-empty name.`);
    }

    const entry = {
      participantId,
      name,
      totalPaidPaise: 0,
    };

    totalsList.push(entry);
    totalsById.set(participantId, entry);
  }

  let totalExpensesPaise = 0;

  for (const expense of expenses) {
    if (!expense || typeof expense !== 'object') {
      throw new Error('Every expense entry must be a valid object.');
    }

    if (expense.tripId !== undefined && expense.tripId !== null) {
      const expenseTripId = normalizeId(expense.tripId, 'Expense trip ID');
      if (resolvedTripId === null) {
        resolvedTripId = expenseTripId;
      } else if (expenseTripId !== resolvedTripId) {
        throw new Error(
          `Expense "${expense.title || 'Untitled'}" belongs to a different trip (${expenseTripId}).`
        );
      }
    }

    if (!Number.isSafeInteger(expense.amountPaise) || expense.amountPaise <= 0) {
      throw new Error('Every expense amount must be a positive safe integer in paise.');
    }

    const payerId = normalizeId(expense.paidBy, 'Expense paidBy ID');
    const payerEntry = totalsById.get(payerId);

    if (!payerEntry) {
      throw new Error(`Expense payer ID (${payerId}) does not belong to this trip.`);
    }

    const nextParticipantTotal = payerEntry.totalPaidPaise + expense.amountPaise;
    const nextTripTotal = totalExpensesPaise + expense.amountPaise;

    if (!Number.isSafeInteger(nextParticipantTotal) || !Number.isSafeInteger(nextTripTotal)) {
      throw new Error('Calculated total exceeds safe integer limits.');
    }

    payerEntry.totalPaidPaise = nextParticipantTotal;
    totalExpensesPaise = nextTripTotal;
  }

  verifyTotalPaidMatchesExpenses(totalsList, totalExpensesPaise);

  return totalsList;
}
