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
 * Initialize ordered zeroed participant balance records indexed by normalized ID.
 */
function buildParticipantTotals(participants, amountField) {
  if (!Array.isArray(participants)) {
    throw new Error('Participants must be an array.');
  }

  const list = [];
  const byId = new Map();

  for (const participant of participants) {
    if (!participant || typeof participant !== 'object') {
      throw new Error('Every participant entry must be a valid object.');
    }

    const participantId = normalizeId(participant._id, 'Participant ID');
    if (byId.has(participantId)) {
      throw new Error(`Duplicate participant ID detected: ${participantId}.`);
    }

    const name = typeof participant.name === 'string' ? participant.name.trim() : '';
    if (!name) {
      throw new Error(`Participant ${participantId} must have a non-empty name.`);
    }

    const entry = {
      participantId,
      name,
      [amountField]: 0,
    };

    list.push(entry);
    byId.set(participantId, entry);
  }

  return { list, byId };
}

/**
 * Validate that an expense belongs to the same trip as previous expenses or an explicit tripId.
 */
function resolveExpenseTripId(expense, currentTripId, expenseLabel) {
  if (expense.tripId === undefined || expense.tripId === null) {
    return currentTripId;
  }

  const expenseTripId = normalizeId(expense.tripId, `Trip ID in ${expenseLabel}`);
  if (currentTripId === null) {
    return expenseTripId;
  }

  if (expenseTripId !== currentTripId) {
    throw new Error(
      `Expense ${expenseLabel} belongs to a different trip (${expenseTripId}).`
    );
  }

  return currentTripId;
}

/**
 * Shared consistency validator confirming participant totals sum exactly to expectedTotalPaise.
 */
function verifyFieldSumMatchesExpenses(entries, amountField, expectedTotalPaise, label) {
  if (!Array.isArray(entries)) {
    throw new Error(`${label} totals must be an array.`);
  }

  if (!Number.isSafeInteger(expectedTotalPaise) || expectedTotalPaise < 0) {
    throw new Error('Expected total must be a non-negative safe integer in paise.');
  }

  let combinedPaise = 0;
  for (const entry of entries) {
    if (!entry || !Number.isSafeInteger(entry[amountField]) || entry[amountField] < 0) {
      throw new Error(
        `Every participant ${label.toLowerCase()} total must be a non-negative safe integer in paise.`
      );
    }

    const nextCombined = combinedPaise + entry[amountField];
    if (!Number.isSafeInteger(nextCombined)) {
      throw new Error(`Combined ${label.toLowerCase()} total exceeds safe integer limits.`);
    }
    combinedPaise = nextCombined;
  }

  if (combinedPaise !== expectedTotalPaise) {
    throw new Error(
      `${label} total consistency check failed: sum is ${combinedPaise} paise, expected ${expectedTotalPaise} paise.`
    );
  }

  return combinedPaise;
}

/**
 * Verify that the sum of all participant paid totals exactly matches
 * the combined valid expense total in integer paise.
 */
export function verifyTotalPaidMatchesExpenses(paidTotals, expectedTotalPaise) {
  return verifyFieldSumMatchesExpenses(paidTotals, 'totalPaidPaise', expectedTotalPaise, 'Paid');
}

/**
 * Calculate the total amount paid (in integer paise) by each trip participant across all expenses.
 * Preserves original participant order and initializes non-payers with 0 paise.
 */
