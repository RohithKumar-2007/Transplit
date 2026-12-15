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
