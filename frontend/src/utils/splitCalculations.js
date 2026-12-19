import { validatePaise } from './currencyUtils.js';

/**
 * Divide an integer paise amount equally among unique participants.
 * Distributes any remainder paise (1 paisa each) to the first participants in order
 * so the sum of shares always equals amountPaise exactly.
 */
export function calculateEqualSplit(amountPaise, participantIds) {
  validatePaise(amountPaise, { allowZero: false, label: 'Amount' });

  if (!Array.isArray(participantIds) || participantIds.length === 0) {
    throw new Error('At least one participant is required for equal splitting.');
  }

  const seen = new Set();
  const normalizedIds = participantIds.map((id) => {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('Every participant ID must be a non-empty string.');
    }
    const trimmedId = id.trim();
    if (seen.has(trimmedId)) {
      throw new Error('Duplicate participant IDs are not allowed.');
    }
    seen.add(trimmedId);
    return trimmedId;
  });

  const participantCount = normalizedIds.length;
  const baseShare = Math.floor(amountPaise / participantCount);
  const remainder = amountPaise % participantCount;

  const splits = normalizedIds.map((participantId, index) => ({
    participantId,
    amountPaise: baseShare + (index < remainder ? 1 : 0),
  }));

  const allValidShares = splits.every(
    (split) => Number.isSafeInteger(split.amountPaise) && split.amountPaise >= 0
  );
  const sumOfShares = splits.reduce((sum, split) => sum + split.amountPaise, 0);

  if (!allValidShares || sumOfShares !== amountPaise) {
    throw new Error('Equal split calculation consistency check failed.');
  }

  return splits;
}

/**
 * Divide an integer paise amount equally among a validated subset of trip participants.
 * Reuses calculateEqualSplit() so both split modes share one deterministic algorithm.
 */
export function calculateSubsetSplit(amountPaise, selectedParticipantIds, tripParticipantIds) {
  validatePaise(amountPaise, { allowZero: false, label: 'Amount' });

  if (!Array.isArray(tripParticipantIds) || tripParticipantIds.length === 0) {
    throw new Error('Trip must have at least one participant.');
  }

  const validTripParticipantSet = new Set();
  for (const id of tripParticipantIds) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('Every trip participant ID must be a non-empty string.');
    }
    validTripParticipantSet.add(id.trim());
  }

  if (!Array.isArray(selectedParticipantIds) || selectedParticipantIds.length === 0) {
    throw new Error('Select at least one participant for subset splitting.');
  }

  const normalizedSelectedIds = selectedParticipantIds.map((id) => {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('Every selected participant ID must be a non-empty string.');
    }
    return id.trim();
  });

  const hasInvalidMember = normalizedSelectedIds.some(
    (id) => !validTripParticipantSet.has(id)
  );
  if (hasInvalidMember) {
    throw new Error('Every selected participant must belong to the current trip.');
  }

  return calculateEqualSplit(amountPaise, normalizedSelectedIds);
}

/**
 * Validate and build custom participant share allocations in integer paise.
 * Ensures every share is a non-negative integer and the combined sum matches amountPaise.
 */
export function calculateCustomSplit(amountPaise, shareEntries, tripParticipantIds) {
  validatePaise(amountPaise, { allowZero: false, label: 'Amount' });

  if (!Array.isArray(tripParticipantIds) || tripParticipantIds.length === 0) {
    throw new Error('Trip must have at least one participant.');
  }

  const validTripParticipantSet = new Set();
  for (const id of tripParticipantIds) {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('Every trip participant ID must be a non-empty string.');
    }
    validTripParticipantSet.add(id.trim());
  }

  if (!Array.isArray(shareEntries) || shareEntries.length === 0) {
    throw new Error('Enter custom share amounts for participants.');
  }

  const seen = new Set();
  const normalizedSplits = [];
  let sumOfShares = 0;

  for (const entry of shareEntries) {
    if (!entry || typeof entry !== 'object') {
      throw new Error('Every custom share entry must be an object.');
    }

    const participantId =
      typeof entry.participantId === 'string' ? entry.participantId.trim() : '';
    if (!participantId || !validTripParticipantSet.has(participantId)) {
      throw new Error('Every custom share participant must belong to the current trip.');
    }
    if (seen.has(participantId)) {
      throw new Error('Duplicate participant IDs are not allowed in custom split.');
    }
    seen.add(participantId);

    validatePaise(entry.amountPaise, {
      allowZero: true,
      label: 'Custom participant share',
    });

    const nextSum = sumOfShares + entry.amountPaise;
    if (!Number.isSafeInteger(nextSum)) {
      throw new Error('Custom split total exceeds safe integer limits.');
    }
    sumOfShares = nextSum;

    normalizedSplits.push({
      participantId,
      amountPaise: entry.amountPaise,
    });
  }

  if (sumOfShares !== amountPaise) {
    throw new Error('Sum of custom shares must equal the total expense amount.');
  }

  return normalizedSplits;
}

/**
 * Format an integer paise amount as a plain 2-decimal rupee string (kept for compatibility).
 */
export function formatPaiseToRupees(paise) {
  try {
    validatePaise(paise, { allowZero: true, label: 'Amount' });
    const rupees = Math.floor(paise / 100);
    const remainingPaise = paise % 100;
    return `${rupees}.${String(remainingPaise).padStart(2, '0')}`;
  } catch {
    return '0.00';
  }
}
