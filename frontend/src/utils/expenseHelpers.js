export const EXPENSE_CATEGORIES = [
  'Food',
  'Travel',
  'Stay',
  'Shopping',
  'Activities',
  'Other',
];

export const SPLIT_TYPES = ['equal', 'subset'];

/**
 * Convert a rupee string/number (up to 2 decimal places) to exact integer paise
 * without floating-point rounding errors. Returns null if invalid or <= 0.
 */
export function rupeesToPaise(value) {
  const raw = String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return null;
  }

  const [rupeesPart, paisePart = ''] = raw.split('.');
  const paddedPaise = paisePart.padEnd(2, '0');
  const paise = Number(rupeesPart) * 100 + Number(paddedPaise);

  if (!Number.isSafeInteger(paise) || paise <= 0) {
    return null;
  }

  return paise;
}

/**
 * Get today's local calendar date formatted as YYYY-MM-DD for date inputs.
 */
export function getTodayDateInputValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isValidDateInput(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    return false;
  }
  const [year, month, day] = dateString.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Validate Add Expense form fields according to all frontend rules.
 */
export function validateExpenseForm({
  title,
  amount,
  category,
  expenseDate,
  paidBy,
  splitType,
  selectedParticipantIds,
  notes,
  tripParticipants,
}) {
  const errors = {};
  const validParticipantIds = new Set(
    (Array.isArray(tripParticipants) ? tripParticipants : []).map((p) => p._id)
  );

  const trimmedTitle = String(title ?? '').trim();
  if (!trimmedTitle) {
    errors.title = 'Expense title is required.';
  } else if (trimmedTitle.length < 2) {
    errors.title = 'Expense title must be at least 2 characters.';
  } else if (trimmedTitle.length > 100) {
    errors.title = 'Expense title cannot exceed 100 characters.';
  }

  const rawAmount = String(amount ?? '').trim();
  if (!rawAmount) {
    errors.amount = 'Amount is required.';
  } else if (Number.isNaN(Number(rawAmount))) {
    errors.amount = 'Enter a valid amount.';
  } else if (Number(rawAmount) <= 0) {
    errors.amount = 'Amount must be greater than zero.';
  } else if (!/^\d+(\.\d{1,2})?$/.test(rawAmount)) {
    errors.amount = 'Amount can have at most two decimal places.';
  } else if (rupeesToPaise(rawAmount) === null) {
    errors.amount = 'Enter a valid positive amount.';
  }

  if (!EXPENSE_CATEGORIES.includes(category)) {
    errors.category = 'Select a valid expense category.';
  }

  if (!expenseDate) {
    errors.expenseDate = 'Expense date is required.';
  } else if (!isValidDateInput(expenseDate)) {
    errors.expenseDate = 'Select a valid expense date.';
  }

  if (!paidBy || !validParticipantIds.has(paidBy)) {
    errors.paidBy = 'Please select who paid for this expense.';
  }

  if (!SPLIT_TYPES.includes(splitType)) {
    errors.splitType = 'Select either Equal Split or Subset Split.';
  }

  const uniqueSelected = Array.from(new Set(selectedParticipantIds || []));
  const allBelongToTrip = uniqueSelected.every((id) => validParticipantIds.has(id));

  if (uniqueSelected.length === 0) {
    errors.participants = 'Select at least one participant to share this expense.';
  } else if (!allBelongToTrip || uniqueSelected.length !== (selectedParticipantIds || []).length) {
    errors.participants = 'Selected participants must be unique members of this trip.';
  }

  if (String(notes ?? '').trim().length > 300) {
    errors.notes = 'Notes cannot exceed 300 characters.';
  }

  return errors;
}
