const INR_CURRENCY_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Validate that an amount is a safe integer in paise (non-negative by default).
 * Throws a clear Error on non-numeric, floating-point, unsafe, or out-of-range values.
 */
export function validatePaise(paise, { allowZero = true, label = 'Amount' } = {}) {
  const signLabel = allowZero ? 'non-negative' : 'positive';

  if (typeof paise !== 'number' || Number.isNaN(paise) || !Number.isInteger(paise)) {
    throw new Error(`${label} must be a ${signLabel} safe integer in paise.`);
  }

  if (!Number.isSafeInteger(paise)) {
    throw new Error(`${label} must be a ${signLabel} safe integer within safe integer limits.`);
  }

  if (paise < 0 || (!allowZero && paise === 0)) {
    throw new Error(`${label} must be a ${signLabel} safe integer in paise.`);
  }

  return paise;
}

/**
 * Convert a rupee string or finite number (up to 2 decimal places) into exact integer paise
 * using decimal-string parsing to prevent floating-point multiplication errors.
 * Returns null if the input is empty, non-numeric, negative, exceeds 2 decimals, or overflows safe integers.
 */
export function rupeesToPaise(value, { allowZero = false } = {}) {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return null;
  }

  if (typeof value === 'number' && !Number.isFinite(value)) {
    return null;
  }

  const raw = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    return null;
  }

  const [rupeesPart, paisePart = ''] = raw.split('.');
  const paddedPaise = paisePart.padEnd(2, '0');
  const wholeRupees = Number(rupeesPart);
  const fractionalPaise = Number(paddedPaise);

  if (!Number.isSafeInteger(wholeRupees) || !Number.isSafeInteger(fractionalPaise)) {
    return null;
  }

  const paise = wholeRupees * 100 + fractionalPaise;

  if (!Number.isSafeInteger(paise)) {
    return null;
  }

  if (!allowZero && paise <= 0) {
    return null;
  }

  return paise;
}

/**
 * Convert an integer paise value into a rupee number for display/presentation only.
 * Never use the returned floating-point number for financial calculations.
 */
export function paiseToRupees(paise) {
  if (typeof paise !== 'number' || Number.isNaN(paise) || !Number.isInteger(paise)) {
    throw new Error('Paise amount must be an integer.');
  }

  if (!Number.isSafeInteger(paise)) {
    throw new Error('Paise amount must be a safe integer.');
  }

  return paise / 100;
}

/**
 * Format an integer paise amount into Indian Rupee currency format (e.g., ₹1,000.00).
 * Validates safe integer input and always renders exactly two decimal places.
 */
export function formatCurrency(paise) {
  const rupeesForDisplay = paiseToRupees(paise);
  return INR_CURRENCY_FORMATTER.format(rupeesForDisplay);
}
