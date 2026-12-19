import { useMemo } from 'react';
import { formatCurrency } from '../utils/currencyUtils';
import { formatIndianDateTime } from '../utils/tripHelpers';
import '../styles/repayment.css';

function RepaymentHistory({
  repayments = [],
  participants = [],
  loading = false,
  error = '',
  onRetry,
}) {
  const participantNameById = useMemo(
    () => new Map(participants.map((p) => [String(p._id), p.name])),
    [participants]
  );

  const sortedRepayments = useMemo(() => {
    const list = Array.isArray(repayments) ? [...repayments] : [];
    return list.sort((a, b) => {
      const timeA = new Date(a?.paidAt || a?.createdAt || 0).getTime();
      const timeB = new Date(b?.paidAt || b?.createdAt || 0).getTime();
      if (timeB !== timeA) {
        return timeB - timeA;
      }
      const createdA = new Date(a?.createdAt || 0).getTime();
      const createdB = new Date(b?.createdAt || 0).getTime();
      return createdB - createdA;
    });
  }, [repayments]);

  if (loading) {
    return (
      <div className="balance-empty-state" role="status" aria-live="polite">
        <div className="loading-spinner" aria-hidden="true" />
        <p className="state-title">Loading repayment history...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="balance-error-state" role="alert">
        <p className="state-title">Unable to load repayment history.</p>
        <p className="state-description">{error}</p>
        {onRetry && (
          <button type="button" className="btn-secondary" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
    );
  }

  if (sortedRepayments.length === 0) {
    return (
      <div className="balance-empty-state">
        <p className="state-title">No repayments recorded yet.</p>
        <p className="state-description">
          Record a full or partial repayment on any pending settlement above.
        </p>
      </div>
    );
  }

  return (
    <ul className="repayment-history-list">
      {sortedRepayments.map((repayment) => {
        const fromName =
          participantNameById.get(String(repayment.fromParticipantId)) || 'Unknown friend';
        const toName =
          participantNameById.get(String(repayment.toParticipantId)) || 'Unknown friend';
        const dateTimeLabel = formatIndianDateTime(repayment.paidAt || repayment.createdAt);

        return (
          <li key={repayment._id} className="repayment-history-row">
            <div className="repayment-history-top">
              <span className="repayment-history-pair">
                <strong>{fromName}</strong> paid <strong>{toName}</strong>
              </span>
              <span className="repayment-history-amount">
                {formatCurrency(repayment.amountPaise)}
              </span>
            </div>

            <div className="repayment-history-meta">
              <span className="repayment-status-badge repayment-status--paid">Recorded</span>
              <span className="repayment-method-pill">{repayment.paymentMethod}</span>
              <span>{dateTimeLabel}</span>
            </div>

            {repayment.note && (
              <p className="repayment-history-note">Note: {repayment.note}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default RepaymentHistory;
