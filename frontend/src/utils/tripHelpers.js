const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Convert a stored date string/Date into a UTC calendar-day timestamp (midnight UTC)
 * so date-only comparisons do not shift across timezones.
 */
function toUtcDayTimestamp(dateValue) {
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Calculate trip status ("Upcoming", "Active", or "Completed") by comparing
 * today's local calendar date against the trip's startDate and endDate.
 */
export function getTripStatus(startDate, endDate, referenceDate = new Date()) {
  const startDay = toUtcDayTimestamp(startDate);
  const endDay = toUtcDayTimestamp(endDate);

  if (startDay === null || endDay === null) {
    return 'Upcoming';
  }

  const todayDay = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  if (todayDay < startDay) {
    return 'Upcoming';
  }

  if (todayDay > endDay) {
    return 'Completed';
  }

  return 'Active';
}

/**
 * Calculate inclusive trip duration in days (counting both startDate and endDate).
 */
export function getTripDurationDays(startDate, endDate) {
  const startDay = toUtcDayTimestamp(startDate);
  const endDay = toUtcDayTimestamp(endDate);

  if (startDay === null || endDay === null || endDay < startDay) {
    return null;
  }

  return Math.round((endDay - startDay) / MS_PER_DAY) + 1;
}

/**
 * Format an ISO date using Indian date formatting (e.g. "20 Dec 2026").
 */
export function formatIndianDate(dateValue) {
  if (!dateValue) {
    return '—';
  }

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Format an ISO date using full month names (e.g. "16 December 2026").
 */
export function formatLongIndianDate(dateValue) {
  if (!dateValue) {
    return 'Date unavailable';
  }

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return 'Date unavailable';
  }

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Format an ISO timestamp with date and time for activity/repayment logs.
 */
export function formatIndianDateTime(dateValue) {
  if (!dateValue) {
    return 'Date & time unavailable';
  }

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return 'Date & time unavailable';
  }

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Validate a strict YYYY-MM-DD calendar date string without timezone or month rollover bugs.
 */
export function isValidDateInput(dateString) {
  if (typeof dateString !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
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
 * Derive 1-2 uppercase initials from a participant's name.
 */
export function getParticipantInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