export function calculateTotalPaid(participants, expenses, tripId = null) {
  if (!Array.isArray(expenses)) {
    throw new Error('Expenses must be an array.');
  }

  let resolvedTripId = tripId !== null && tripId !== undefined
    ? normalizeId(tripId, 'Trip ID')
    : null;

  const { list: totalsList, byId: totalsById } = buildParticipantTotals(
    participants,
    'totalPaidPaise'
  );

  let totalExpensesPaise = 0;

  for (const expense of expenses) {
    if (!expense || typeof expense !== 'object') {
      throw new Error('Every expense entry must be a valid object.');
    }

    const expenseLabel = expense.title ? `"${expense.title}"` : 'Untitled expense';
    resolvedTripId = resolveExpenseTripId(expense, resolvedTripId, expenseLabel);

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

/**
 * Verify that the sum of all participant actual shares exactly matches
 * the combined valid expense total in integer paise.
 */
export function verifyTotalSharesMatchesExpenses(shareTotals, expectedTotalPaise) {
  return verifyFieldSumMatchesExpenses(shareTotals, 'totalSharePaise', expectedTotalPaise, 'Share');
}

/**
 * Validate and extract a single expense's split entries without mutating participant totals.
 */
function validateExpenseSplits(expense, sharesById, expenseLabel) {
  if (!Array.isArray(expense.splits) || expense.splits.length === 0) {
    throw new Error(`Expense ${expenseLabel} must have a non-empty splits array.`);
  }

  const seenSplitParticipants = new Set();
  const validatedSplits = [];
  let expenseSplitSum = 0;

  for (const split of expense.splits) {
    if (!split || typeof split !== 'object') {
      throw new Error(`Every split entry in ${expenseLabel} must be a valid object.`);
    }

    const splitParticipantId = normalizeId(
      split.participantId,
      `Split participant ID in ${expenseLabel}`
    );

    if (seenSplitParticipants.has(splitParticipantId)) {
      throw new Error(
        `Duplicate participant ID (${splitParticipantId}) found in splits for ${expenseLabel}.`
      );
    }

    const participantEntry = sharesById.get(splitParticipantId);
    if (!participantEntry) {
      throw new Error(
        `Split participant ID (${splitParticipantId}) in ${expenseLabel} does not belong to this trip.`
      );
    }

    if (!Number.isSafeInteger(split.amountPaise) || split.amountPaise < 0) {
      throw new Error(
        `Split amount for participant ${participantEntry.name} in ${expenseLabel} must be a non-negative safe integer in paise.`
      );
    }

    const nextExpenseSplitSum = expenseSplitSum + split.amountPaise;
    if (!Number.isSafeInteger(nextExpenseSplitSum)) {
      throw new Error(`Split sum in ${expenseLabel} exceeds safe integer limits.`);
    }

    seenSplitParticipants.add(splitParticipantId);
    expenseSplitSum = nextExpenseSplitSum;
    validatedSplits.push({ participantEntry, amountPaise: split.amountPaise });
  }

  if (expenseSplitSum !== expense.amountPaise) {
    throw new Error(
      `Split amounts for ${expenseLabel} sum to ${expenseSplitSum} paise, which does not equal expense amount ${expense.amountPaise} paise.`
    );
  }

  return validatedSplits;
}

/**
 * Calculate how much each trip participant is actually responsible for paying
 * (in integer paise) by summing saved split allocations across all trip expenses.
 * Preserves original participant order and initializes non-participating members with 0 paise.
 */
export function calculateTotalShares(participants, expenses, tripId = null) {
  if (!Array.isArray(expenses)) {
    throw new Error('Expenses must be an array.');
  }

  let resolvedTripId = tripId !== null && tripId !== undefined
    ? normalizeId(tripId, 'Trip ID')
    : null;

  const { list: sharesList, byId: sharesById } = buildParticipantTotals(
    participants,
    'totalSharePaise'
  );

  let totalExpensesPaise = 0;

  for (const expense of expenses) {
    if (!expense || typeof expense !== 'object') {
      throw new Error('Every expense entry must be a valid object.');
    }

    const expenseLabel = expense.title ? `"${expense.title}"` : 'Untitled expense';
    resolvedTripId = resolveExpenseTripId(expense, resolvedTripId, expenseLabel);

    if (!Number.isSafeInteger(expense.amountPaise) || expense.amountPaise <= 0) {
      throw new Error(`Expense amount in ${expenseLabel} must be a positive safe integer in paise.`);
    }

    const validatedSplits = validateExpenseSplits(expense, sharesById, expenseLabel);

    for (const { participantEntry, amountPaise } of validatedSplits) {
      const nextParticipantShare = participantEntry.totalSharePaise + amountPaise;
      if (!Number.isSafeInteger(nextParticipantShare)) {
        throw new Error(`Accumulated share for ${participantEntry.name} exceeds safe integer limits.`);
      }
      participantEntry.totalSharePaise = nextParticipantShare;
    }

    const nextTripTotal = totalExpensesPaise + expense.amountPaise;
    if (!Number.isSafeInteger(nextTripTotal)) {
      throw new Error('Combined expense total exceeds safe integer limits.');
    }
    totalExpensesPaise = nextTripTotal;
  }

  verifyTotalSharesMatchesExpenses(sharesList, totalExpensesPaise);

  return sharesList;
}

/**
 * Determine the settlement status label from an exact integer net balance in paise.
 */
function getParticipantBalanceStatus(netBalancePaise) {
  if (netBalancePaise > 0) {
    return 'gets_back';
  }
  if (netBalancePaise < 0) {
    return 'owes';
  }
  return 'settled';
}

/**
 * Verify zero-sum and paid-equals-shares invariants across all participant net balances.
 */
export function verifyNetBalancesConsistency(netBalances) {
  if (!Array.isArray(netBalances)) {
    throw new Error('Net balances must be an array.');
  }

  let sumOfTotalPaid = 0;
  let sumOfTotalShares = 0;
  let sumOfNetBalances = 0;

  for (const entry of netBalances) {
    if (
      !entry ||
      !Number.isSafeInteger(entry.totalPaidPaise) ||
      !Number.isSafeInteger(entry.totalSharePaise) ||
      !Number.isSafeInteger(entry.netBalancePaise)
    ) {
      throw new Error('Every participant balance entry must contain safe integer paise values.');
    }

    const nextPaid = sumOfTotalPaid + entry.totalPaidPaise;
    const nextShares = sumOfTotalShares + entry.totalSharePaise;
    const nextNet = sumOfNetBalances + entry.netBalancePaise;

    if (
      !Number.isSafeInteger(nextPaid) ||
      !Number.isSafeInteger(nextShares) ||
      !Number.isSafeInteger(nextNet)
    ) {
      throw new Error('Combined net balance totals exceed safe integer limits.');
    }

    sumOfTotalPaid = nextPaid;
    sumOfTotalShares = nextShares;
    sumOfNetBalances = nextNet;
  }

  if (sumOfTotalPaid !== sumOfTotalShares) {
    throw new Error(
      `Net balance consistency error: total paid (${sumOfTotalPaid} paise) does not equal total shares (${sumOfTotalShares} paise).`
    );
  }

  if (sumOfNetBalances !== 0) {
    throw new Error(
      `Net balance consistency error: sum of net balances is ${sumOfNetBalances} paise, expected 0.`
    );
  }

  return { sumOfTotalPaid, sumOfTotalShares, sumOfNetBalances };
}

/**
 * Calculate each participant's final net balance (totalPaidPaise - totalSharePaise)
 * and status ("gets_back", "owes", or "settled") by reusing Task 22 and Task 23 utilities.
 */
export function calculateNetBalances(participants, expenses, tripId = null) {
  const paidTotals = calculateTotalPaid(participants, expenses, tripId);
  const shareTotals = calculateTotalShares(participants, expenses, tripId);

  if (paidTotals.length !== shareTotals.length) {
    throw new Error('Participant mismatch between total paid and total share calculations.');
  }

  const sharesByParticipantId = new Map(
    shareTotals.map((entry) => [entry.participantId, entry])
  );

  const netBalances = paidTotals.map((paidEntry) => {
    const shareEntry = sharesByParticipantId.get(paidEntry.participantId);
    if (!shareEntry) {
      throw new Error(
        `Missing share calculation entry for participant ${paidEntry.name} (${paidEntry.participantId}).`
      );
    }

    const netBalancePaise = paidEntry.totalPaidPaise - shareEntry.totalSharePaise;
    if (!Number.isSafeInteger(netBalancePaise)) {
      throw new Error(
        `Calculated net balance for ${paidEntry.name} exceeds safe integer limits.`
      );
    }

    return {
      participantId: paidEntry.participantId,
      name: paidEntry.name,
      totalPaidPaise: paidEntry.totalPaidPaise,
      totalSharePaise: shareEntry.totalSharePaise,
      netBalancePaise,
      status: getParticipantBalanceStatus(netBalancePaise),
    };
  });

  verifyNetBalancesConsistency(netBalances);

  return netBalances;
}
