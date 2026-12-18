import { rupeesToPaise, validatePaise } from './currencyUtils.js';
import { calculateEqualSplit, calculateSubsetSplit } from './splitCalculations.js';
import { isValidDateInput } from './tripHelpers.js';

export const GST_RATES = [0, 5, 12, 18, 28];

/**
 * Calculate GST in integer paise using exact integer arithmetic and deterministic
 * half-up rounding to the nearest paisa: Math.floor((baseAmountPaise * gstPercentage + 50) / 100).
 */
export function calculateGstPaise(baseAmountPaise, gstPercentage) {
  validatePaise(baseAmountPaise, { allowZero: false, label: 'Item base amount' });

  if (!GST_RATES.includes(gstPercentage)) {
    throw new Error('GST percentage must be 0%, 5%, 12%, 18%, or 28%.');
  }

  const numerator = baseAmountPaise * gstPercentage;
  if (!Number.isSafeInteger(numerator)) {
    throw new Error('GST calculation exceeds safe integer limits.');
  }

  return Math.floor((numerator + 50) / 100);
}

/**
 * Calculate GST, item total, and deterministic participant shares for one bill item.
 */
export function calculateItemBreakdown({
  itemName,
  baseAmountPaise,
  gstPercentage,
  participantIds,
  tripParticipantIds = null,
}) {
  const trimmedName = typeof itemName === 'string' ? itemName.trim() : '';
  if (!trimmedName) {
    throw new Error('Item name is required.');
  }
  if (trimmedName.length > 100) {
    throw new Error('Item name cannot exceed 100 characters.');
  }

  validatePaise(baseAmountPaise, { allowZero: false, label: `Base price for "${trimmedName}"` });

  if (!GST_RATES.includes(gstPercentage)) {
    throw new Error(`Invalid GST rate for "${trimmedName}".`);
  }

  if (!Array.isArray(participantIds) || participantIds.length === 0) {
    throw new Error(`Select at least one participant for "${trimmedName}".`);
  }

  const gstAmountPaise = calculateGstPaise(baseAmountPaise, gstPercentage);
  const totalAmountPaise = baseAmountPaise + gstAmountPaise;

  if (!Number.isSafeInteger(totalAmountPaise) || totalAmountPaise <= 0) {
    throw new Error(`Item total for "${trimmedName}" exceeds safe integer limits.`);
  }

  const normalizedParticipantIds = participantIds.map((id) => String(id).trim());

  const individualShares = Array.isArray(tripParticipantIds)
    ? calculateSubsetSplit(totalAmountPaise, normalizedParticipantIds, tripParticipantIds)
    : calculateEqualSplit(totalAmountPaise, normalizedParticipantIds);

  const shareSum = individualShares.reduce((sum, share) => sum + share.amountPaise, 0);
  if (shareSum !== totalAmountPaise) {
    throw new Error(`Share sum mismatch for "${trimmedName}".`);
  }

  return {
    itemName: trimmedName,
    baseAmountPaise,
    gstPercentage,
    gstAmountPaise,
    totalAmountPaise,
    participantIds: normalizedParticipantIds,
    individualShares,
  };
}

/**
 * Calculate complete itemized restaurant bill totals and aggregate each participant's
 * cumulative share across all items in integer paise.
 */
export function calculateItemizedBill({ items, participants }) {
  if (!Array.isArray(participants) || participants.length === 0) {
    throw new Error('Trip must have at least one participant to split an itemized bill.');
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Add at least one item to the restaurant bill.');
  }

  const seenTripParticipants = new Set();
  const tripParticipantIds = [];
  const participantTotalById = new Map();
  const participantNameById = new Map();

  for (const participant of participants) {
    const id = participant?._id ? String(participant._id).trim() : '';
    const name = typeof participant?.name === 'string' ? participant.name.trim() : '';
    if (!id || !name) {
      throw new Error('Every trip participant must have a valid ID and name.');
    }
    if (seenTripParticipants.has(id)) {
      throw new Error('Duplicate trip participant IDs are not allowed.');
    }
    seenTripParticipants.add(id);
    tripParticipantIds.push(id);
    participantTotalById.set(id, 0);
    participantNameById.set(id, name);
  }

  const consumedParticipantIds = new Set();
  const calculatedItems = [];
  let baseTotalPaise = 0;
  let gstTotalPaise = 0;
  let totalAmountPaise = 0;

  for (const rawItem of items) {
    const calculated = calculateItemBreakdown({
      itemName: rawItem?.itemName,
      baseAmountPaise: rawItem?.baseAmountPaise,
      gstPercentage: rawItem?.gstPercentage,
      participantIds: rawItem?.participantIds,
      tripParticipantIds,
    });

    const nextBase = baseTotalPaise + calculated.baseAmountPaise;
    const nextGst = gstTotalPaise + calculated.gstAmountPaise;
    const nextTotal = totalAmountPaise + calculated.totalAmountPaise;

    if (
      !Number.isSafeInteger(nextBase) ||
      !Number.isSafeInteger(nextGst) ||
      !Number.isSafeInteger(nextTotal)
    ) {
      throw new Error('Combined restaurant bill total exceeds safe integer limits.');
    }

    baseTotalPaise = nextBase;
    gstTotalPaise = nextGst;
    totalAmountPaise = nextTotal;

    for (const share of calculated.individualShares) {
      consumedParticipantIds.add(share.participantId);
      const nextParticipantAmount =
        (participantTotalById.get(share.participantId) || 0) + share.amountPaise;
      if (!Number.isSafeInteger(nextParticipantAmount)) {
        throw new Error('Participant itemized total exceeds safe integer limits.');
      }
      participantTotalById.set(share.participantId, nextParticipantAmount);
    }

    calculatedItems.push(calculated);
  }

  const splits = tripParticipantIds
    .filter((id) => consumedParticipantIds.has(id))
    .map((participantId) => ({
      participantId,
      amountPaise: participantTotalById.get(participantId),
    }));

  const participantTotals = tripParticipantIds.map((participantId) => ({
    participantId,
    name: participantNameById.get(participantId),
    amountPaise: participantTotalById.get(participantId),
  }));

  const sumOfSplits = splits.reduce((sum, s) => sum + s.amountPaise, 0);
  const sumOfParticipants = participantTotals.reduce((sum, p) => sum + p.amountPaise, 0);

  if (sumOfSplits !== totalAmountPaise || sumOfParticipants !== totalAmountPaise) {
    throw new Error('Itemized bill consistency check failed: participant shares do not match total.');
  }

  return {
    items: calculatedItems,
    baseTotalPaise,
    gstTotalPaise,
    totalAmountPaise,
    splits,
    participantTotals,
  };
}

