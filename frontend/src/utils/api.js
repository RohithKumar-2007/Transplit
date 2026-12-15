const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

/**
 * Fetch all trips from the Express backend GET /api/trips endpoint.
 */
export async function fetchTrips(signal) {
  const response = await fetch(`${API_BASE_URL}/api/trips`, { signal });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Received an invalid response from the backend server.');
  }

  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || 'Unable to load trips from the server.');
  }

  return Array.isArray(payload.data) ? payload.data : [];
}
