const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

/**
 * Parse a JSON response from the backend and throw a readable error on failure.
 */
async function parseApiResponse(response, fallbackErrorMessage) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Received an invalid response from the backend server.');
  }

  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || fallbackErrorMessage);
  }

  return payload.data;
}

/**
 * Fetch all trips from the Express backend GET /api/trips endpoint.
 */
export async function fetchTrips(signal) {
  const response = await fetch(`${API_BASE_URL}/api/trips`, { signal });
  const data = await parseApiResponse(response, 'Unable to load trips from the server.');
  return Array.isArray(data) ? data : [];
}

/**
 * Create a new trip via POST /api/trips and return the saved trip document.
 */
export async function createTrip(tripData) {
  const response = await fetch(`${API_BASE_URL}/api/trips`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(tripData),
  });

  return parseApiResponse(response, 'Unable to create trip.');
}
