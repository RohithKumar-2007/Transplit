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
      const { totalOutgoingPaise, totalIncomingPaise } = verifySettlementsResult(
        netBalances,
        settlements
      );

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

      let totalOwedPaise = 0;
      let totalReceivablePaise = 0;

      for (const entry of netBalances) {
        if (entry.netBalancePaise < 0) {
          totalOwedPaise += -entry.netBalancePaise;
        } else if (entry.netBalancePaise > 0) {
          totalReceivablePaise += entry.netBalancePaise;
        }
      }

      if (
        totalOwedPaise !== totalReceivablePaise ||
        totalOutgoingPaise !== totalOwedPaise ||
        totalIncomingPaise !== totalReceivablePaise
      ) {
        throw new Error('Settlement totals failed consistency verification.');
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
        totalOwedPaise,
        totalReceivablePaise,
        totalSettlementPaise: totalOutgoingPaise,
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
    setRepaymentConfirmation('Repayment recorded successfully!');
  };

  if (loading) {
    return (
      <div className="balance-empty-state" role="status" aria-live="polite">
        <div className="loading-spinner" aria-hidden="true" />
        <p className="state-title">Calculating trip balances...</p>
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
        <p className="state-title">No expenses yet. Add your first expense to see the trip balance.</p>
      </div>
    );
  }

  const {
    totalExpenditurePaise,
    netBalances,
    settlements,
    settlementStrategy,
    exactParticipantLimit,
    totalOwedPaise,
    totalReceivablePaise,
    repaymentTracking,
  } = dashboardState;

  const {
    trackers,
    totalRepaidPaise,
    totalRemainingPaise,
    pendingCount,
    allCompleted,
  } = repaymentTracking;

  return (
    <div className="balance-dashboard">
      {/* Trip Summary Cards */}
      <div className="balance-summary-grid" role="region" aria-label="Trip balance summary">
        <div className="balance-summary-card balance-summary-card--highlight">
          <span className="balance-summary-label">Total Expenditure</span>
          <span className="balance-summary-value">{formatCurrency(totalExpenditurePaise)}</span>
        </div>

        <div className="balance-summary-card">
          <span className="balance-summary-label">Total Participants</span>
          <span className="balance-summary-value">{participants.length}</span>
        </div>

        <div className="balance-summary-card">
          <span className="balance-summary-label">Total Expenses</span>
          <span className="balance-summary-value">{expenses.length}</span>
        </div>

        <div className="balance-summary-card">
          <span className="balance-summary-label">Pending Settlements</span>
          <span className="balance-summary-value">{pendingCount}</span>
        </div>
      </div>

      {/* Individual Participant Balances (unchanged by repayments) */}
      <div className="balance-subsection">
        <div className="balance-subsection-header">
          <h4 className="balance-subsection-title">Participant Balances</h4>
        </div>

        <div className="balance-participants-grid">
          {netBalances.map((entry) => {
            const meta = STATUS_META[entry.status] || STATUS_META.settled;

            return (
              <div key={entry.participantId} className="balance-participant-card">
                <div className="balance-participant-top">
                  <div className="balance-participant-identity">
                    <span className="participant-avatar participant-avatar--sm" aria-hidden="true">
                      {getParticipantInitials(entry.name)}
                    </span>
                    <span className="participant-name">{entry.name}</span>
                  </div>

                  <span className={`balance-status-badge ${meta.badgeClass}`}>
                    {meta.label}
                  </span>
                </div>

                <div className="balance-participant-metrics">
                  <div className="balance-metric">
                    <span className="balance-metric-label">Total Paid</span>
                    <span className="balance-metric-value">
                      {formatCurrency(entry.totalPaidPaise)}
                    </span>
                  </div>

                  <div className="balance-metric">
                    <span className="balance-metric-label">Actual Share</span>
                    <span className="balance-metric-value">
                      {formatCurrency(entry.totalSharePaise)}
                    </span>
                  </div>

                  <div className="balance-metric">
                    <span className="balance-metric-label">Net Balance</span>
                    <span className={`balance-metric-value ${meta.valueClass}`}>
                      {formatSignedNetBalance(entry.netBalancePaise)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Suggested Settlements & Repayment Tracking */}
      <div className="balance-subsection">
        <div className="balance-subsection-header">
          <h4 className="balance-subsection-title">Suggested Settlements &amp; Repayments</h4>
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

        <div className="settlement-summary-bar" role="region" aria-label="Settlement summary">
          <div className="settlement-summary-item">
            <span className="settlement-summary-label">Total Owed</span>
            <span className="settlement-summary-value">{formatCurrency(totalOwedPaise)}</span>
          </div>

          <div className="settlement-summary-item">
            <span className="settlement-summary-label">Total Receivable</span>
            <span className="settlement-summary-value">{formatCurrency(totalReceivablePaise)}</span>
          </div>

          <div className="settlement-summary-item">
            <span className="settlement-summary-label">Total Repaid</span>
            <span className="settlement-summary-value">
              {repaymentsLoading || repaymentsError ? '—' : formatCurrency(totalRepaidPaise)}
            </span>
          </div>

          <div className="settlement-summary-item">
            <span className="settlement-summary-label">Remaining Balance</span>
            <span className="settlement-summary-value">
              {repaymentsLoading || repaymentsError ? '—' : formatCurrency(totalRemainingPaise)}
            </span>
          </div>
        </div>

        {settlements.length > 0 && settlementStrategy === 'greedy_fallback' && (
          <p className="state-description" role="note">
            Heuristic settlement plan applied because more than {exactParticipantLimit} unmatched balances are active; all balances still settle to ₹0.00.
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
            <p className="state-title">Loading settlement repayment status...</p>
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
                    className="settlement-tracker-card"
                  >
                    <div className="settlement-tracker-top">
                      <div className="settlement-pair-heading">
                        <span>{tracker.fromName}</span>
                        <span className="settlement-pair-arrow" aria-hidden="true">→</span>
                        <span>{tracker.toName}</span>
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
                    </div>

                    <div className="settlement-tracker-metrics">
                      <div className="repayment-metric-box">
                        <span className="repayment-metric-label">Original Amount</span>
                        <span className="repayment-metric-value">
                          {formatCurrency(tracker.originalAmountPaise)}
                        </span>
                      </div>

                      <div className="repayment-metric-box">
                        <span className="repayment-metric-label">Total Repaid</span>
                        <span className="repayment-metric-value">
                          {formatCurrency(tracker.totalRepaidPaise)}
                        </span>
                      </div>

                      <div className="repayment-metric-box">
                        <span className="repayment-metric-label">Remaining</span>
                        <span
                          className={`repayment-metric-value ${
                            tracker.remainingAmountPaise > 0
                              ? 'repayment-metric-value--remaining'
                              : 'repayment-metric-value--cleared'
                          }`}
                        >
                          {formatCurrency(tracker.remainingAmountPaise)}
                        </span>
                      </div>
                    </div>

                    <div className="repayment-progress-wrap">
                      <div
                        className="repayment-progress-track"
                        role="progressbar"
                        aria-valuenow={tracker.progressPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Repayment completion for ${tracker.fromName} to ${tracker.toName}`}
                      >
                        <div
                          className="repayment-progress-fill"
                          style={{ width: `${tracker.progressPercent}%` }}
                        />
                      </div>
                      <span className="repayment-progress-label">
                        {tracker.progressPercent}% repaid
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {/* Repayment History */}
      <div className="balance-subsection">
        <div className="balance-subsection-header">
          <h4 className="balance-subsection-title">Repayment History</h4>
          {!repaymentsLoading && !repaymentsError && (
            <span className="details-count-badge">
              {repayments.length} {repayments.length === 1 ? 'repayment' : 'repayments'}
            </span>
          )}
        </div>

        <RepaymentHistory
          repayments={repayments}
          participants={participants}
          loading={repaymentsLoading}
          error={repaymentsError}
          onRetry={onRetryRepayments}
        />
      </div>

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
