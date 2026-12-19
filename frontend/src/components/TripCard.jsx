import { Link } from 'react-router-dom';
import { formatCurrency } from '../utils/currencyUtils';

function TripCard({ id, name, destination = '', participants = [], totalExpensesPaise = 0 }) {
  const trimmedDestination = typeof destination === 'string' ? destination.trim() : '';
  const participantCount = Array.isArray(participants) ? participants.length : 0;
  const participantLabel =
    participantCount === 1 ? '1 participant' : `${participantCount} participants`;
  const safeTotalPaise =
    Number.isSafeInteger(totalExpensesPaise) && totalExpensesPaise >= 0
      ? totalExpensesPaise
      : 0;

  return (
    <article className="trip-card">
      <div className="trip-card-body">
        <div className="trip-card-header">
          <h2 className="trip-card-title">
            <Link to={`/trips/${id}`} className="trip-card-title-link">
              {name}
            </Link>
          </h2>

          {trimmedDestination && (
            <p className="trip-card-destination">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <span>{trimmedDestination}</span>
            </p>
          )}
        </div>

        <div className="trip-card-stats">
          <div className="trip-card-stat">
            <span className="trip-card-stat-label">Participants</span>
            <span className="trip-card-stat-value">{participantLabel}</span>
          </div>

          <div className="trip-card-stat">
            <span className="trip-card-stat-label">Total expenses</span>
            <span className="trip-card-stat-value">{formatCurrency(safeTotalPaise)}</span>
          </div>
        </div>

        <div className="trip-card-footer">
          <Link to={`/trips/${id}`} className="btn-view-trip">
            View Trip
          </Link>
        </div>
      </div>
    </article>
  );
}

export default TripCard;
