/**
 * Divide an integer paise amount equally among unique participants.
 * Distributes any remainder paise (1 paisa each) to the first participants in order
 * so the sum of shares always equals amountPaise exactly.
 */
export function calculateEqualSplit(amountPaise, participantIds) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new Error('Amount must be a positive integer in paise.');
  }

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
    (split) => Number.isInteger(split.amountPaise) && split.amountPaise >= 0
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
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new Error('Amount must be a positive integer in paise.');
  }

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
 * Format an integer paise amount as a rupee string with exactly two decimal places.
 */
export function formatPaiseToRupees(paise) {
  if (!Number.isInteger(paise) || paise < 0) {
    return '0.00';
  }
  const rupees = Math.floor(paise / 100);
  const remainingPaise = paise % 100;
  return `${rupees}.${String(remainingPaise).padStart(2, '0')}`;
}
