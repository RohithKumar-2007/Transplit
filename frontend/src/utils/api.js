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
 * Fetch a single trip (including its participants) via GET /api/trips/:id.
 */
export async function fetchTripById(tripId, signal) {
  const response = await fetch(`${API_BASE_URL}/api/trips/${tripId}`, { signal });
  return parseApiResponse(response, 'Unable to load trip participants.');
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

/**
 * Add a participant to an existing trip via POST /api/trips/:id/participants.
 */
export async function addParticipant(tripId, name) {
  const response = await fetch(`${API_BASE_URL}/api/trips/${tripId}/participants`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name }),
  });

  return parseApiResponse(response, 'Unable to add participant.');
}

/**
 * Remove a participant from a trip via DELETE /api/trips/:id/participants/:participantId.
 */
export async function removeParticipant(tripId, participantId) {
  const response = await fetch(
    `${API_BASE_URL}/api/trips/${tripId}/participants/${participantId}`,
    {
      method: 'DELETE',
    }
  );

  return parseApiResponse(response, 'Unable to remove participant.');
}

/**
 * Create a new expense for a trip via POST /api/trips/:tripId/expenses.
 */
export async function createExpense(tripId, expenseData) {
  const response = await fetch(`${API_BASE_URL}/api/trips/${tripId}/expenses`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(expenseData),
  });

  return parseApiResponse(response, 'Unable to save expense.');
}

/**
 * Retrieve all expenses belonging to one trip via GET /api/trips/:tripId/expenses.
 */
export async function getTripExpenses(tripId, signal) {
  const response = await fetch(`${API_BASE_URL}/api/trips/${tripId}/expenses`, { signal });
  const data = await parseApiResponse(response, 'Unable to load expenses. Please try again.');
  return Array.isArray(data) ? data : [];
}

/**
 * Retrieve all recorded repayments for a trip via GET /api/repayments/trip/:tripId.
 */
export async function getTripRepayments(tripId, signal) {
  const response = await fetch(`${API_BASE_URL}/api/repayments/trip/${tripId}`, { signal });
  const data = await parseApiResponse(response, 'Unable to load repayment history.');
  return Array.isArray(data) ? data : [];
}

/**
 * Record a partial or full repayment via POST /api/repayments.
 */
export async function createRepayment(repaymentData) {
  const response = await fetch(`${API_BASE_URL}/api/repayments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(repaymentData),
  });

  return parseApiResponse(response, 'Unable to record repayment.');
}
