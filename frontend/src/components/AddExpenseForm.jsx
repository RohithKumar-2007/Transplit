import { useMemo, useState } from 'react';
import { createExpense } from '../utils/api';
import { formatCurrency, rupeesToPaise } from '../utils/currencyUtils';
import {
  EXPENSE_CATEGORIES,
  getTodayDateInputValue,
  validateExpenseForm,
} from '../utils/expenseHelpers';
import {
  calculateEqualSplit,
  calculateSubsetSplit,
} from '../utils/splitCalculations';
import { getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/modal.css';

function AddExpenseForm({ trip, onClose, onExpenseCreated }) {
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
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedAmountPaise = rupeesToPaise(amount);

  const splitResult = useMemo(() => {
    if (parsedAmountPaise === null || allParticipantIds.length === 0) {
      return { splits: [], totalAllocatedPaise: 0, error: '' };
    }

    if (splitType === 'subset' && selectedParticipantIds.length === 0) {
      return { splits: [], totalAllocatedPaise: 0, error: '' };
    }

    try {
      const splits =
        splitType === 'equal'
          ? calculateEqualSplit(parsedAmountPaise, allParticipantIds)
          : calculateSubsetSplit(parsedAmountPaise, selectedParticipantIds, allParticipantIds);
      const totalAllocatedPaise = splits.reduce((sum, split) => sum + split.amountPaise, 0);
      return { splits, totalAllocatedPaise, error: '' };
    } catch (err) {
      return {
        splits: [],
        totalAllocatedPaise: 0,
        error: err.message || 'Unable to calculate split.',
      };
    }
  }, [splitType, parsedAmountPaise, selectedParticipantIds, allParticipantIds]);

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
      const nextSet = new Set(prev);
      if (nextSet.has(participantId)) {
        nextSet.delete(participantId);
      } else {
        nextSet.add(participantId);
      }
      // Preserve deterministic trip participant order
      return allParticipantIds.filter((id) => nextSet.has(id));
    });
    clearFieldError('participants');
  };

  const handleCancel = () => {
    if (isSubmitting) {
      return;
    }
    onClose();
  };

  useModalEscape(true, handleCancel, isSubmitting);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isSubmitting) {
      return;
    }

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
      return;
    }

    const amountPaise = rupeesToPaise(amount);

    if (
      splitResult.error ||
      splitResult.splits.length !== activeSelection.length ||
      splitResult.totalAllocatedPaise !== amountPaise
    ) {
      setFieldErrors({
        ...errors,
        participants:
          splitResult.error || 'Split calculation does not match total amount.',
      });
      return;
    }

    const expensePayload = {
      title: title.trim(),
      amountPaise,
      paidBy,
      splitType,
      category,
      expenseDate,
      splits: splitResult.splits,
    };

    const trimmedNotes = notes.trim();
    if (trimmedNotes) {
      expensePayload.notes = trimmedNotes;
    }

    setFieldErrors({});
    setSubmitError('');
    setIsSubmitting(true);

    try {
      const savedExpense = await createExpense(trip._id, expensePayload);
      onExpenseCreated(savedExpense);
    } catch (err) {
      setSubmitError(err.message || 'Unable to save expense. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeCount = splitType === 'equal'
    ? allParticipantIds.length
    : selectedParticipantIds.length;

  const excludedParticipants = splitType === 'subset'
    ? tripParticipants.filter((p) => !selectedParticipantIds.includes(p._id))
    : [];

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
          {submitError && (
            <div className="form-alert" role="alert">
              {submitError}
            </div>
          )}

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

          <div className="split-breakdown" aria-label="Split Breakdown">
            <div className="split-breakdown-header">
              <div>
                <h3 className="split-breakdown-title">Split Breakdown</h3>
                {title.trim() && parsedAmountPaise !== null && (
                  <p className="split-breakdown-meta">
                    Expense: {title.trim()} · Total: {formatCurrency(parsedAmountPaise)}
                  </p>
                )}
              </div>
              {splitResult.splits.length > 0 && (
                <span className="split-breakdown-badge">
                  {splitType === 'equal'
                    ? `Equal (${splitResult.splits.length} ${splitResult.splits.length === 1 ? 'friend' : 'friends'})`
                    : `Subset (${splitResult.splits.length} of ${tripParticipants.length} selected)`}
                </span>
              )}
            </div>

            {tripParticipants.length === 0 ? (
              <p className="split-breakdown-empty">
                Add friends to this trip to preview the split breakdown.
              </p>
            ) : splitType === 'subset' && selectedParticipantIds.length === 0 ? (
              <p className="split-breakdown-empty">
                Select at least one participant above to preview the split breakdown.
              </p>
            ) : parsedAmountPaise === null ? (
              <p className="split-breakdown-empty">
                Enter a valid positive amount above to preview each friend&apos;s share.
              </p>
            ) : splitResult.error ? (
              <div className="form-alert" role="alert">
                {splitResult.error}
              </div>
            ) : (
              <>
                <p className="split-breakdown-meta">
                  {splitType === 'equal'
                    ? `Split equally among ${splitResult.splits.length} ${splitResult.splits.length === 1 ? 'friend' : 'friends'}.`
                    : `Split among ${splitResult.splits.length} selected ${splitResult.splits.length === 1 ? 'participant' : 'participants'}.`}
                </p>
                <ul className="split-breakdown-list">
                  {splitResult.splits.map((split) => (
                    <li key={split.participantId} className="split-breakdown-row">
                      <span className="split-breakdown-name">
                        {participantNameById.get(split.participantId) || 'Participant'}
                      </span>
                      <span className="split-breakdown-amount">
                        {formatCurrency(split.amountPaise)}
                      </span>
                    </li>
                  ))}
                </ul>
                {excludedParticipants.length > 0 && (
                  <p className="split-breakdown-excluded">
                    Not included: {excludedParticipants.map((p) => p.name).join(', ')}
                  </p>
                )}
                <div className="split-breakdown-total">
                  <span>Total allocated</span>
                  <span>{formatCurrency(splitResult.totalAllocatedPaise)}</span>
                </div>
              </>
            )}
          </div>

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
              {isSubmitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AddExpenseForm;
