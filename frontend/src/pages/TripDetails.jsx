import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AddExpenseForm from '../components/AddExpenseForm';
import BalanceDashboard from '../components/BalanceDashboard';
import ExpenseHistory from '../components/ExpenseHistory';
import ParticipantsManager from '../components/ParticipantsManager';
import { fetchTripById, getTripExpenses, getTripRepayments } from '../utils/api';
import { formatCurrency } from '../utils/currencyUtils';
import { getParticipantInitials } from '../utils/tripHelpers';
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

  const [activeTab, setActiveTab] = useState('expenses');
  const [isManagingFriends, setIsManagingFriends] = useState(false);
  const [isAddingExpense, setIsAddingExpense] = useState(false);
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
    setExpenses((prev) =>
      [savedExpense, ...prev].sort((a, b) => {
        const dateDiff = new Date(b.expenseDate) - new Date(a.expenseDate);
        if (dateDiff !== 0) return dateDiff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      })
    );
    setExpensesError('');
    setExpenseConfirmation('Expense added successfully!');
  };

  if (loading) {
    return (
      <div className="trip-details">
        <div className="trip-details-nav">
          <Link to="/" className="back-link">← Back to My Trips</Link>
        </div>

        <div className="state-card" role="status" aria-live="polite">
          <div className="loading-spinner" aria-hidden="true" />
          <p className="state-title">Loading trip...</p>
        </div>
      </div>
    );
  }

  if (error || !trip) {
    const isInvalidOrMissing = error === 'Invalid trip ID' || error === 'Trip not found';

    return (
      <div className="trip-details">
        <div className="trip-details-nav">
          <Link to="/" className="back-link">← Back to My Trips</Link>
        </div>

        <div className="state-card state-card--error" role="alert">
          <p className="state-title">
            {error === 'Invalid trip ID'
              ? 'Invalid Trip ID'
              : error === 'Trip not found'
                ? 'Trip Not Found'
                : 'Unable to load trip'}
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
              Back to My Trips
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const participants = Array.isArray(trip.participants) ? trip.participants : [];
  const trimmedDestination =
    typeof trip.destination === 'string' ? trip.destination.trim() : '';
  const totalSpentPaise = expenses.reduce(
    (sum, item) => sum + (Number.isSafeInteger(item?.amountPaise) ? item.amountPaise : 0),
    0
  );
  const participantCountLabel =
    participants.length === 1 ? '1 friend' : `${participants.length} friends`;
  const expenseCountLabel =
    expenses.length === 1 ? '1 expense' : `${expenses.length} expenses`;

  return (
    <div className="trip-details">
      <div className="trip-details-nav">
        <Link to="/" className="back-link">← Back to My Trips</Link>
      </div>

      {/* Trip Header & Primary Actions */}
      <section className="trip-header-card" aria-labelledby="trip-title">
        <div className="trip-header-top">
          <div className="trip-header-info">
            <h1 id="trip-title" className="trip-header-title">{trip.name}</h1>
            <div className="trip-header-meta">
              {trimmedDestination && (
                <>
                  <span className="trip-header-destination">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    {trimmedDestination}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{participantCountLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{expenseCountLabel}</span>
              {!expensesLoading && !expensesError && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Total: <strong>{formatCurrency(totalSpentPaise)}</strong></span>
                </>
              )}
            </div>
          </div>

          <div className="trip-header-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setExpenseConfirmation('');
                setIsAddingExpense(true);
              }}
            >
              + Add Expense
            </button>
            <button
              type="button"
              className="btn-secondary-outline"
              onClick={() => setActiveTab(activeTab === 'balances' ? 'expenses' : 'balances')}
            >
              {activeTab === 'balances' ? 'View Expenses' : 'View Balances'}
            </button>
          </div>
        </div>

        {/* Compact Participants Row */}
        <div className="trip-friends-bar" aria-label="Trip participants">
          <div className="trip-friends-list">
            <span className="trip-friends-label">Friends:</span>
            {participants.length === 0 ? (
              <span className="trip-friends-empty">No friends added yet</span>
            ) : (
              participants.map((participant) => (
                <span key={participant._id} className="friend-pill">
                  <span className="participant-avatar participant-avatar--sm" aria-hidden="true">
                    {getParticipantInitials(participant.name)}
                  </span>
                  <span>{participant.name}</span>
                </span>
              ))
            )}
          </div>

          <div className="trip-friends-actions">
            <button
              type="button"
              className="btn-friend-manage"
              onClick={() => setIsManagingFriends(true)}
            >
              {participants.length === 0 ? '+ Add Friend' : 'Add / Remove Friends'}
            </button>
          </div>
        </div>
      </section>

      {/* Primary Two-Tab Navigation: Expenses | Balances */}
      <div className="trip-tabs" role="tablist" aria-label="Trip sections">
        <button
          type="button"
          role="tab"
          id="tab-expenses"
          aria-selected={activeTab === 'expenses'}
          aria-controls="panel-expenses"
          className={`trip-tab-btn ${activeTab === 'expenses' ? 'trip-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('expenses')}
        >
          Expenses
          {!expensesLoading && !expensesError && (
            <span className="trip-tab-count">{expenses.length}</span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          id="tab-balances"
          aria-selected={activeTab === 'balances'}
          aria-controls="panel-balances"
          className={`trip-tab-btn ${activeTab === 'balances' ? 'trip-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('balances')}
        >
          Balances
        </button>
      </div>

      {/* Expenses Tab Panel */}
      {activeTab === 'expenses' && (
        <section
          id="panel-expenses"
          role="tabpanel"
          aria-labelledby="tab-expenses"
          className="details-section"
        >
          <div className="details-section-header">
            <h2 className="section-title">Expenses</h2>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setExpenseConfirmation('');
                setIsAddingExpense(true);
              }}
            >
              + Add Expense
            </button>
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
      )}

      {/* Balances Tab Panel */}
      {activeTab === 'balances' && (
        <section
          id="panel-balances"
          role="tabpanel"
          aria-labelledby="tab-balances"
          className="details-section"
        >
          <div className="details-section-header">
            <h2 className="section-title">Balances</h2>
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
      )}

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
    </div>
  );
}

function TripDetails() {
  const { id } = useParams();
  return <TripDetailsContent key={id} tripId={id} />;
}

export default TripDetails;
