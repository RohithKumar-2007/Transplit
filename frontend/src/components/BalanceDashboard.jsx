import { useMemo } from 'react';
import {
  calculateNetBalances,
  calculateSettlements,
  calculateTotalPaid,
  calculateTotalShares,
  verifyNetBalancesConsistency,
  verifySettlementsResult,
} from '../utils/balanceCalculations';
import { formatCurrency, validatePaise } from '../utils/currencyUtils';
import { getParticipantInitials } from '../utils/tripHelpers';
import '../styles/balanceDashboard.css';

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

function formatSignedNetBalance(netBalancePaise) {
  const formatted = formatCurrency(netBalancePaise);
  return netBalancePaise > 0 ? `+${formatted}` : formatted;
}

function BalanceDashboard({
  participants = [],
  expenses = [],
  tripId = null,
  loading = false,
  error = '',
}) {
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
      const settlements = calculateSettlements(netBalances);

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

      return {
        status: 'ready',
        totalExpenditurePaise,
        netBalances,
        settlements,
        totalOwedPaise,
        totalReceivablePaise,
        totalSettlementPaise: totalOutgoingPaise,
      };
    } catch {
      return { status: 'invalid' };
    }
  }, [participants, expenses, tripId, loading, error]);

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
    totalOwedPaise,
    totalReceivablePaise,
    totalSettlementPaise,
  } = dashboardState;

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
          <span className="balance-summary-value">{settlements.length}</span>
        </div>
      </div>

      {/* Individual Participant Balances */}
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

      {/* Suggested Settlements & Settlement Summary */}
      <div className="balance-subsection">
        <div className="balance-subsection-header">
          <h4 className="balance-subsection-title">Suggested Settlements</h4>
        </div>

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
            <span className="settlement-summary-label">Suggested Transfers</span>
            <span className="settlement-summary-value">{settlements.length}</span>
          </div>

          <div className="settlement-summary-item">
            <span className="settlement-summary-label">Total Settlement Amount</span>
            <span className="settlement-summary-value">{formatCurrency(totalSettlementPaise)}</span>
          </div>
        </div>

        {settlements.length === 0 ? (
          <div className="balance-settled-banner" role="status">
            <span className="balance-settled-icon" aria-hidden="true">✓</span>
            <p className="balance-settled-text">Everyone is settled!</p>
          </div>
        ) : (
          <ul className="settlement-list">
            {settlements.map((transfer) => (
              <li
                key={`${transfer.fromParticipantId}-${transfer.toParticipantId}`}
                className="settlement-row"
              >
                <div className="settlement-transfer-text">
                  <span className="settlement-payer">{transfer.fromName}</span>
                  <span className="settlement-verb">pays</span>
                  <span className="settlement-receiver">{transfer.toName}</span>
                </div>

                <span className="settlement-amount">{formatCurrency(transfer.amountPaise)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default BalanceDashboard;
