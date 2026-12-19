import { useMemo, useState } from 'react';
import {
  calculateNetBalances,
  calculateSettlementPlan,
  calculateTotalPaid,
  calculateTotalShares,
  verifyNetBalancesConsistency,
  verifySettlementsResult,
} from '../utils/balanceCalculations';
import { formatCurrency, validatePaise } from '../utils/currencyUtils';
import { buildSettlementTrackers } from '../utils/repaymentCalculations';
import { getParticipantInitials } from '../utils/tripHelpers';
import RepaymentForm from './RepaymentForm';
import RepaymentHistory from './RepaymentHistory';
import '../styles/balanceDashboard.css';
import '../styles/repayment.css';

const STATUS_META = {
  gets_back: {
    label: 'Gets back',
    badgeClass: 'balance-status--gets-back',
    valueClass: 'balance-metric-value--positive',
  },
  owes: {
    label: 'Owes',
    badgeClass: 'balance-status--owes',
    valueClass: 'balance-metric-value--negative',
  },
  settled: {
    label: 'Settled',
    badgeClass: 'balance-status--settled',
    valueClass: 'balance-metric-value--settled',
  },
};

const REPAYMENT_STATUS_META = {
  pending: {
    label: 'Pending',
    badgeClass: 'repayment-status--pending',
  },
  partially_paid: {
    label: 'Partially Paid',
    badgeClass: 'repayment-status--partially-paid',
  },
  paid: {
    label: 'Paid',
    badgeClass: 'repayment-status--paid',
  },
};

function formatSignedNetBalance(netBalancePaise) {
  const formatted = formatCurrency(netBalancePaise);
  return netBalancePaise > 0 ? `+${formatted}` : formatted;
}

