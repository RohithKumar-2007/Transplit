import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import AddExpenseForm from '../components/AddExpenseForm';
import ParticipantsManager from '../components/ParticipantsManager';
import { fetchTripById } from '../utils/api';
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
  const [isManagingFriends, setIsManagingFriends] = useState(false);
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  const [expenseConfirmation, setExpenseConfirmation] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadTrip() {
      try {
        const data = await fetchTripById(tripId, controller.signal);
        setTrip(data);
        setError('');
      } catch (err) {
        if (err.name === 'AbortError') {
          return;
        }
        setError(err.message || 'Unable to load trip details.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadTrip();
    return () => controller.abort();
  }, [tripId]);

  const handleRetry = async () => {
    setLoading(true);
    setError('');

    try {
      const data = await fetchTripById(tripId);
      setTrip(data);
    } catch (err) {
      setError(err.message || 'Unable to load trip details.');
    } finally {
      setLoading(false);
    }
  };

  const handleParticipantsUpdated = (updatedTripId, updatedParticipants) => {
    setTrip((prevTrip) =>
      prevTrip && prevTrip._id === updatedTripId
        ? { ...prevTrip, participants: updatedParticipants }
        : prevTrip
    );
  };

  const handleExpensePrepared = (preparedExpense) => {
    setIsAddingExpense(false);
    setExpenseConfirmation(
      `Expense "${preparedExpense.title}" (₹${preparedExpense.amount.toFixed(2)} / ${preparedExpense.amountPaise} paise) validated and ready.`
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
              <button type="button" className="btn-secondary" onClick={handleRetry}>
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

      {/* Trip Expenses Placeholder Section */}
      <section className="details-section" aria-labelledby="trip-expenses-heading">
        <div className="details-section-header">
          <div className="details-section-title-group">
            <h3 id="trip-expenses-heading" className="section-title">Trip Expenses</h3>
            <span className="details-count-badge">₹ INR</span>
          </div>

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

        <div className="expenses-placeholder">
          <div className="expenses-placeholder-icon" aria-hidden="true">₹</div>
          <p className="state-title">No expenses recorded yet.</p>
          <p className="state-description">
            Your shared trip expenses will appear here.
          </p>
        </div>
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
          onExpensePrepared={handleExpensePrepared}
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
