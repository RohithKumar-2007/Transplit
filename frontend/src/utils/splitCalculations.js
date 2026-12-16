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
