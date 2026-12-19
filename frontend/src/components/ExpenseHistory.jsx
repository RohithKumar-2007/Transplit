import { useMemo, useState } from 'react';
import { EXPENSE_CATEGORIES, filterAndSortExpenses } from '../utils/expenseHelpers';
import { formatCurrency } from '../utils/currencyUtils';
import { formatLongIndianDate, getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/expenseHistory.css';
import '../styles/modal.css';

function getSplitMethodLabel(expense) {
  if (expense?.splitType === 'itemized' || expense?.expenseType === 'itemized') {
    return 'Itemized bill';
  }
  if (expense?.splitType === 'custom') {
    return 'Custom shares';
  }
  if (expense?.splitType === 'subset') {
    return 'Selected participants';
  }
  return 'Equal split';
}

function getSplitSummary(expense, participantCount) {
  const splits = Array.isArray(expense?.splits) ? expense.splits : [];
  const shareCount = splits.length;

  if (expense?.splitType === 'itemized' || expense?.expenseType === 'itemized') {
    return `Itemized bill · ${shareCount} ${shareCount === 1 ? 'person' : 'people'}`;
  }

  if (expense?.splitType === 'custom') {
    return `Custom shares · ${shareCount} ${shareCount === 1 ? 'person' : 'people'}`;
  }

  if (expense?.splitType === 'equal' || (participantCount > 0 && shareCount === participantCount)) {
    return 'Split equally among everyone';
  }

  return `Split among ${shareCount} selected ${shareCount === 1 ? 'person' : 'people'}`;
}

function DeleteExpenseConfirmModal({
  expense,
  repaymentWarning,
  isDeleting,
  deleteError,
  onCancel,
  onConfirm,
}) {
  useModalEscape(Boolean(expense), () => !isDeleting && onCancel(), isDeleting);

  if (!expense) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-expense-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="delete-expense-title" className="modal-title">
              {repaymentWarning ? 'Confirm Repayment Reset' : 'Delete Expense'}
            </h2>
            <p className="modal-subtitle">
              {expense.title} · {formatCurrency(expense.amountPaise)}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            disabled={isDeleting}
            aria-label="Close delete confirmation"
          >
            ×
          </button>
        </div>

        <div className="trip-form">
          {deleteError && (
            <div className="form-alert" role="alert">
              {deleteError}
            </div>
          )}

          {repaymentWarning ? (
            <div className="form-warning-box">
              <p className="form-warning-title">Recorded repayments exist for this trip</p>
              <p className="form-warning-text">
                Deleting this expense will clear existing recorded repayments on this trip so participant balances stay accurate.
              </p>
            </div>
          ) : (
            <p className="state-description" style={{ textAlign: 'left', maxWidth: 'none' }}>
              Are you sure you want to delete <strong>{expense.title}</strong> ({formatCurrency(expense.amountPaise)})? This action will update all participant balances and settlements.
            </p>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={isDeleting}
              onClick={onCancel}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-danger-solid"
              disabled={isDeleting}
              onClick={() => onConfirm(Boolean(repaymentWarning))}
            >
              {isDeleting
                ? 'Deleting...'
                : repaymentWarning
                  ? 'Clear Repayments & Delete'
                  : 'Delete Expense'}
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
  onEditExpense,
  onDeleteExpense,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [expandedExpenseId, setExpandedExpenseId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [repaymentWarning, setRepaymentWarning] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const participantNameById = useMemo(
    () => new Map(participants.map((p) => [String(p._id), p.name])),
    [participants]
  );

  const sortedExpenses = useMemo(
    () =>
      filterAndSortExpenses(expenses, {
        searchQuery,
        categoryFilter,
        sortOrder: 'newest',
        participantNameById,
      }),
    [expenses, searchQuery, categoryFilter, participantNameById]
  );

  const toggleExpand = (expenseId) => {
    setExpandedExpenseId((prev) => (prev === expenseId ? null : expenseId));
  };

  const openDeleteModal = (expense) => {
    setDeleteTarget(expense);
    setRepaymentWarning(false);
    setDeleteError('');
  };

  const closeDeleteModal = () => {
    if (isDeleting) return;
    setDeleteTarget(null);
    setRepaymentWarning(false);
    setDeleteError('');
  };

  const handleConfirmDelete = async (resetRepayments) => {
    if (!deleteTarget || isDeleting || !onDeleteExpense) {
      return;
    }

    setDeleteError('');
    setIsDeleting(true);

    try {
      await onDeleteExpense(deleteTarget, { resetRepayments });
      if (expandedExpenseId === deleteTarget._id) {
        setExpandedExpenseId(null);
      }
      setDeleteTarget(null);
      setRepaymentWarning(false);
    } catch (err) {
      if (err.requiresRepaymentReset && !resetRepayments) {
        setRepaymentWarning(true);
      } else {
        setDeleteError(err.message || 'Unable to delete expense. Please try again.');
      }
    } finally {
      setIsDeleting(false);
    }
  };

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
      {expenses.length > 1 && (
        <div className="history-controls-row">
          <input
            type="search"
            className="form-input history-search-input"
            placeholder="Search by description or who paid..."
            aria-label="Search expenses"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <select
            className="form-input history-category-select"
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="All Categories">All Categories</option>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>
      )}

      {sortedExpenses.length === 0 ? (
        <div className="expenses-placeholder">
          <p className="state-title">No matching expenses found.</p>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('All Categories');
            }}
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="simple-expense-list">
          {sortedExpenses.map((expense) => {
            const payerName =
              participantNameById.get(String(expense.paidBy)) || 'Unknown friend';
            const splitInfo = getSplitSummary(expense, participants.length);
            const splitMethodLabel = getSplitMethodLabel(expense);
            const isExpanded = expandedExpenseId === expense._id;
            const splits = Array.isArray(expense.splits) ? expense.splits : [];
            const items = Array.isArray(expense.items) ? expense.items : [];

            return (
              <article key={expense._id} className="simple-expense-card-wrap">
                <div className="simple-expense-card">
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
                      {expense.category && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="expense-category-pill">{expense.category}</span>
                        </>
                      )}
                    </div>

                    <div className="simple-expense-footer-row">
                      <span className="simple-expense-split">{splitInfo}</span>

                      <div className="expense-card-actions">
                        <button
                          type="button"
                          className="btn-secondary-sm"
                          aria-expanded={isExpanded}
                          onClick={() => toggleExpand(expense._id)}
                        >
                          {isExpanded ? 'Hide Details' : 'View Details'}
                        </button>
                        {onEditExpense && (
                          <button
                            type="button"
                            className="btn-secondary-sm"
                            onClick={() => onEditExpense(expense)}
                          >
                            Edit
                          </button>
                        )}
                        {onDeleteExpense && (
                          <button
                            type="button"
                            className="btn-remove-sm"
                            onClick={() => openDeleteModal(expense)}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="expense-expanded-panel">
                      <div className="expense-expanded-meta-grid">
                        <div className="expense-expanded-stat">
                          <span className="expense-expanded-label">Paid by</span>
                          <span className="expense-expanded-value">{payerName}</span>
                        </div>
                        <div className="expense-expanded-stat">
                          <span className="expense-expanded-label">Date</span>
                          <span className="expense-expanded-value">
                            {formatLongIndianDate(expense.expenseDate)}
                          </span>
                        </div>
                        <div className="expense-expanded-stat">
                          <span className="expense-expanded-label">Split method</span>
                          <span className="expense-expanded-value">{splitMethodLabel}</span>
                        </div>
                      </div>

                      {items.length > 0 && (
                        <div className="expense-expanded-items">
                          <h4 className="expense-expanded-subheading">Bill items (GST included)</h4>
                          <ul className="split-breakdown-list">
                            {items.map((item, idx) => (
                              <li key={`${expense._id}-item-${idx}`} className="split-breakdown-row">
                                <span className="split-breakdown-name">
                                  {item.itemName} ({item.gstPercentage}% GST)
                                </span>
                                <span className="split-breakdown-amount">
                                  {formatCurrency(item.totalAmountPaise)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div className="expense-expanded-shares">
                        <h4 className="expense-expanded-subheading">Individual shares</h4>
                        <ul className="split-breakdown-list">
                          {splits.map((split) => {
                            const memberName =
                              participantNameById.get(String(split.participantId)) || 'Unknown friend';
                            return (
                              <li key={split.participantId} className="split-breakdown-row">
                                <span className="expense-detail-member">
                                  <span
                                    className="participant-avatar participant-avatar--sm"
                                    aria-hidden="true"
                                  >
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
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <DeleteExpenseConfirmModal
        expense={deleteTarget}
        repaymentWarning={repaymentWarning}
        isDeleting={isDeleting}
        deleteError={deleteError}
        onCancel={closeDeleteModal}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

export default ExpenseHistory;
