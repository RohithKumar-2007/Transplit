import { useMemo, useState } from 'react';
import {
  EXPENSE_CATEGORIES,
  filterAndSortExpenses,
  groupExpensesByDate,
} from '../utils/expenseHelpers';
import { formatCurrency } from '../utils/currencyUtils';
import { formatLongIndianDate, getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/expenseHistory.css';
import '../styles/itemizedBillForm.css';
import '../styles/modal.css';

function isItemizedExpense(expense) {
  return (
    Boolean(expense) &&
    (expense.splitType === 'itemized' || expense.expenseType === 'itemized') &&
    Array.isArray(expense.items) &&
    expense.items.length > 0
  );
}

function getSplitTypeLabel(expense) {
  if (isItemizedExpense(expense)) {
    return 'Itemized Bill';
  }
  return expense.splitType === 'equal' ? 'Equal Split' : 'Subset Split';
}

function ItemizedItemsBreakdown({ items, participantNameById }) {
  return (
    <ul className="itemized-detail-list">
      {items.map((item, idx) => {
        const shares = Array.isArray(item.individualShares) ? item.individualShares : [];
        const consumerSummary =
          shares.length > 0
            ? shares
                .map(
                  (share) =>
                    `${participantNameById.get(share.participantId) || 'Friend'} (${formatCurrency(share.amountPaise)})`
                )
                .join(', ')
            : (Array.isArray(item.participantIds) ? item.participantIds : [])
                .map((id) => participantNameById.get(id) || 'Friend')
                .join(', ');

        return (
          <li key={`${item.itemName}-${idx}`} className="itemized-detail-row">
            <div className="itemized-detail-top">
              <span className="itemized-detail-name">{item.itemName}</span>
              <span className="itemized-detail-total">
                {formatCurrency(item.totalAmountPaise)}
              </span>
            </div>
            <div className="itemized-detail-pricing">
              Base: {formatCurrency(item.baseAmountPaise)} · GST ({item.gstPercentage}%):{' '}
              {formatCurrency(item.gstAmountPaise)}
            </div>
            <div className="itemized-detail-consumers">Shared by: {consumerSummary}</div>
          </li>
        );
      })}
    </ul>
  );
}

function CategoryIcon({ category }) {
  if (category === 'Food') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
        <path d="M7 2v20" />
        <path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
      </svg>
    );
  }

  if (category === 'Travel') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
        <circle cx="7" cy="17" r="2" />
        <circle cx="17" cy="17" r="2" />
      </svg>
    );
  }

  if (category === 'Stay') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 4v16" />
        <path d="M2 8h18a2 2 0 0 1 2 2v10" />
        <path d="M2 17h20" />
        <path d="M6 8v9" />
      </svg>
    );
  }

  if (category === 'Shopping') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
        <line x1="3" y1="6" x2="21" y2="6" />
        <path d="M16 10a4 4 0 0 1-8 0" />
      </svg>
    );
  }

  if (category === 'Activities') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
      </svg>
    );
  }

  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

