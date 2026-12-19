const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');

let unauthorizedListener = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedListener = typeof handler === 'function' ? handler : null;
}

/**
 * Execute an API request with HTTP-only credentials included and normalize errors.
 */
async function apiRequest(path, { method = 'GET', body, signal, fallbackErrorMessage, skipUnauthorizedEvent = false } = {}) {
  const options = {
    method,
    credentials: 'include',
  };

  if (signal) {
    options.signal = signal;
  }

  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, options);

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Received an invalid response from the backend server.');
  }

  if (response.status === 401 && !skipUnauthorizedEvent && unauthorizedListener) {
    unauthorizedListener();
  }

  if (!response.ok || !payload?.success) {
    const err = new Error(payload?.message || fallbackErrorMessage || 'Request failed.');
    err.status = response.status;
    err.code = payload?.code || '';
    err.requiresRepaymentReset = Boolean(payload?.requiresRepaymentReset);
    err.repaymentCount = Number(payload?.repaymentCount || 0);
    throw err;
  }

  return payload.data;
}

export async function registerUser({ name, email, password, confirmPassword }) {
  const data = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: { name, email, password, confirmPassword },
    fallbackErrorMessage: 'Unable to create your account.',
    skipUnauthorizedEvent: true,
  });
  return data?.user || null;
}

export async function loginUser({ email, password }) {
  const data = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    fallbackErrorMessage: 'Unable to log in.',
    skipUnauthorizedEvent: true,
  });
  return data?.user || null;
}

export async function logoutUser() {
  await apiRequest('/api/auth/logout', {
    method: 'POST',
    fallbackErrorMessage: 'Unable to log out cleanly.',
    skipUnauthorizedEvent: true,
  });
}

export async function fetchCurrentUser(signal) {
  const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
    method: 'GET',
    credentials: 'include',
    signal,
  });

  if (response.status === 401) {
    return null;
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error('Unable to verify your login session.');
  }

  if (!response.ok || !payload?.success) {
    throw new Error(payload?.message || 'Unable to verify your login session.');
  }

  return payload.data?.user || null;
}

export async function fetchTrips(signal) {
  const data = await apiRequest('/api/trips', {
    signal,
    fallbackErrorMessage: 'Unable to load trips from the server.',
  });
  return Array.isArray(data) ? data : [];
}

export async function fetchTripById(tripId, signal) {
  return apiRequest(`/api/trips/${tripId}`, {
    signal,
    fallbackErrorMessage: 'Unable to load trip details.',
  });
}

export async function createTrip(tripData) {
  return apiRequest('/api/trips', {
    method: 'POST',
    body: tripData,
    fallbackErrorMessage: 'Unable to create trip.',
  });
}

export async function addParticipant(tripId, name, isCreator = false) {
  return apiRequest(`/api/trips/${tripId}/participants`, {
    method: 'POST',
    body: isCreator ? { name, isCreator: true } : { name },
    fallbackErrorMessage: 'Unable to add participant.',
  });
}

export async function removeParticipant(tripId, participantId) {
  return apiRequest(`/api/trips/${tripId}/participants/${participantId}`, {
    method: 'DELETE',
    fallbackErrorMessage: 'Unable to remove participant.',
  });
}

export async function createExpense(tripId, expenseData) {
  return apiRequest(`/api/trips/${tripId}/expenses`, {
    method: 'POST',
    body: expenseData,
    fallbackErrorMessage: 'Unable to save expense.',
  });
}

export async function updateExpense(tripId, expenseId, expenseData) {
  return apiRequest(`/api/trips/${tripId}/expenses/${expenseId}`, {
    method: 'PUT',
    body: expenseData,
    fallbackErrorMessage: 'Unable to update expense.',
  });
}

export async function deleteExpense(tripId, expenseId, { resetRepayments = false } = {}) {
  const query = resetRepayments ? '?resetRepayments=true' : '';
  return apiRequest(`/api/trips/${tripId}/expenses/${expenseId}${query}`, {
    method: 'DELETE',
    fallbackErrorMessage: 'Unable to delete expense.',
  });
}

export async function getTripExpenses(tripId, signal) {
  const data = await apiRequest(`/api/trips/${tripId}/expenses`, {
    signal,
    fallbackErrorMessage: 'Unable to load expenses. Please try again.',
  });
  return Array.isArray(data) ? data : [];
}

export async function getTripRepayments(tripId, signal) {
  const data = await apiRequest(`/api/repayments/trip/${tripId}`, {
    signal,
    fallbackErrorMessage: 'Unable to load repayment history.',
  });
  return Array.isArray(data) ? data : [];
}

export async function createRepayment(repaymentData) {
  return apiRequest('/api/repayments', {
    method: 'POST',
    body: repaymentData,
    fallbackErrorMessage: 'Unable to record repayment.',
  });
}
