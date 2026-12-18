import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AddExpenseForm from '../components/AddExpenseForm';
import BalanceDashboard from '../components/BalanceDashboard';
import ExpenseHistory from '../components/ExpenseHistory';
import ItemizedBillForm from '../components/ItemizedBillForm';
import ParticipantsManager from '../components/ParticipantsManager';
import { fetchTripById, getTripExpenses, getTripRepayments } from '../utils/api';
import {
  formatIndianDate,
  getParticipantInitials,
  getTripDurationDays,
  getTripStatus,
} from '../utils/tripHelpers';
import '../styles/tripDetails.css';

function TripDetailsContent({ tripId }) {
  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [expenses, setExpenses] = useState([]);
  const [expensesLoading, setExpensesLoading] = useState(true);
  const [expensesError, setExpensesError] = useState('');

  const [repayments, setRepayments] = useState([]);
  const [repaymentsLoading, setRepaymentsLoading] = useState(true);
  const [repaymentsError, setRepaymentsError] = useState('');

  const [isManagingFriends, setIsManagingFriends] = useState(false);
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  const [isAddingItemized, setIsAddingItemized] = useState(false);
  const [expenseConfirmation, setExpenseConfirmation] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadTripAndExpenses() {
      const [tripResult, expensesResult, repaymentsResult] = await Promise.allSettled([
        fetchTripById(tripId, controller.signal),
        getTripExpenses(tripId, controller.signal),
        getTripRepayments(tripId, controller.signal),
      ]);

      if (controller.signal.aborted) {
        return;
      }

      if (tripResult.status === 'fulfilled') {
        setTrip(tripResult.value);
        setError('');
      } else {
        setError(tripResult.reason?.message || 'Unable to load trip details.');
      }
      setLoading(false);

      if (expensesResult.status === 'fulfilled') {
        setExpenses(expensesResult.value);
        setExpensesError('');
      } else {
        setExpensesError('Unable to load expenses. Please try again.');
      }
      setExpensesLoading(false);

      if (repaymentsResult.status === 'fulfilled') {
        setRepayments(repaymentsResult.value);
        setRepaymentsError('');
      } else {
        setRepaymentsError('Unable to load repayment history.');
      }
      setRepaymentsLoading(false);
    }

    loadTripAndExpenses();
    return () => controller.abort();
  }, [tripId]);

  const handleRetryTrip = async () => {
    setLoading(true);
    setError('');
    setExpensesLoading(true);
    setExpensesError('');
    setRepaymentsLoading(true);
    setRepaymentsError('');

    const [tripResult, expensesResult, repaymentsResult] = await Promise.allSettled([
      fetchTripById(tripId),
      getTripExpenses(tripId),
      getTripRepayments(tripId),
    ]);

    if (tripResult.status === 'fulfilled') {
      setTrip(tripResult.value);
    } else {
      setError(tripResult.reason?.message || 'Unable to load trip details.');
    }
    setLoading(false);

    if (expensesResult.status === 'fulfilled') {
      setExpenses(expensesResult.value);
    } else {
      setExpensesError('Unable to load expenses. Please try again.');
    }
    setExpensesLoading(false);

    if (repaymentsResult.status === 'fulfilled') {
      setRepayments(repaymentsResult.value);
    } else {
      setRepaymentsError('Unable to load repayment history.');
    }
    setRepaymentsLoading(false);
  };

  const handleRetryExpenses = async () => {
    setExpensesLoading(true);
    setExpensesError('');

    try {
      const list = await getTripExpenses(tripId);
      setExpenses(list);
    } catch {
      setExpensesError('Unable to load expenses. Please try again.');
    } finally {
      setExpensesLoading(false);
    }
  };

  const handleRetryRepayments = async () => {
    setRepaymentsLoading(true);
    setRepaymentsError('');

    try {
      const list = await getTripRepayments(tripId);
      setRepayments(list);
    } catch {
      setRepaymentsError('Unable to load repayment history.');
    } finally {
      setRepaymentsLoading(false);
    }
  };

  const handleRepaymentRecorded = async (savedRepayment) => {
    setRepayments((prev) => [savedRepayment, ...prev]);
    setRepaymentsError('');
    try {
      const refreshedList = await getTripRepayments(tripId);
      setRepayments(refreshedList);
    } catch {
      // Keep the newly recorded item in state if background sync fails
    }
  };

  const handleParticipantsUpdated = (updatedTripId, updatedParticipants) => {
    setTrip((prevTrip) =>
      prevTrip && prevTrip._id === updatedTripId
        ? { ...prevTrip, participants: updatedParticipants }
        : prevTrip
    );
  };

  const handleExpenseCreated = (savedExpense) => {
    setIsAddingExpense(false);
    setIsAddingItemized(false);
    setExpenses((prev) =>
      [savedExpense, ...prev].sort((a, b) => {
        const dateDiff = new Date(b.expenseDate) - new Date(a.expenseDate);
        if (dateDiff !== 0) return dateDiff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      })
    );
    setExpensesError('');
    setExpenseConfirmation(
      savedExpense?.splitType === 'itemized'
        ? 'Itemized restaurant bill added successfully!'
        : 'Expense added successfully!'
    );
  };

  if (loading) {
    return (
      <div className="trip-details">
        <div className="trip-details-nav">
          <Link to="/" className="back-link">← Back to Dashboard</Link>
        </div>

        <div className="state-card" role="status" aria-live="polite">
          <div className="loading-spinner" aria-hidden="true" />
          <p className="state-title">Loading trip details...</p>
          <p className="state-description">Fetching trip information from the server.</p>
        </div>
      </div>
    );
  }

  if (error || !trip) {
    const isInvalidOrMissing = error === 'Invalid trip ID' || error === 'Trip not found';

    return (
      <div className="trip-details">
        <div className="trip-details-nav">
          <Link to="/" className="back-link">← Back to Dashboard</Link>
        </div>

        <div className="state-card state-card--error" role="alert">
          <p className="state-title">
            {error === 'Invalid trip ID'
              ? 'Invalid Trip ID'
              : error === 'Trip not found'
                ? 'Trip Not Found'
                : 'Unable to load trip details'}
          </p>
          <p className="state-description">
            {error || 'The requested trip could not be loaded.'}
          </p>
          <div className="state-actions">
            {!isInvalidOrMissing && (
              <button type="button" className="btn-secondary" onClick={handleRetryTrip}>
                Retry
              </button>
            )}
            <Link to="/" className="btn-link-primary">
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const participants = Array.isArray(trip.participants) ? trip.participants : [];

  const status = getTripStatus(trip.startDate, trip.endDate);
  const statusClass = `trip-status trip-status--${status.toLowerCase()}`;
  const durationDays = getTripDurationDays(trip.startDate, trip.endDate);
  const durationLabel = durationDays === null
    ? '—'
    : durationDays === 1
      ? '1 day'
      : `${durationDays} days`;
  const participantCountLabel = participants.length === 1
    ? '1 friend'
    : `${participants.length} friends`;
  const expenseCountLabel = expenses.length === 1
    ? '1 expense'
    : `${expenses.length} expenses`;

  return (
    <div className="trip-details">
      <div className="trip-details-nav">
        <Link to="/" className="back-link">← Back to Dashboard</Link>
      </div>

      {/* Trip Overview Section */}
      <section className="trip-overview-card" aria-labelledby="trip-overview-title">
        <div className="trip-overview-header">
          <div className="trip-overview-heading">
            <span className="trip-overview-destination">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              {trip.destination}
            </span>
            <h2 id="trip-overview-title" className="trip-overview-title">{trip.name}</h2>
          </div>

          <span className={statusClass}>{status}</span>
        </div>

        <div className="trip-overview-body">
          {trip.description && (
            <p className="trip-overview-description">{trip.description}</p>
          )}

          <div className="trip-overview-grid">
            <div className="overview-stat">
              <span className="overview-stat-label">Start Date</span>
              <span className="overview-stat-value">{formatIndianDate(trip.startDate)}</span>
            </div>

            <div className="overview-stat">
              <span className="overview-stat-label">End Date</span>
              <span className="overview-stat-value">{formatIndianDate(trip.endDate)}</span>
            </div>

            <div className="overview-stat">
              <span className="overview-stat-label">Duration</span>
              <span className="overview-stat-value">{durationLabel}</span>
            </div>

            <div className="overview-stat">
              <span className="overview-stat-label">Participants</span>
              <span className="overview-stat-value">{participantCountLabel}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Trip Participants Section */}
      <section className="details-section" aria-labelledby="trip-participants-heading">
        <div className="details-section-header">
          <div className="details-section-title-group">
            <h3 id="trip-participants-heading" className="section-title">Trip Participants</h3>
            <span className="details-count-badge">{participantCountLabel}</span>
          </div>

          <button
            type="button"
            className="btn-primary btn-create-trip"
            onClick={() => setIsManagingFriends(true)}
          >
            Manage Friends
          </button>
        </div>

        {participants.length === 0 ? (
          <div className="details-empty-box">
            <p className="state-title">No friends added yet</p>
            <p className="state-description">
              Add travel buddies to this trip so you are ready to split expenses together.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setIsManagingFriends(true)}
            >
              Manage Friends
            </button>
          </div>
        ) : (
          <div className="details-participants-grid">
            {participants.map((participant) => (
              <div key={participant._id} className="details-participant-chip">
                <span className="participant-avatar" aria-hidden="true">
                  {getParticipantInitials(participant.name)}
                </span>
                <span className="participant-name">{participant.name}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Balance Dashboard Section */}
      <section className="details-section" aria-labelledby="trip-balances-heading">
        <div className="details-section-header">
          <div className="details-section-title-group">
            <h3 id="trip-balances-heading" className="section-title">Balance Dashboard</h3>
            {!expensesLoading && !expensesError && expenses.length > 0 && (
              <span className="details-count-badge">{expenseCountLabel}</span>
            )}
          </div>
        </div>

        <BalanceDashboard
          tripId={trip._id}
          participants={participants}
          expenses={expenses}
          repayments={repayments}
          repaymentsLoading={repaymentsLoading}
          repaymentsError={repaymentsError}
          onRetryRepayments={handleRetryRepayments}
          onRepaymentRecorded={handleRepaymentRecorded}
          loading={expensesLoading}
          error={expensesError}
        />
      </section>

      {/* Trip Expenses Section */}
      <section className="details-section" aria-labelledby="trip-expenses-heading">
        <div className="details-section-header">
          <div className="details-section-title-group">
            <h3 id="trip-expenses-heading" className="section-title">Trip Expenses</h3>
            {!expensesLoading && !expensesError && (
              <span className="details-count-badge">{expenseCountLabel}</span>
            )}
          </div>

          <div className="details-header-actions">
            <button
              type="button"
              className="btn-outline-forest"
              onClick={() => {
                setExpenseConfirmation('');
                setIsAddingItemized(true);
              }}
            >
              + Add Restaurant Bill
            </button>
            <button
              type="button"
              className="btn-primary btn-create-trip"
              onClick={() => {
                setExpenseConfirmation('');
                setIsAddingExpense(true);
              }}
            >
              + Add Expense
            </button>
          </div>
        </div>

        {expenseConfirmation && (
          <div className="success-banner" role="status" aria-live="polite">
            <span>{expenseConfirmation}</span>
            <button
              type="button"
              className="success-banner-close"
              onClick={() => setExpenseConfirmation('')}
              aria-label="Dismiss expense notification"
            >
              ×
            </button>
          </div>
        )}

        <ExpenseHistory
          expenses={expenses}
          participants={participants}
          loading={expensesLoading}
          error={expensesError}
          onRetry={handleRetryExpenses}
          onAddExpense={() => {
            setExpenseConfirmation('');
            setIsAddingExpense(true);
          }}
        />
      </section>

      {isManagingFriends && (
        <ParticipantsManager
          key={trip._id}
          trip={trip}
          onClose={() => setIsManagingFriends(false)}
          onParticipantsUpdated={handleParticipantsUpdated}
        />
      )}

      {isAddingExpense && (
        <AddExpenseForm
          key={trip._id}
          trip={trip}
          onClose={() => setIsAddingExpense(false)}
          onExpenseCreated={handleExpenseCreated}
        />
      )}

      {isAddingItemized && (
        <ItemizedBillForm
          key={`itemized-${trip._id}`}
          trip={trip}
          onClose={() => setIsAddingItemized(false)}
          onExpenseCreated={handleExpenseCreated}
        />
      )}
    </div>
  );
}

function TripDetails() {
  const { id } = useParams();
  return <TripDetailsContent key={id} tripId={id} />;
}

export default TripDetails;