function ExpenseDetailModal({ expense, participantNameById, onClose }) {
  useModalEscape(Boolean(expense), onClose);

  if (!expense) {
    return null;
  }

  const payerName = participantNameById.get(expense.paidBy) || 'Unknown participant';
  const splits = Array.isArray(expense.splits) ? expense.splits : [];
  const totalAllocatedPaise = splits.reduce((sum, s) => sum + (s.amountPaise || 0), 0);
  const itemized = isItemizedExpense(expense);
  const splitLabel = getSplitTypeLabel(expense);
  const totalsMatch = totalAllocatedPaise === expense.amountPaise;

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
              {expense.category} · {formatLongIndianDate(expense.expenseDate)}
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
              <span className="overview-stat-label">Total</span>
              <span className="overview-stat-value">{formatCurrency(expense.amountPaise)}</span>
            </div>
            <div className="overview-stat">
              <span className="overview-stat-label">Paid by</span>
              <span className="overview-stat-value">{payerName}</span>
            </div>
            <div className="overview-stat">
              <span className="overview-stat-label">Split Type</span>
              <span className="overview-stat-value">{splitLabel}</span>
            </div>
          </div>

          {expense.notes && (
            <div className="expense-detail-notes">
              <span className="overview-stat-label">Notes</span>
              <p className="expense-detail-notes-text">{expense.notes}</p>
            </div>
          )}

          {itemized && (
            <div className="split-breakdown">
              <div className="split-breakdown-header">
                <h3 className="split-breakdown-title">Itemized Restaurant Bill</h3>
                <span className="split-breakdown-badge">
                  {expense.items.length} {expense.items.length === 1 ? 'item' : 'items'}
                </span>
              </div>
              <ItemizedItemsBreakdown
                items={expense.items}
                participantNameById={participantNameById}
              />
            </div>
          )}

          <div className="split-breakdown">
            <div className="split-breakdown-header">
              <h3 className="split-breakdown-title">
                {itemized ? 'Participant Totals' : 'Split among'}
              </h3>
              <span className="split-breakdown-badge">
                {splits.length} {splits.length === 1 ? 'participant' : 'participants'}
              </span>
            </div>

            <ul className="split-breakdown-list">
              {splits.map((split) => {
                const memberName =
                  participantNameById.get(split.participantId) || 'Unknown participant';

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
              <span>Total allocated</span>
              <span>{formatCurrency(totalAllocatedPaise)}</span>
            </div>

            {!totalsMatch && (
              <p className="form-error">
                Warning: Allocated total does not match saved expense amount.
              </p>
            )}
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
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [sortOrder, setSortOrder] = useState('newest');
  const [selectedExpense, setSelectedExpense] = useState(null);
  const [expandedItemizedIds, setExpandedItemizedIds] = useState(() => new Set());

  const toggleExpandedItems = (expenseId) => {
    setExpandedItemizedIds((prev) => {
      const next = new Set(prev);
      if (next.has(expenseId)) {
        next.delete(expenseId);
      } else {
        next.add(expenseId);
      }
      return next;
    });
  };

  const participantNameById = useMemo(
    () => new Map(participants.map((p) => [p._id, p.name])),
    [participants]
  );

  const filteredSortedExpenses = useMemo(
    () =>
      filterAndSortExpenses(expenses, {
        searchQuery,
        categoryFilter,
        sortOrder,
        participantNameById,
      }),
    [expenses, searchQuery, categoryFilter, sortOrder, participantNameById]
  );

  const groupedExpenses = useMemo(
    () => groupExpensesByDate(filteredSortedExpenses),
    [filteredSortedExpenses]
  );

  if (loading) {
    return (
      <div className="expenses-placeholder" role="status" aria-live="polite">
        <div className="loading-spinner" aria-hidden="true" />
        <p className="state-title">Loading expense history...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="expenses-state-error" role="alert">
        <p className="state-title">Unable to load expense history.</p>
        <button type="button" className="btn-primary" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  if (expenses.length === 0) {
    return (
      <div className="expenses-placeholder">
        <div className="expenses-placeholder-icon" aria-hidden="true">₹</div>
        <p className="state-title">No expenses recorded yet.</p>
        <p className="state-description">
          Add your first shared expense to start building the trip timeline.
        </p>
        <button type="button" className="btn-primary" onClick={onAddExpense}>
          + Add Expense
        </button>
      </div>
    );
  }

  const hasActiveFilters =
    searchQuery.trim().length > 0 || categoryFilter !== 'All Categories';

  return (
    <div className="expense-history">
      {/* Search, Category Filter & Date Sorting */}
      <div className="history-controls" role="region" aria-label="Filter and sort expenses">
        <div className="history-search-wrap">
          <svg
            className="history-search-icon"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            className="form-input history-search-input"
            placeholder="Search expenses..."
            aria-label="Search expenses"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <select
          className="form-input history-select"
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

        <select
          className="form-input history-select"
          aria-label="Sort expenses by date"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
        </select>
      </div>

      {filteredSortedExpenses.length === 0 ? (
        <div className="expenses-placeholder">
          <p className="state-title">No expenses match your search.</p>
          <p className="state-description">
            Try a different title, payer name, or category filter.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('All Categories');
              }}
            >
              Show All Expenses
            </button>
          )}
        </div>
      ) : (
        <div className="timeline-groups">
          {groupedExpenses.map((group) => (
            <div key={group.dateKey} className="timeline-group">
              <div className="timeline-date-header">
                <span className="timeline-dot" aria-hidden="true" />
                <h4 className="timeline-date-label">{group.dateLabel}</h4>
                <span className="timeline-date-count">
                  {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                </span>
              </div>

              <div className="timeline-cards">
                {group.items.map((expense) => {
                  const payerName =
                    participantNameById.get(expense.paidBy) || 'Unknown participant';
                  const itemized = isItemizedExpense(expense);
                  const splitLabel = getSplitTypeLabel(expense);
                  const shareCount = Array.isArray(expense.splits) ? expense.splits.length : 0;
                  const participantLabel =
                    shareCount === 1 ? '1 participant' : `${shareCount} participants`;
                  const isExpanded = expandedItemizedIds.has(expense._id);

                  const cardButton = (
                    <button
                      type="button"
                      className="expense-timeline-card"
                      onClick={() => setSelectedExpense(expense)}
                    >
                      <div className="expense-card-icon" aria-hidden="true">
                        <CategoryIcon category={expense.category} />
                      </div>

                      <div className="expense-card-content">
                        <div className="expense-card-top">
                          <span className="expense-card-title">{expense.title}</span>
                          <span className="expense-card-amount">
                            {formatCurrency(expense.amountPaise)}
                          </span>
                        </div>

                        <div className="expense-card-sub">
                          <span>
                            {expense.category} · {formatLongIndianDate(expense.expenseDate)}
                          </span>
                        </div>

                        <div className="expense-card-bottom">
                          <span className="expense-card-payer">Paid by {payerName}</span>
                          <span className="expense-split-pill">
                            {itemized
                              ? `${splitLabel} · ${expense.items.length} ${expense.items.length === 1 ? 'item' : 'items'} · ${participantLabel}`
                              : `${splitLabel} · ${participantLabel}`}
                          </span>
                        </div>
                      </div>
                    </button>
                  );

                  if (!itemized) {
                    return <div key={expense._id}>{cardButton}</div>;
                  }

                  return (
                    <div key={expense._id} className="expense-timeline-item-wrap">
                      {cardButton}
                      <div className="itemized-expand-bar">
                        <span className="itemized-expand-meta">
                          {expense.items.length} {expense.items.length === 1 ? 'item' : 'items'} with GST breakdown
                        </span>
                        <button
                          type="button"
                          className="btn-expand-items"
                          onClick={() => toggleExpandedItems(expense._id)}
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? 'Hide items ▴' : 'View items ▾'}
                        </button>
                      </div>
                      {isExpanded && (
                        <div className="itemized-inline-panel">
                          <ItemizedItemsBreakdown
                            items={expense.items}
                            participantNameById={participantNameById}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <ExpenseDetailModal
        expense={selectedExpense}
        participantNameById={participantNameById}
        onClose={() => setSelectedExpense(null)}
      />
    </div>
  );
}

export default ExpenseHistory;
