import { Link } from 'react-router-dom';
import { formatIndianDate, getTripStatus } from '../utils/tripHelpers';

function TripCard({ id, name, destination, startDate, endDate, participants = [], onManageFriends }) {
  const status = getTripStatus(startDate, endDate);
  const statusClass = `trip-status trip-status--${status.toLowerCase()}`;
  const participantCount = Array.isArray(participants) ? participants.length : 0;
  const participantLabel = participantCount === 1 ? '1 participant' : `${participantCount} participants`;

  return (
    <article className="trip-card">
      <div className="trip-card-banner">
        <Link to={`/trips/${id}`} className="trip-card-destination-link">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
          <span>{destination}</span>
        </Link>
        <span className={statusClass}>{status}</span>
      </div>

      <div className="trip-card-body">
        <h3 className="trip-card-title">
          <Link to={`/trips/${id}`} className="trip-card-title-link">
            {name}
          </Link>
        </h3>

        <div className="trip-meta-list">
          <div className="trip-meta-item">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>Start: {formatIndianDate(startDate)}</span>
          </div>

          <div className="trip-meta-item">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            <span>End: {formatIndianDate(endDate)}</span>
          </div>

          <div className="trip-meta-item">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            <span>{participantLabel}</span>
          </div>
        </div>

        <div className="trip-card-footer">
          <Link to={`/trips/${id}`} className="btn-view-details">
            View Details
          </Link>
          <button
            type="button"
            className="btn-manage-friends"
            onClick={onManageFriends}
          >
            Manage Friends
          </button>
        </div>
      </div>
    </article>
  );
}

export default TripCard;
