import { useMemo, useState } from 'react';
import {
  EXPENSE_CATEGORIES,
  getTodayDateInputValue,
  rupeesToPaise,
  validateExpenseForm,
} from '../utils/expenseHelpers';
import { calculateEqualSplit, formatPaiseToRupees } from '../utils/splitCalculations';
import { getParticipantInitials } from '../utils/tripHelpers';
import '../styles/modal.css';

function AddExpenseForm({ trip, onClose, onExpensePrepared }) {
  const tripParticipants = useMemo(
    () => (Array.isArray(trip?.participants) ? trip.participants : []),
    [trip]
  );
  const allParticipantIds = useMemo(
    () => tripParticipants.map((p) => p._id),
    [tripParticipants]
  );
  const participantNameById = useMemo(
    () => new Map(tripParticipants.map((p) => [p._id, p.name])),
    [tripParticipants]
  );

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Other');
  const [expenseDate, setExpenseDate] = useState(getTodayDateInputValue);
  const [paidBy, setPaidBy] = useState('');
  const [splitType, setSplitType] = useState('equal');
  const [selectedParticipantIds, setSelectedParticipantIds] = useState(allParticipantIds);
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedAmountPaise = rupeesToPaise(amount);

  const equalSplitResult = useMemo(() => {
    if (splitType !== 'equal') {
      return { splits: [], totalAllocatedPaise: 0, error: '' };
    }
    if (parsedAmountPaise === null || allParticipantIds.length === 0) {
      return { splits: [], totalAllocatedPaise: 0, error: '' };
    }

    try {
      const splits = calculateEqualSplit(parsedAmountPaise, allParticipantIds);
      const totalAllocatedPaise = splits.reduce((sum, split) => sum + split.amountPaise, 0);
      return { splits, totalAllocatedPaise, error: '' };
    } catch (err) {
      return {
        splits: [],
        totalAllocatedPaise: 0,
        error: err.message || 'Unable to calculate equal split.',
      };
    }
  }, [splitType, parsedAmountPaise, allParticipantIds]);

  const clearFieldError = (field) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const handleSplitTypeChange = (nextType) => {
    setSplitType(nextType);
    if (nextType === 'equal') {
      setSelectedParticipantIds(allParticipantIds);
    }
    clearFieldError('splitType');
    clearFieldError('participants');
  };

  const handleToggleParticipant = (participantId) => {
    setSelectedParticipantIds((prev) => {
      const exists = prev.includes(participantId);
      if (exists) {
        return prev.filter((id) => id !== participantId);
      }
      return [...prev, participantId];
    });
    clearFieldError('participants');
  };

  const handleCancel = () => {
    if (isSubmitting) {
      return;
    }
    onClose();
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);

    const activeSelection = splitType === 'equal' ? allParticipantIds : selectedParticipantIds;
    const errors = validateExpenseForm({
      title,
      amount,
      category,
      expenseDate,
      paidBy,
      splitType,
      selectedParticipantIds: activeSelection,
      notes,
      tripParticipants,
    });

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setIsSubmitting(false);
      return;
    }

    const amountPaise = rupeesToPaise(amount);

    if (splitType === 'equal') {
      if (
        equalSplitResult.error ||
        equalSplitResult.splits.length !== allParticipantIds.length ||
        equalSplitResult.totalAllocatedPaise !== amountPaise
      ) {
        setFieldErrors({
          ...errors,
          participants:
            equalSplitResult.error || 'Split calculation does not match total amount.',
        });
        setIsSubmitting(false);
        return;
      }
    }

    const preparedExpense = {
      tripId: trip._id,
      title: title.trim(),
      amount: Number(amount),
      amountPaise,
      category,
      expenseDate,
      paidBy,
      splitType,
      participants: activeSelection,
      ...(splitType === 'equal' ? { splits: equalSplitResult.splits } : {}),
      notes: notes.trim(),
    };

    setFieldErrors({});
    setIsSubmitting(false);
    onExpensePrepared(preparedExpense);
  };

  const activeCount = splitType === 'equal'
    ? allParticipantIds.length
    : selectedParticipantIds.length;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-expense-title"
    >
      <div className="modal-card modal-card--wide">
        <div className="modal-header">
          <div>
            <h2 id="add-expense-title" className="modal-title">Add Expense</h2>
            <p className="modal-subtitle">
              {trip?.name} · {trip?.destination}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={handleCancel}
            disabled={isSubmitting}
            aria-label="Close add expense modal"
          >
            ×
          </button>
        </div>

        <form className="trip-form" onSubmit={handleSubmit} noValidate>
          <div className="form-field">
            <label htmlFor="expense-title" className="form-label">
              Expense Title<span className="required-mark">*</span>
            </label>
            <input
              id="expense-title"
              type="text"
              className={`form-input ${fieldErrors.title ? 'form-input--error' : ''}`}
              placeholder="e.g., Tawang Roadside Momos"
              maxLength={100}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                clearFieldError('title');
              }}
            />
            {fieldErrors.title && <p className="form-error">{fieldErrors.title}</p>}
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="expense-amount" className="form-label">
                Amount (₹)<span className="required-mark">*</span>
              </label>
              <div className="currency-input-wrap">
                <span className="currency-prefix" aria-hidden="true">₹</span>
                <input
                  id="expense-amount"
                  type="number"
                  step="0.01"
                  min="0"
                  className={`form-input form-input--currency ${fieldErrors.amount ? 'form-input--error' : ''}`}
                  placeholder="e.g., 400 or 100.50"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    clearFieldError('amount');
                  }}
                />
              </div>
              {fieldErrors.amount && <p className="form-error">{fieldErrors.amount}</p>}
            </div>

            <div className="form-field">
              <label htmlFor="expense-category" className="form-label">
                Category<span className="required-mark">*</span>
              </label>
              <select
                id="expense-category"
                className={`form-input ${fieldErrors.category ? 'form-input--error' : ''}`}
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  clearFieldError('category');
                }}
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {fieldErrors.category && <p className="form-error">{fieldErrors.category}</p>}
            </div>
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="expense-date" className="form-label">
                Expense Date<span className="required-mark">*</span>
              </label>
              <input
                id="expense-date"
                type="date"
                className={`form-input ${fieldErrors.expenseDate ? 'form-input--error' : ''}`}
                value={expenseDate}
                onChange={(e) => {
                  setExpenseDate(e.target.value);
                  clearFieldError('expenseDate');
                }}
              />
              {fieldErrors.expenseDate && <p className="form-error">{fieldErrors.expenseDate}</p>}
            </div>

            <div className="form-field">
              <label htmlFor="expense-paid-by" className="form-label">
                Paid By<span className="required-mark">*</span>
              </label>
              <select
                id="expense-paid-by"
                className={`form-input ${fieldErrors.paidBy ? 'form-input--error' : ''}`}
                value={paidBy}
                disabled={tripParticipants.length === 0}
                onChange={(e) => {
                  setPaidBy(e.target.value);
                  clearFieldError('paidBy');
                }}
              >
                <option value="">
                  {tripParticipants.length === 0
                    ? 'No participants in this trip'
                    : 'Select who paid'}
                </option>
                {tripParticipants.map((participant) => (
                  <option key={participant._id} value={participant._id}>
                    {participant.name}
                  </option>
                ))}
              </select>
              {fieldErrors.paidBy && <p className="form-error">{fieldErrors.paidBy}</p>}
            </div>
          </div>

          <div className="form-field">
            <span className="form-label">
              Split Type<span className="required-mark">*</span>
            </span>
            <div className="split-type-grid" role="radiogroup" aria-label="Split Type">
              <label
                className={`split-option ${splitType === 'equal' ? 'split-option--selected' : ''}`}
              >
                <input
                  type="radio"
                  name="splitType"
                  value="equal"
                  checked={splitType === 'equal'}
                  onChange={() => handleSplitTypeChange('equal')}
                />
                <div>
                  <div className="split-option-title">Equal Split</div>
                  <div className="split-option-desc">
                    Divide the expense equally among all trip participants.
                  </div>
                </div>
              </label>

              <label
                className={`split-option ${splitType === 'subset' ? 'split-option--selected' : ''}`}
              >
                <input
                  type="radio"
                  name="splitType"
                  value="subset"
                  checked={splitType === 'subset'}
                  onChange={() => handleSplitTypeChange('subset')}
                />
                <div>
                  <div className="split-option-title">Subset Split</div>
                  <div className="split-option-desc">
                    Divide the expense only among selected participants.
                  </div>
                </div>
              </label>
            </div>
            {fieldErrors.splitType && <p className="form-error">{fieldErrors.splitType}</p>}
          </div>

          <div className="form-field">
            <div className="form-label-row">
              <span className="form-label">
                Participants Sharing Expense<span className="required-mark">*</span>
              </span>
              <span className="selected-count-badge">
                Selected: {activeCount} of {tripParticipants.length} participants
              </span>
            </div>

            {tripParticipants.length === 0 ? (
              <div className="participants-state">
                <p className="state-description">
                  No friends added to this trip yet. Add friends via Manage Friends first.
                </p>
              </div>
            ) : splitType === 'equal' ? (
              <div className="equal-participants-box">
                {tripParticipants.map((participant) => (
                  <span key={participant._id} className="equal-participant-pill">
                    <span className="participant-avatar participant-avatar--sm" aria-hidden="true">
                      {getParticipantInitials(participant.name)}
                    </span>
                    <span>{participant.name}</span>
                  </span>
                ))}
              </div>
            ) : (
              <div className="subset-participants-grid">
                {tripParticipants.map((participant) => {
                  const isChecked = selectedParticipantIds.includes(participant._id);

                  return (
                    <label
                      key={participant._id}
                      className={`subset-checkbox-card ${isChecked ? 'subset-checkbox-card--checked' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleParticipant(participant._id)}
                      />
                      <span className="participant-avatar participant-avatar--sm" aria-hidden="true">
                        {getParticipantInitials(participant.name)}
                      </span>
                      <span className="subset-participant-name">{participant.name}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {fieldErrors.participants && <p className="form-error">{fieldErrors.participants}</p>}
          </div>

          {splitType === 'equal' && (
            <div className="split-breakdown" aria-label="Split Breakdown">
              <div className="split-breakdown-header">
                <div>
                  <h3 className="split-breakdown-title">Split Breakdown</h3>
                  {title.trim() && parsedAmountPaise !== null && (
                    <p className="split-breakdown-meta">
                      Expense: {title.trim()} · Total: ₹{formatPaiseToRupees(parsedAmountPaise)}
                    </p>
                  )}
                </div>
                {equalSplitResult.splits.length > 0 && (
                  <span className="split-breakdown-badge">
                    Equal ({equalSplitResult.splits.length}{' '}
                    {equalSplitResult.splits.length === 1 ? 'friend' : 'friends'})
                  </span>
                )}
              </div>

              {tripParticipants.length === 0 ? (
                <p className="split-breakdown-empty">
                  Add friends to this trip to preview the equal split.
                </p>
              ) : parsedAmountPaise === null ? (
                <p className="split-breakdown-empty">
                  Enter a valid positive amount above to preview each friend&apos;s share.
                </p>
              ) : equalSplitResult.error ? (
                <div className="form-alert" role="alert">
                  {equalSplitResult.error}
                </div>
              ) : (
                <>
                  <ul className="split-breakdown-list">
                    {equalSplitResult.splits.map((split) => (
                      <li key={split.participantId} className="split-breakdown-row">
                        <span className="split-breakdown-name">
                          {participantNameById.get(split.participantId) || 'Participant'}
                        </span>
                        <span className="split-breakdown-amount">
                          ₹{formatPaiseToRupees(split.amountPaise)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="split-breakdown-total">
                    <span>Total allocated</span>
                    <span>₹{formatPaiseToRupees(equalSplitResult.totalAllocatedPaise)}</span>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="form-field">
            <div className="form-label-row">
              <label htmlFor="expense-notes" className="form-label">Notes</label>
              <span className="form-optional">Optional ({notes.trim().length}/300)</span>
            </div>
            <textarea
              id="expense-notes"
              className={`form-textarea ${fieldErrors.notes ? 'form-input--error' : ''}`}
              placeholder="Add any extra details about this expense..."
              maxLength={300}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                clearFieldError('notes');
              }}
            />
            {fieldErrors.notes && <p className="form-error">{fieldErrors.notes}</p>}
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={handleCancel}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Validating...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AddExpenseForm;
