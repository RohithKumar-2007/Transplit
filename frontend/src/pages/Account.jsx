import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/authContextInstance';
import { getParticipantInitials } from '../utils/tripHelpers';
import '../styles/auth.css';

function Account() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (isLoggingOut) {
      return;
    }
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="account-page">
      <div className="trip-details-nav">
        <Link to="/" className="back-link">← Back to My Trips</Link>
      </div>

      <section className="account-card" aria-labelledby="account-heading">
        <div className="account-identity">
          <span className="account-avatar-lg" aria-hidden="true">
            {getParticipantInitials(user?.name)}
          </span>
          <div>
            <h1 id="account-heading" className="account-name">Account</h1>
            <p className="dashboard-subtitle">Your signed-in Transplit account.</p>
          </div>
        </div>

        <div className="account-details-list">
          <div className="account-detail-row">
            <span className="account-detail-label">Full name</span>
            <span className="account-detail-value">{user?.name}</span>
          </div>

          <div className="account-detail-row">
            <span className="account-detail-label">Email address</span>
            <span className="account-detail-value">{user?.email}</span>
          </div>
        </div>

        <div className="account-actions">
          <button
            type="button"
            className="btn-logout-danger"
            onClick={handleLogout}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? 'Logging out...' : 'Log out'}
          </button>
        </div>
      </section>
    </div>
  );
}

export default Account;