function BalanceDashboard({
  participants = [],
  expenses = [],
  repayments = [],
  repaymentsLoading = false,
  repaymentsError = '',
  onRetryRepayments,
  onRepaymentRecorded,
  tripId = null,
  loading = false,
  error = '',
}) {
  const [repaymentModalOpen, setRepaymentModalOpen] = useState(false);
  const [selectedPair, setSelectedPair] = useState(null);
  const [repaymentConfirmation, setRepaymentConfirmation] = useState('');

  const dashboardState = useMemo(() => {
    if (loading || error) {
      return { status: 'idle' };
    }

    if (!Array.isArray(expenses) || expenses.length === 0) {
      return { status: 'empty' };
    }

    try {
      const paidTotals = calculateTotalPaid(participants, expenses, tripId);
      const shareTotals = calculateTotalShares(participants, expenses, tripId);
      const netBalances = calculateNetBalances(participants, expenses, tripId);
      const settlementPlan = calculateSettlementPlan(netBalances);
      const { settlements, strategy: settlementStrategy, exactParticipantLimit } = settlementPlan;

      let totalExpenditurePaise = 0;
      for (const expense of expenses) {
        validatePaise(expense?.amountPaise, { allowZero: false, label: 'Expense amount' });
        const nextTotal = totalExpenditurePaise + expense.amountPaise;
        if (!Number.isSafeInteger(nextTotal)) {
          throw new Error('Combined expenditure exceeds safe integer limits.');
        }
        totalExpenditurePaise = nextTotal;
      }

      const { sumOfTotalPaid, sumOfTotalShares, sumOfNetBalances } =
        verifyNetBalancesConsistency(netBalances);
      const { totalOutgoingPaise } = verifySettlementsResult(netBalances, settlements);

      const sumPaidCheck = paidTotals.reduce((sum, entry) => sum + entry.totalPaidPaise, 0);
      const sumShareCheck = shareTotals.reduce((sum, entry) => sum + entry.totalSharePaise, 0);

      if (
        sumPaidCheck !== totalExpenditurePaise ||
        sumShareCheck !== totalExpenditurePaise ||
        sumOfTotalPaid !== totalExpenditurePaise ||
        sumOfTotalShares !== totalExpenditurePaise ||
        sumOfNetBalances !== 0
      ) {
        throw new Error('Trip balance totals failed consistency verification.');
      }

      const repaymentTracking =
        repaymentsLoading || repaymentsError
          ? {
              trackers: [],
              totalOriginalPaise: totalOutgoingPaise,
              totalRepaidPaise: 0,
              totalRemainingPaise: totalOutgoingPaise,
              pendingCount: settlements.length,
              allCompleted: false,
            }
          : buildSettlementTrackers(
              settlements,
              Array.isArray(repayments) ? repayments : [],
              tripId
            );

      return {
        status: 'ready',
        totalExpenditurePaise,
        netBalances,
        settlements,
        settlementStrategy,
        exactParticipantLimit,
        repaymentTracking,
      };
    } catch {
      return { status: 'invalid' };
    }
  }, [participants, expenses, repayments, repaymentsLoading, repaymentsError, tripId, loading, error]);

  const handleOpenRepaymentModal = (pair = null) => {
    setRepaymentConfirmation('');
    setSelectedPair(pair);
    setRepaymentModalOpen(true);
  };

  const handleRepaymentSuccess = async (savedRepayment) => {
    setRepaymentModalOpen(false);
    setSelectedPair(null);
    if (onRepaymentRecorded) {
      await onRepaymentRecorded(savedRepayment);
    }
    setRepaymentConfirmation('Repayment recorded in Transplit!');
  };

  if (loading) {
    return (
      <div className="balance-empty-state" role="status" aria-live="polite">
        <div className="loading-spinner" aria-hidden="true" />
        <p className="state-title">Calculating balances...</p>
      </div>
    );
  }

  if (error || dashboardState.status === 'invalid') {
    return (
      <div className="balance-error-state" role="alert">
        <p className="state-title">Unable to calculate balances. Please check the expense data.</p>
        {error && <p className="state-description">{error}</p>}
      </div>
    );
  }

  if (dashboardState.status === 'empty') {
    return (
      <div className="balance-empty-state">
        <p className="state-title">No expenses yet</p>
        <p className="state-description">
          Add an expense to see what each person paid, owes, or should receive.
        </p>
      </div>
    );
  }

  const {
    totalExpenditurePaise,
    netBalances,
    settlements,
    settlementStrategy,
    exactParticipantLimit,
    repaymentTracking,
  } = dashboardState;

  const { trackers, allCompleted } = repaymentTracking;

  return (
    <div className="balance-dashboard">
      <div className="balance-total-strip">
        <span className="balance-total-label">Total trip spending</span>
        <strong className="balance-total-value">{formatCurrency(totalExpenditurePaise)}</strong>
      </div>

      {/* Simple Participant Balance Table */}
      <div className="balance-subsection">
        <div className="balance-subsection-header">
          <h3 className="balance-subsection-title">Participant Balances</h3>
        </div>

        <div className="balance-legend" aria-label="Balance status explanation">
          <span>
            <strong className="legend-tag legend-tag--gets-back">Gets back:</strong> should receive money
          </span>
          <span>
            <strong className="legend-tag legend-tag--owes">Owes:</strong> needs to pay money
          </span>
          <span>
            <strong className="legend-tag legend-tag--settled">Settled:</strong> nothing pending
          </span>
        </div>

        <div className="balance-table-card">
          <table className="balance-table">
            <thead>
              <tr>
                <th scope="col">Participant</th>
                <th scope="col" className="num-col">Paid</th>
                <th scope="col" className="num-col">Share</th>
                <th scope="col" className="num-col">Net Balance</th>
              </tr>
            </thead>
            <tbody>
              {netBalances.map((entry) => {
                const meta = STATUS_META[entry.status] || STATUS_META.settled;

                return (
                  <tr key={entry.participantId}>
                    <td data-label="Participant">
                      <div className="balance-table-person">
                        <span className="participant-avatar participant-avatar--sm" aria-hidden="true">
                          {getParticipantInitials(entry.name)}
                        </span>
                        <span className="participant-name">{entry.name}</span>
                        <span className={`balance-status-badge ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </div>
                    </td>
                    <td data-label="Paid" className="num-col">
                      {formatCurrency(entry.totalPaidPaise)}
                    </td>
                    <td data-label="Share" className="num-col">
                      {formatCurrency(entry.totalSharePaise)}
                    </td>
                    <td data-label="Net Balance" className={`num-col balance-net-cell ${meta.valueClass}`}>
                      {formatSignedNetBalance(entry.netBalancePaise)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Simple Settlement Suggestions & Record Repayment */}
      <div className="balance-subsection">
        <div className="balance-subsection-header">
          <h3 className="balance-subsection-title">Suggested Settlements</h3>
          {settlements.length > 0 && !repaymentsLoading && !repaymentsError && !allCompleted && (
            <button
              type="button"
              className="btn-record-repayment"
              onClick={() => handleOpenRepaymentModal(null)}
            >
              + Record Repayment
            </button>
          )}
        </div>

        <p className="repayment-record-disclaimer" role="note">
          Transplit records repayments but does not transfer money. Complete the payment separately and then record it here.
        </p>

        {repaymentConfirmation && (
          <div className="success-banner" role="status" aria-live="polite">
            <span>{repaymentConfirmation}</span>
            <button
              type="button"
              className="success-banner-close"
              onClick={() => setRepaymentConfirmation('')}
              aria-label="Dismiss repayment notification"
            >
              ×
            </button>
          </div>
        )}

        {settlements.length > 0 && settlementStrategy === 'greedy_fallback' && (
          <p className="state-description" role="note">
            Using greedy matching because more than {exactParticipantLimit} unmatched balances are active; transfers settle all balances to ₹0.00 cleanly, though the transfer count is not guaranteed to be the global minimum.
          </p>
        )}

        {settlements.length === 0 ? (
          <div className="balance-settled-banner" role="status">
            <span className="balance-settled-icon" aria-hidden="true">✓</span>
            <p className="balance-settled-text">Everyone is settled!</p>
          </div>
        ) : repaymentsLoading ? (
          <div className="balance-empty-state" role="status" aria-live="polite">
            <div className="loading-spinner" aria-hidden="true" />
            <p className="state-title">Loading repayment status...</p>
          </div>
        ) : repaymentsError ? (
          <div className="balance-error-state" role="alert">
            <p className="state-title">Unable to verify repayment status.</p>
            <p className="state-description">{repaymentsError}</p>
            {onRetryRepayments && (
              <button type="button" className="btn-secondary" onClick={onRetryRepayments}>
                Retry
              </button>
            )}
          </div>
        ) : (
          <>
            {allCompleted && (
              <div className="balance-settled-banner" role="status">
                <span className="balance-settled-icon" aria-hidden="true">✓</span>
                <p className="balance-settled-text">All settlements completed!</p>
              </div>
            )}

            <ul className="settlement-list">
              {trackers.map((tracker) => {
                const statusMeta =
                  REPAYMENT_STATUS_META[tracker.status] || REPAYMENT_STATUS_META.pending;

                return (
                  <li
                    key={`${tracker.fromParticipantId}-${tracker.toParticipantId}`}
                    className="simple-settlement-card"
                  >
                    <div className="simple-settlement-main">
                      <p className="simple-settlement-sentence">
                        <strong>{tracker.fromName}</strong> pays <strong>{tracker.toName}</strong>{' '}
                        <span className="simple-settlement-amount">
                          {formatCurrency(tracker.originalAmountPaise)}
                        </span>
                      </p>

                      {tracker.totalRepaidPaise > 0 && (
                        <p className="simple-settlement-progress-text">
                          Paid: {formatCurrency(tracker.totalRepaidPaise)} · Remaining:{' '}
                          <strong>{formatCurrency(tracker.remainingAmountPaise)}</strong>
                        </p>
                      )}
                    </div>

                    <div className="settlement-tracker-actions">
                      <span className={`repayment-status-badge ${statusMeta.badgeClass}`}>
                        {statusMeta.label}
                      </span>

                      {tracker.status !== 'paid' && (
                        <button
                          type="button"
                          className="btn-record-repayment"
                          onClick={() => handleOpenRepaymentModal(tracker)}
                        >
                          Record Repayment
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {/* Repayment History */}
      {(repaymentsLoading || repaymentsError || repayments.length > 0) && (
        <div className="balance-subsection">
          <div className="balance-subsection-header">
            <h3 className="balance-subsection-title">Repayment History</h3>
          </div>

          <RepaymentHistory
            repayments={repayments}
            participants={participants}
            loading={repaymentsLoading}
            error={repaymentsError}
            onRetry={onRetryRepayments}
          />
        </div>
      )}

      {repaymentModalOpen && (
        <RepaymentForm
          tripId={tripId}
          participants={participants}
          settlementTrackers={trackers}
          initialPair={selectedPair}
          onClose={() => {
            setRepaymentModalOpen(false);
            setSelectedPair(null);
          }}
          onRepaymentRecorded={handleRepaymentSuccess}
        />
      )}
    </div>
  );
}

export default BalanceDashboard;