/**
 * Validate ItemizedBillForm inputs (bill header + every item row) and return
 * { errors, parsedItems }.
 */
export function validateItemizedBillForm({
  title,
  paidBy,
  expenseDate,
  notes,
  items,
  tripParticipants,
}) {
  const errors = { itemErrors: {} };
  const validParticipantSet = new Set(
    (Array.isArray(tripParticipants) ? tripParticipants : []).map((p) => String(p._id))
  );

  const trimmedTitle = String(title ?? '').trim();
  if (!trimmedTitle) {
    errors.title = 'Restaurant or bill title is required.';
  } else if (trimmedTitle.length < 2) {
    errors.title = 'Title must be at least 2 characters.';
  } else if (trimmedTitle.length > 100) {
    errors.title = 'Title cannot exceed 100 characters.';
  }

  if (!paidBy || !validParticipantSet.has(String(paidBy))) {
    errors.paidBy = 'Please select who paid the bill.';
  }

  if (!expenseDate || !isValidDateInput(expenseDate)) {
    errors.expenseDate = 'Select a valid bill date.';
  }

  if (String(notes ?? '').trim().length > 300) {
    errors.notes = 'Notes cannot exceed 300 characters.';
  }

  if (!Array.isArray(items) || items.length === 0) {
    errors.items = 'Add at least one food item to the bill.';
    return { errors, parsedItems: [] };
  }

  const parsedItems = [];

  for (const item of items) {
    const itemErr = {};
    const trimmedName = String(item.itemName ?? '').trim();

    if (!trimmedName) {
      itemErr.itemName = 'Item name is required.';
    } else if (trimmedName.length > 100) {
      itemErr.itemName = 'Item name cannot exceed 100 characters.';
    }

    const rawPrice = String(item.basePrice ?? '').trim();
    const parsedPricePaise = rupeesToPaise(rawPrice);

    if (!rawPrice) {
      itemErr.basePrice = 'Base price is required.';
    } else if (Number.isNaN(Number(rawPrice))) {
      itemErr.basePrice = 'Enter a valid numeric price.';
    } else if (Number(rawPrice) <= 0) {
      itemErr.basePrice = 'Base price must be greater than zero.';
    } else if (!/^\d+(\.\d{1,2})?$/.test(rawPrice)) {
      itemErr.basePrice = 'Enter a valid price with up to two decimal places.';
    } else if (parsedPricePaise === null) {
      itemErr.basePrice = 'Enter a valid price within supported limits.';
    }

    const gstNum = Number(item.gstPercentage);
    if (!GST_RATES.includes(gstNum)) {
      itemErr.gstPercentage = 'Select a valid GST rate (0%, 5%, 12%, 18%, or 28%).';
    }

    const uniqueSelectedIds = Array.from(
      new Set((Array.isArray(item.participantIds) ? item.participantIds : []).map(String))
    ).filter((id) => validParticipantSet.has(id));

    if (uniqueSelectedIds.length === 0) {
      itemErr.participantIds = 'Select at least one friend who shared this item.';
    }

    if (Object.keys(itemErr).length > 0) {
      errors.itemErrors[item.id] = itemErr;
    } else {
      parsedItems.push({
        id: item.id,
        itemName: trimmedName,
        baseAmountPaise: parsedPricePaise,
        gstPercentage: gstNum,
        participantIds: uniqueSelectedIds,
      });
    }
  }

  return { errors, parsedItems };
}
