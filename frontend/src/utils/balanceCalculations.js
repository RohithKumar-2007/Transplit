import { validatePaise } from './currencyUtils.js';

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

  validatePaise(expectedTotalPaise, { allowZero: true, label: 'Expected total' });

  let combinedPaise = 0;
  for (const entry of entries) {
    if (!entry) {
      throw new Error(
        `Every participant ${label.toLowerCase()} total must be a non-negative safe integer in paise.`
      );
    }
    validatePaise(entry[amountField], {
      allowZero: true,
      label: `Participant ${label.toLowerCase()} total`,
    });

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

    validatePaise(expense.amountPaise, { allowZero: false, label: 'Expense amount' });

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

    validatePaise(split.amountPaise, {
      allowZero: true,
      label: `Split amount for participant ${participantEntry.name} in ${expenseLabel}`,
    });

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

    validatePaise(expense.amountPaise, {
      allowZero: false,
      label: `Expense amount in ${expenseLabel}`,
    });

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

/**
 * Compare two balance entries for descending amount sorting with deterministic tie-breaking.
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
 * Verify that applying the generated settlement instructions brings every
 * participant's outstanding balance to zero with equal outgoing and incoming totals.
 */
export function verifySettlementsResult(netBalances, settlements) {
  if (!Array.isArray(netBalances) || !Array.isArray(settlements)) {
    throw new Error('Net balances and settlements must be arrays.');
  }

  const remainingById = new Map();
  for (const entry of netBalances) {
    if (!entry || typeof entry !== 'object') {
      throw new Error('Every net balance entry must be a valid object.');
    }
    const id = normalizeId(entry.participantId, 'Participant ID');
    if (remainingById.has(id)) {
      throw new Error(`Duplicate participant ID detected: ${id}.`);
    }
    if (!Number.isSafeInteger(entry.netBalancePaise)) {
      throw new Error(`Net balance for participant ${id} must be a safe integer in paise.`);
    }
    remainingById.set(id, entry.netBalancePaise);
  }

  let totalOutgoingPaise = 0;
  let totalIncomingPaise = 0;

  for (const transfer of settlements) {
    if (!transfer || typeof transfer !== 'object') {
      throw new Error('Every settlement instruction must be a valid object.');
    }

    const fromId = normalizeId(transfer.fromParticipantId, 'From participant ID');
    const toId = normalizeId(transfer.toParticipantId, 'To participant ID');

    if (fromId === toId) {
      throw new Error('Settlement instruction cannot transfer money to the same participant.');
    }

    if (!remainingById.has(fromId) || !remainingById.has(toId)) {
      throw new Error('Settlement instruction references an unknown participant ID.');
    }

    validatePaise(transfer.amountPaise, { allowZero: false, label: 'Settlement amount' });

    const nextFromBalance = remainingById.get(fromId) + transfer.amountPaise;
    const nextToBalance = remainingById.get(toId) - transfer.amountPaise;
    const nextOutgoing = totalOutgoingPaise + transfer.amountPaise;
    const nextIncoming = totalIncomingPaise + transfer.amountPaise;

    if (
      !Number.isSafeInteger(nextFromBalance) ||
      !Number.isSafeInteger(nextToBalance) ||
      !Number.isSafeInteger(nextOutgoing) ||
      !Number.isSafeInteger(nextIncoming)
    ) {
      throw new Error('Settlement verification exceeds safe integer limits.');
    }

    remainingById.set(fromId, nextFromBalance);
    remainingById.set(toId, nextToBalance);
    totalOutgoingPaise = nextOutgoing;
    totalIncomingPaise = nextIncoming;
  }

  if (totalOutgoingPaise !== totalIncomingPaise) {
    throw new Error('Settlement totals mismatch between outgoing and incoming transfers.');
  }

  for (const [id, finalBalance] of remainingById.entries()) {
    if (finalBalance !== 0) {
      throw new Error(
        `Settlement verification failed: participant ${id} still has remaining balance ${finalBalance} paise.`
      );
    }
  }

  return { totalOutgoingPaise, totalIncomingPaise };
}

export const EXACT_SETTLEMENT_PARTICIPANT_LIMIT = 14;

/**
 * Compare two generated transfer objects deterministically by amount descending, then participant names/IDs.
 */
function compareTransfersDeterministic(a, b) {
  if (b.amountPaise !== a.amountPaise) {
    return b.amountPaise > a.amountPaise ? 1 : -1;
  }
  const fromNameCmp = (a.fromName || '').localeCompare(b.fromName || '');
  if (fromNameCmp !== 0) {
    return fromNameCmp;
  }
  const toNameCmp = (a.toName || '').localeCompare(b.toName || '');
  if (toNameCmp !== 0) {
    return toNameCmp;
  }
  const fromIdCmp = a.fromParticipantId.localeCompare(b.fromParticipantId);
  if (fromIdCmp !== 0) {
    return fromIdCmp;
  }
  return a.toParticipantId.localeCompare(b.toParticipantId);
}

/**
 * Run deterministic greedy two-pointer settlement over a balanced group of creditors and debtors.
 */
function runGreedySettlementOnLists(creditorsList, debtorsList) {
  const sortedCreditors = creditorsList
    .map((c) => ({ ...c }))
    .sort(compareOutstandingDescending);
  const sortedDebtors = debtorsList
    .map((d) => ({ ...d }))
    .sort(compareOutstandingDescending);

  const transfers = [];
  let debtorPointer = 0;
  let creditorPointer = 0;

  while (debtorPointer < sortedDebtors.length && creditorPointer < sortedCreditors.length) {
    const currentDebtor = sortedDebtors[debtorPointer];
    const currentCreditor = sortedCreditors[creditorPointer];

    const transferPaise = Math.min(
      currentDebtor.remainingPaise,
      currentCreditor.remainingPaise
    );

    if (!Number.isSafeInteger(transferPaise) || transferPaise <= 0) {
      throw new Error('Invalid non-positive settlement transfer encountered.');
    }

    transfers.push({
      fromParticipantId: currentDebtor.participantId,
      fromName: currentDebtor.name,
      toParticipantId: currentCreditor.participantId,
      toName: currentCreditor.name,
      amountPaise: transferPaise,
    });

    currentDebtor.remainingPaise -= transferPaise;
    currentCreditor.remainingPaise -= transferPaise;

    if (currentDebtor.remainingPaise === 0) {
      debtorPointer += 1;
    }

    if (currentCreditor.remainingPaise === 0) {
      creditorPointer += 1;
    }
  }

  return transfers;
}

/**
 * Compute settlement transfers and strategy metadata.
 * Uses exact opposite-pair matching plus zero-sum subset DP up to EXACT_SETTLEMENT_PARTICIPANT_LIMIT
 * unmatched non-zero participants for a globally minimum number of transfers, falling back to
 * deterministic greedy two-pointer matching beyond that limit.
 */
export function calculateSettlementPlan(netBalances) {
  if (!Array.isArray(netBalances)) {
    throw new Error('Net balances must be an array.');
  }

  if (netBalances.length === 0) {
    return {
      settlements: [],
      strategy: 'exact_minimum',
      exactParticipantLimit: EXACT_SETTLEMENT_PARTICIPANT_LIMIT,
      nonZeroCount: 0,
      remainingAfterPairsCount: 0,
    };
  }

  const seenParticipantIds = new Set();
  const creditors = [];
  const debtors = [];
  let sumOfNetBalances = 0;
  let totalCreditorPaise = 0;
  let totalDebtorPaise = 0;

  for (const entry of netBalances) {
    if (!entry || typeof entry !== 'object') {
      throw new Error('Every net balance entry must be a valid object.');
    }

    const participantId = normalizeId(entry.participantId, 'Participant ID');
    if (seenParticipantIds.has(participantId)) {
      throw new Error(`Duplicate participant ID detected: ${participantId}.`);
    }
    seenParticipantIds.add(participantId);

    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    if (!name) {
      throw new Error(`Participant ${participantId} must have a non-empty name.`);
    }

    if (!Number.isSafeInteger(entry.netBalancePaise)) {
      throw new Error(`Net balance for ${name} must be a safe integer in paise.`);
    }

    const nextSum = sumOfNetBalances + entry.netBalancePaise;
    if (!Number.isSafeInteger(nextSum)) {
      throw new Error('Net balance sum exceeds safe integer limits.');
    }
    sumOfNetBalances = nextSum;

    if (entry.netBalancePaise > 0) {
      const nextCreditorTotal = totalCreditorPaise + entry.netBalancePaise;
      if (!Number.isSafeInteger(nextCreditorTotal)) {
        throw new Error('Total creditor balance exceeds safe integer limits.');
      }
      totalCreditorPaise = nextCreditorTotal;
      creditors.push({
        participantId,
        name,
        remainingPaise: entry.netBalancePaise,
      });
    } else if (entry.netBalancePaise < 0) {
      const debtPaise = -entry.netBalancePaise;
      const nextDebtorTotal = totalDebtorPaise + debtPaise;
      if (!Number.isSafeInteger(debtPaise) || !Number.isSafeInteger(nextDebtorTotal)) {
        throw new Error('Total debtor balance exceeds safe integer limits.');
      }
      totalDebtorPaise = nextDebtorTotal;
      debtors.push({
        participantId,
        name,
        remainingPaise: debtPaise,
      });
    }
  }

  if (sumOfNetBalances !== 0) {
    throw new Error(
      `Cannot calculate settlements: net balances sum to ${sumOfNetBalances} paise instead of 0.`
    );
  }

  if (totalDebtorPaise !== totalCreditorPaise) {
    throw new Error(
      `Total debtor balance (${totalDebtorPaise} paise) does not equal total creditor balance (${totalCreditorPaise} paise).`
    );
  }

  const nonZeroCount = creditors.length + debtors.length;
  if (creditors.length === 0 || debtors.length === 0) {
    return {
      settlements: [],
      strategy: 'exact_minimum',
      exactParticipantLimit: EXACT_SETTLEMENT_PARTICIPANT_LIMIT,
      nonZeroCount,
      remainingAfterPairsCount: 0,
    };
  }

  const sortedCreditors = [...creditors].sort(compareOutstandingDescending);
  const sortedDebtors = [...debtors].sort(compareOutstandingDescending);

  // Step 1: Match exact 1-to-1 opposite balances first (always part of an optimal partition).
  const matchedCreditorIds = new Set();
  const matchedDebtorIds = new Set();
  const settlements = [];

  for (const debtor of sortedDebtors) {
    for (const creditor of sortedCreditors) {
      if (matchedCreditorIds.has(creditor.participantId)) {
        continue;
      }
      if (creditor.remainingPaise === debtor.remainingPaise) {
        matchedDebtorIds.add(debtor.participantId);
        matchedCreditorIds.add(creditor.participantId);
        settlements.push({
          fromParticipantId: debtor.participantId,
          fromName: debtor.name,
          toParticipantId: creditor.participantId,
          toName: creditor.name,
          amountPaise: debtor.remainingPaise,
        });
        break;
      }
    }
  }

  const remainingCreditors = sortedCreditors.filter((c) => !matchedCreditorIds.has(c.participantId));
  const remainingDebtors = sortedDebtors.filter((d) => !matchedDebtorIds.has(d.participantId));
  const remainingNodes = [
    ...remainingCreditors.map((c) => ({
      ...c,
      role: 'creditor',
      signedPaise: c.remainingPaise,
    })),
    ...remainingDebtors.map((d) => ({
      ...d,
      role: 'debtor',
      signedPaise: -d.remainingPaise,
    })),
  ];

  const remainingCount = remainingNodes.length;
  let strategy = 'exact_minimum';

  if (remainingCount > 0 && remainingCount <= EXACT_SETTLEMENT_PARTICIPANT_LIMIT) {
    // Step 2: Exact zero-sum subset partition DP over remaining non-zero balances.
    const totalMasks = 1 << remainingCount;
    const subsetSum = new Array(totalMasks).fill(0);
    const bitCount = new Uint8Array(totalMasks);
    const zeroMasks = [];

    for (let mask = 1; mask < totalMasks; mask += 1) {
      const lsb = mask & -mask;
      const bitIndex = Math.clz32(lsb) ^ 31;
      const prevMask = mask ^ lsb;
      bitCount[mask] = bitCount[prevMask] + 1;

      const nextSubsetSum = subsetSum[prevMask] + remainingNodes[bitIndex].signedPaise;
      if (!Number.isSafeInteger(nextSubsetSum)) {
        throw new Error('Subset balance calculation exceeds safe integer limits.');
      }
      subsetSum[mask] = nextSubsetSum;

      if (nextSubsetSum === 0) {
        zeroMasks.push(mask);
      }
    }

    zeroMasks.sort((a, b) => bitCount[a] - bitCount[b] || a - b);

    const minimalZeroMasks = [];
    const minimalByFirstBit = Array.from({ length: remainingCount }, () => []);

    for (const mask of zeroMasks) {
      let hasProperZeroSubmask = false;
      for (const existing of minimalZeroMasks) {
        if ((existing & mask) === existing) {
          hasProperZeroSubmask = true;
          break;
        }
      }
      if (!hasProperZeroSubmask) {
        minimalZeroMasks.push(mask);
        const firstBit = Math.clz32(mask & -mask) ^ 31;
        minimalByFirstBit[firstBit].push(mask);
      }
    }

    const memo = new Map();
    const solveMaxSubsets = (mask) => {
      if (mask === 0) {
        return { count: 0, components: [] };
      }
      if (memo.has(mask)) {
        return memo.get(mask);
      }

      const firstBit = Math.clz32(mask & -mask) ^ 31;
      const candidates = minimalByFirstBit[firstBit];
      let best = null;

      for (const candidate of candidates) {
        if ((candidate & mask) === candidate) {
          const rest = solveMaxSubsets(mask ^ candidate);
          if (rest && (!best || 1 + rest.count > best.count)) {
            best = {
              count: 1 + rest.count,
              components: [candidate, ...rest.components],
            };
          }
        }
      }

      const resolved = best || { count: 1, components: [mask] };
      memo.set(mask, resolved);
      return resolved;
    };

    const fullMask = totalMasks - 1;
    const partition = solveMaxSubsets(fullMask);

    for (const componentMask of partition.components) {
      const compCreditors = [];
      const compDebtors = [];

      for (let i = 0; i < remainingCount; i += 1) {
        if ((componentMask & (1 << i)) === 0) {
          continue;
        }
        const node = remainingNodes[i];
        if (node.role === 'creditor') {
          compCreditors.push({
            participantId: node.participantId,
            name: node.name,
            remainingPaise: node.remainingPaise,
          });
        } else {
          compDebtors.push({
            participantId: node.participantId,
            name: node.name,
            remainingPaise: node.remainingPaise,
          });
        }
      }

      settlements.push(...runGreedySettlementOnLists(compCreditors, compDebtors));
    }
  } else if (remainingCount > EXACT_SETTLEMENT_PARTICIPANT_LIMIT) {
    // Step 3: Documented deterministic greedy fallback when unmatched balances exceed exact DP limit.
    strategy = 'greedy_fallback';
    settlements.push(...runGreedySettlementOnLists(remainingCreditors, remainingDebtors));
  }

  settlements.sort(compareTransfersDeterministic);

  const { totalOutgoingPaise, totalIncomingPaise } = verifySettlementsResult(
    netBalances,
    settlements
  );
  if (totalOutgoingPaise !== totalDebtorPaise || totalIncomingPaise !== totalCreditorPaise) {
    throw new Error('Settlement totals do not match total debtor and creditor balances.');
  }

  return {
    settlements,
    strategy,
    exactParticipantLimit: EXACT_SETTLEMENT_PARTICIPANT_LIMIT,
    nonZeroCount,
    remainingAfterPairsCount: remainingCount,
  };
}

/**
 * Convert participant net balances into deterministic repayment instructions.
 * Uses exact minimum-transfer optimization up to 14 unmatched non-zero balances
 * and falls back to deterministic greedy two-pointer matching beyond that limit.
 */
export function calculateSettlements(netBalances) {
  return calculateSettlementPlan(netBalances).settlements;
}
