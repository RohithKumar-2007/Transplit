import { formatLongIndianDate } from './tripHelpers.js';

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

/**
 * Extract a timezone-safe UTC calendar key (YYYY-MM-DD) for grouping expenses by date.
 */
export function getUtcDateKey(dateValue) {
  if (!dateValue) {
    return 'unknown';
  }
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return 'unknown';
  }
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getComparableDateTimestamp(dateValue) {
  if (!dateValue) {
    return null;
  }
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Filter expenses by search query (title, category, payer name) and category,
 * then return a sorted copy without mutating the original array.
 */
export function filterAndSortExpenses(
  expenses,
  { searchQuery = '', categoryFilter = 'All Categories', sortOrder = 'newest', participantNameById }
) {
  const list = Array.isArray(expenses) ? expenses : [];
  const trimmedQuery = searchQuery.trim().toLowerCase();

  const filtered = list.filter((expense) => {
    if (categoryFilter !== 'All Categories' && expense.category !== categoryFilter) {
      return false;
    }

    if (!trimmedQuery) {
      return true;
    }

    const titleText = String(expense.title || '').toLowerCase();
    const categoryText = String(expense.category || '').toLowerCase();
    const payerName = participantNameById?.get(expense.paidBy) || '';
    const payerText = payerName.toLowerCase();

    return (
      titleText.includes(trimmedQuery) ||
      categoryText.includes(trimmedQuery) ||
      payerText.includes(trimmedQuery)
    );
  });

  return [...filtered].sort((a, b) => {
    const timeA = getComparableDateTimestamp(a.expenseDate);
    const timeB = getComparableDateTimestamp(b.expenseDate);

    if (timeA === null && timeB === null) return 0;
    if (timeA === null) return 1;
    if (timeB === null) return -1;

    if (timeA !== timeB) {
      return sortOrder === 'oldest' ? timeA - timeB : timeB - timeA;
    }

    const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return sortOrder === 'oldest' ? createdA - createdB : createdB - createdA;
  });
}

/**
 * Group an already-sorted expense array by UTC calendar date while preserving order.
 */
export function groupExpensesByDate(sortedExpenses) {
  const groups = new Map();

  for (const expense of sortedExpenses) {
    const dateKey = getUtcDateKey(expense.expenseDate);
    if (!groups.has(dateKey)) {
      groups.set(dateKey, {
        dateKey,
        dateLabel:
          dateKey === 'unknown'
            ? 'Date unavailable'
            : formatLongIndianDate(expense.expenseDate),
        items: [],
      });
    }
    groups.get(dateKey).items.push(expense);
  }

  return Array.from(groups.values());
}
