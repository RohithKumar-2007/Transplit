import { useMemo, useState } from 'react';
import { filterAndSortExpenses } from '../utils/expenseHelpers';
import { formatCurrency } from '../utils/currencyUtils';
import { formatLongIndianDate, getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/expenseHistory.css';
import '../styles/modal.css';

function getSplitSummary(expense, participantCount) {
  const splits = Array.isArray(expense?.splits) ? expense.splits : [];
  const shareCount = splits.length;

  if (expense?.splitType === 'itemized' || expense?.expenseType === 'itemized') {
    return `Split among ${shareCount} ${shareCount === 1 ? 'person' : 'people'}`;
  }

  if (expense?.splitType === 'equal' || (participantCount > 0 && shareCount === participantCount)) {
    return 'Split equally among everyone';
  }

  return `Split among ${shareCount} selected ${shareCount === 1 ? 'person' : 'people'}`;
}

function ExpenseDetailModal({ expense, participantNameById, participantCount, onClose }) {
  useModalEscape(Boolean(expense), onClose);

  if (!expense) {
    return null;
  }

  const payerName = participantNameById.get(expense.paidBy) || 'Unknown friend';
  const splits = Array.isArray(expense.splits) ? expense.splits : [];
  const totalAllocatedPaise = splits.reduce((sum, s) => sum + (s.amountPaise || 0), 0);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-detail-title"
    >
      <div className="modal-card modal-card--wide">
        <div className="modal-header">
          <div>
            <h2 id="expense-detail-title" className="modal-title">{expense.title}</h2>
            <p className="modal-subtitle">
              Paid by {payerName} · {formatLongIndianDate(expense.expenseDate)}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close expense details"
          >
            ×
          </button>
        </div>

        <div className="expense-detail-body">
          <div className="expense-detail-summary">
            <div className="overview-stat">
              <span className="overview-stat-label">Amount</span>
              <span className="overview-stat-value">{formatCurrency(expense.amountPaise)}</span>
            </div>
            <div className="overview-stat">
              <span className="overview-stat-label">Paid by</span>
              <span className="overview-stat-value">{payerName}</span>
            </div>
            <div className="overview-stat">
              <span className="overview-stat-label">Sharing</span>
              <span className="overview-stat-value">
                {getSplitSummary(expense, participantCount)}
              </span>
            </div>
          </div>

          <div className="split-breakdown">
            <div className="split-breakdown-header">
              <h3 className="split-breakdown-title">Individual Shares</h3>
              <span className="split-breakdown-badge">
                {splits.length} {splits.length === 1 ? 'friend' : 'friends'}
              </span>
            </div>

            <ul className="split-breakdown-list">
              {splits.map((split) => {
                const memberName =
                  participantNameById.get(split.participantId) || 'Unknown friend';

                return (
                  <li key={split.participantId} className="split-breakdown-row">
                    <span className="expense-detail-member">
                      <span className="participant-avatar participant-avatar--sm" aria-hidden="true">
                        {getParticipantInitials(memberName)}
                      </span>
                      <span className="split-breakdown-name">{memberName}</span>
                    </span>
                    <span className="split-breakdown-amount">
                      {formatCurrency(split.amountPaise)}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="split-breakdown-total">
              <span>Total</span>
              <span>{formatCurrency(totalAllocatedPaise)}</span>
            </div>
          </div>

          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ExpenseHistory({
  expenses = [],
  participants = [],
  loading = false,
  error = '',
  onRetry,
  onAddExpense,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedExpense, setSelectedExpense] = useState(null);

  const participantNameById = useMemo(
    () => new Map(participants.map((p) => [p._id, p.name])),
    [participants]
  );

  const sortedExpenses = useMemo(
    () =>
      filterAndSortExpenses(expenses, {
        searchQuery,
        categoryFilter: 'All Categories',
        sortOrder: 'newest',
        participantNameById,
      }),
    [expenses, searchQuery, participantNameById]
  );

  if (loading) {
    return (
      <div className="expenses-placeholder" role="status" aria-live="polite">
        <div className="loading-spinner" aria-hidden="true" />
        <p className="state-title">Loading expenses...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="expenses-state-error" role="alert">
        <p className="state-title">Unable to load expenses.</p>
        <button type="button" className="btn-primary" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  if (expenses.length === 0) {
    return (
      <div className="expenses-placeholder">
        <p className="state-title">No expenses added yet</p>
        <p className="state-description">
          Add an expense to start splitting costs with your group.
        </p>
        <button type="button" className="btn-primary" onClick={onAddExpense}>
          + Add Expense
        </button>
      </div>
    );
  }

  return (
    <div className="expense-history">
      {expenses.length > 2 && (
        <div className="history-search-row">
          <input
            type="search"
            className="form-input history-search-input"
            placeholder="Search by description or who paid..."
            aria-label="Search expenses"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      )}

      {sortedExpenses.length === 0 ? (
        <div className="expenses-placeholder">
          <p className="state-title">No matching expenses found.</p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSearchQuery('')}
          >
            Clear Search
          </button>
        </div>
      ) : (
        <div className="simple-expense-list">
          {sortedExpenses.map((expense) => {
            const payerName =
              participantNameById.get(expense.paidBy) || 'Unknown friend';
            const splitInfo = getSplitSummary(expense, participants.length);

            return (
              <button
                key={expense._id}
                type="button"
                className="simple-expense-card"
                onClick={() => setSelectedExpense(expense)}
              >
                <div className="simple-expense-main">
                  <div className="simple-expense-top">
                    <span className="simple-expense-title">{expense.title}</span>
                    <span className="simple-expense-amount">
                      {formatCurrency(expense.amountPaise)}
                    </span>
                  </div>

                  <div className="simple-expense-meta">
                    <span>Paid by <strong>{payerName}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>{formatLongIndianDate(expense.expenseDate)}</span>
                  </div>

                  <div className="simple-expense-split">
                    <span>{splitInfo}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <ExpenseDetailModal
        expense={selectedExpense}
        participantNameById={participantNameById}
        participantCount={participants.length}
        onClose={() => setSelectedExpense(null)}
      />
    </div>
  );
}

export default ExpenseHistory;
