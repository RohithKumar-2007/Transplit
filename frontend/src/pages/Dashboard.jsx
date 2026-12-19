import { useEffect, useState } from 'react';
import CreateTripForm from '../components/CreateTripForm';
import ParticipantsManager from '../components/ParticipantsManager';
import SummaryCard from '../components/SummaryCard';
import TripCard from '../components/TripCard';
import { fetchTrips } from '../utils/api';
import { formatCurrency } from '../utils/currencyUtils';
import { getTripStatus } from '../utils/tripHelpers';
import '../styles/dashboard.css';

function Dashboard() {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadInitialTrips() {
      try {
        const data = await fetchTrips(controller.signal);
        setTrips(data);
        setError('');
      } catch (err) {
        if (err.name === 'AbortError') {
          return;
        }
        setError(err.message || 'Unable to connect to the Transplit backend.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadInitialTrips();
    return () => controller.abort();
  }, []);

  const reloadTrips = async () => {
    setLoading(true);
    setError('');

    try {
      const data = await fetchTrips();
      setTrips(data);
    } catch (err) {
      setError(err.message || 'Unable to connect to the Transplit backend.');
    } finally {
      setLoading(false);
    }
  };

  const openCreateModal = () => {
    setSuccessMessage('');
    setIsCreateModalOpen(true);
  };

  const handleTripCreated = async () => {
    setIsCreateModalOpen(false);
    setSuccessMessage('Trip created successfully!');
    await reloadTrips();
  };

  const handleParticipantsUpdated = (tripId, updatedParticipants) => {
    setTrips((prevTrips) =>
      prevTrips.map((trip) =>
        trip._id === tripId ? { ...trip, participants: updatedParticipants } : trip
      )
    );
    setSelectedTrip((prevTrip) =>
      prevTrip && prevTrip._id === tripId
        ? { ...prevTrip, participants: updatedParticipants }
        : prevTrip
    );
  };

  const totalTrips = trips.length;
  const activeTrips = trips.filter(
    (trip) => getTripStatus(trip.startDate, trip.endDate) === 'Active'
  ).length;
  const upcomingTrips = trips.filter(
    (trip) => getTripStatus(trip.startDate, trip.endDate) === 'Upcoming'
  ).length;
  const totalExpensesPaise = trips.reduce(
    (sum, trip) =>
      sum + (Number.isSafeInteger(trip.totalExpensesPaise) && trip.totalExpensesPaise >= 0
        ? trip.totalExpensesPaise
        : 0),
    0
  );
  const totalExpenseCount = trips.reduce(
    (sum, trip) =>
      sum + (Number.isSafeInteger(trip.expenseCount) && trip.expenseCount >= 0
        ? trip.expenseCount
        : 0),
    0
  );

  const handleTotalExpensesClick = () => {
    const tripsSection = document.getElementById('your-trips-heading');
    if (tripsSection) {
      tripsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const isSummaryUnavailable = loading || Boolean(error);

  const summaryStats = [
    {
      id: 'total-trips',
      label: 'Total Trips',
      value: isSummaryUnavailable ? '—' : String(totalTrips),
      hint: error ? 'Unavailable until trips load' : 'All trips saved in Transplit',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6z" />
          <path d="M9 3v15" />
          <path d="M15 6v15" />
        </svg>
      ),
    },
    {
      id: 'active-trips',
      label: 'Active Trips',
      value: isSummaryUnavailable ? '—' : String(activeTrips),
      hint: error ? 'Unavailable until trips load' : 'Currently in progress',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>
      ),
    },
    {
      id: 'upcoming-trips',
      label: 'Upcoming Trips',
      value: isSummaryUnavailable ? '—' : String(upcomingTrips),
      hint: error ? 'Unavailable until trips load' : 'Scheduled ahead',
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      ),
    },
    {
      id: 'total-expenses',
      label: 'Total Expenses',
      value: isSummaryUnavailable ? '—' : formatCurrency(totalExpensesPaise),
      hint: loading
        ? 'Calculating saved expenses'
        : error
          ? 'Unable to load saved expenses'
          : totalTrips === 0
            ? 'Across 0 trips'
            : totalExpenseCount === 1
              ? 'Across 1 saved expense (click to view trips)'
              : `Across ${totalExpenseCount} saved expenses (click to view trips)`,
      onClick: !isSummaryUnavailable && totalTrips > 0 ? handleTotalExpensesClick : undefined,
      actionLabel: 'Scroll to Your Trips to inspect trip expenses',
      icon: (
        <span className="currency-glyph" aria-hidden="true">₹</span>
      ),
    },
  ];

  const formattedError = error ? `${error.replace(/\.$/, '')}.` : '';

  return (
    <div className="dashboard">
      {successMessage && (
        <div className="success-banner" role="status" aria-live="polite">
          <span>{successMessage}</span>
          <button
            type="button"
            className="success-banner-close"
            onClick={() => setSuccessMessage('')}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}

      <section className="summary-grid" aria-label="Dashboard overview">
        {summaryStats.map((stat) => (
          <SummaryCard
            key={stat.id}
            label={stat.label}
            value={stat.value}
            hint={stat.hint}
            icon={stat.icon}
            onClick={stat.onClick}
            actionLabel={stat.actionLabel}
          />
        ))}
      </section>

      <section className="trips-section" aria-labelledby="your-trips-heading">
        <div className="section-header">
          <div className="section-header-left">
            <h2 id="your-trips-heading" className="section-title">Your Trips</h2>
            {!loading && !error && (
              <span className="section-caption">
                {totalTrips === 1 ? '1 trip loaded' : `${totalTrips} trips loaded`}
              </span>
            )}
          </div>

          <button
            type="button"
            className="btn-primary btn-create-trip"
            onClick={openCreateModal}
          >
            + Create New Trip
          </button>
        </div>

        {loading && (
          <div className="state-card" role="status" aria-live="polite">
            <div className="loading-spinner" aria-hidden="true" />
            <p className="state-title">Loading trips...</p>
            <p className="state-description">Fetching your saved group trips from the server.</p>
          </div>
        )}

        {!loading && error && (
          <div className="state-card state-card--error" role="alert">
            <p className="state-title">Unable to load trips</p>
            <p className="state-description">
              {formattedError} Please make sure the backend server is running.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={reloadTrips}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && trips.length === 0 && (
          <div className="state-card">
            <p className="state-title">No trips yet. Your next adventure starts here!</p>
            <p className="state-description">
              Create your first group trip to start organizing travelers and shared expenses.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={openCreateModal}
            >
              Create Trip
            </button>
          </div>
        )}

        {!loading && !error && trips.length > 0 && (
          <div className="trips-grid">
            {trips.map((trip) => (
              <TripCard
                key={trip._id}
                id={trip._id}
                name={trip.name}
                destination={trip.destination}
                startDate={trip.startDate}
                endDate={trip.endDate}
                participants={trip.participants}
                onManageFriends={() => setSelectedTrip(trip)}
              />
            ))}
          </div>
        )}
      </section>

      <CreateTripForm
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onTripCreated={handleTripCreated}
      />

      {selectedTrip && (
        <ParticipantsManager
          key={selectedTrip._id}
          trip={selectedTrip}
          onClose={() => setSelectedTrip(null)}
          onParticipantsUpdated={handleParticipantsUpdated}
        />
      )}
    </div>
  );
}

export default Dashboard;
