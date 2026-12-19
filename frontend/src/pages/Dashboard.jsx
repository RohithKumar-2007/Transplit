import { useEffect, useState } from 'react';
import CreateTripForm from '../components/CreateTripForm';
import TripCard from '../components/TripCard';
import { fetchTrips } from '../utils/api';
import '../styles/dashboard.css';

function Dashboard() {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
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

  const handleTripCreated = async (options = {}) => {
    const { keepModalOpen = false, message = 'Trip created successfully!' } = options;
    if (!keepModalOpen) {
      setIsCreateModalOpen(false);
      setSuccessMessage(message);
    }
    await reloadTrips();
  };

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

      <section className="trips-section" aria-labelledby="your-trips-heading">
        <div className="section-header">
          <div className="section-header-text">
            <h1 id="your-trips-heading" className="dashboard-title">My Trips</h1>
            <p className="dashboard-subtitle">
              Manage your trips and split expenses with friends.
            </p>
          </div>

          <button
            type="button"
            className="btn-primary btn-create-trip"
            onClick={openCreateModal}
          >
            + Create Trip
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
            <p className="state-title">No trips yet</p>
            <p className="state-description">
              Create your first trip to add friends, record shared expenses, and see who owes whom.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={openCreateModal}
            >
              Create your first trip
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
                participants={trip.participants}
                totalExpensesPaise={trip.totalExpensesPaise}
              />
            ))}
          </div>
        )}
      </section>

      <CreateTripForm
        isOpen={isCreateModalOpen}
        isFirstTrip={trips.length === 0}
        onClose={() => setIsCreateModalOpen(false)}
        onTripCreated={handleTripCreated}
      />
    </div>
  );
}

export default Dashboard;
