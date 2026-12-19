import { useMemo, useState } from 'react';
import { createRepayment } from '../utils/api';
import { formatCurrency, paiseToRupees } from '../utils/currencyUtils';
import {
  PAYMENT_METHODS,
  validateRepaymentForm,
} from '../utils/repaymentCalculations';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/modal.css';
import '../styles/repayment.css';

function RepaymentForm({
  tripId,
  participants = [],
  settlementTrackers = [],
  initialPair = null,
  onClose,
  onRepaymentRecorded,
}) {
  const unpaidTrackers = useMemo(
    () => settlementTrackers.filter((t) => t.status !== 'paid' && t.remainingAmountPaise > 0),
    [settlementTrackers]
  );

  const defaultPair = initialPair || unpaidTrackers[0] || settlementTrackers[0] || null;

  const [fromParticipantId, setFromParticipantId] = useState(
    defaultPair?.fromParticipantId || ''
  );
  const [toParticipantId, setToParticipantId] = useState(
    defaultPair?.toParticipantId || ''
  );
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useModalEscape(true, () => !isSubmitting && onClose(), isSubmitting);

  const selectedTracker = useMemo(
    () =>
      settlementTrackers.find(
        (t) =>
          t.fromParticipantId === String(fromParticipantId) &&
          t.toParticipantId === String(toParticipantId)
      ) || null,
    [settlementTrackers, fromParticipantId, toParticipantId]
  );

  const hasValidSettlement = Boolean(selectedTracker);
  const remainingAmountPaise = selectedTracker ? selectedTracker.remainingAmountPaise : 0;

  const clearError = (field) => {
    if (fieldErrors[field] || fieldErrors.pair) {
      setFieldErrors((prev) => ({ ...prev, [field]: '', pair: '' }));
    }
  };

  const handlePayerChange = (nextFromId) => {
    setFromParticipantId(nextFromId);
    // Auto-select the first unpaid receiver for this payer if available
    const nextMatch = unpaidTrackers.find((t) => t.fromParticipantId === nextFromId);
    if (nextMatch) {
      setToParticipantId(nextMatch.toParticipantId);
    } else if (nextFromId === toParticipantId) {
      setToParticipantId('');
    }
    setFieldErrors({});
  };

  const handleFillRemaining = () => {
    if (!hasValidSettlement || remainingAmountPaise <= 0) {
      return;
    }
    setAmount(paiseToRupees(remainingAmountPaise).toFixed(2));
    clearError('amount');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) {
      return;
    }

    const { errors, amountPaise } = validateRepaymentForm({
      fromParticipantId,
      toParticipantId,
      amount,
      paymentMethod,
      note,
      remainingAmountPaise,
      hasValidSettlement,
    });

    if (Object.keys(errors).length > 0 || amountPaise === null) {
      setFieldErrors(errors);
      return;
    }

    const payload = {
      tripId,
      fromParticipantId,
      toParticipantId,
      amountPaise,
      paymentMethod,
    };

    const trimmedNote = note.trim();
    if (trimmedNote) {
      payload.note = trimmedNote;
    }

    setFieldErrors({});
    setSubmitError('');
    setIsSubmitting(true);

    try {
      const savedRepayment = await createRepayment(payload);
      onRepaymentRecorded(savedRepayment);
    } catch (err) {
      setSubmitError(err.message || 'Unable to record repayment. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-repayment-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="record-repayment-title" className="modal-title">Record Repayment</h2>
            <p className="modal-subtitle">
              Log a full or partial payment made between trip friends
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={() => !isSubmitting && onClose()}
            disabled={isSubmitting}
            aria-label="Close record repayment modal"
          >
            ×
          </button>
        </div>

        <form className="trip-form" onSubmit={handleSubmit} noValidate>
          <p className="repayment-record-disclaimer" role="note">
            Transplit records repayments but does not transfer money. Complete the payment separately and then record it here.
          </p>

          {submitError && (
            <div className="form-alert" role="alert">
              {submitError}
            </div>
          )}

          {fieldErrors.pair && (
            <div className="form-alert" role="alert">
              {fieldErrors.pair}
            </div>
          )}

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="repayment-from" className="form-label">
                Payer (From)<span className="required-mark">*</span>
              </label>
              <select
                id="repayment-from"
                className={`form-input ${fieldErrors.fromParticipantId ? 'form-input--error' : ''}`}
                value={fromParticipantId}
                onChange={(e) => handlePayerChange(e.target.value)}
              >
                <option value="">Select payer</option>
                {participants.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {fieldErrors.fromParticipantId && (
                <p className="form-error">{fieldErrors.fromParticipantId}</p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="repayment-to" className="form-label">
                Receiver (To)<span className="required-mark">*</span>
              </label>
              <select
                id="repayment-to"
                className={`form-input ${fieldErrors.toParticipantId ? 'form-input--error' : ''}`}
                value={toParticipantId}
                onChange={(e) => {
                  setToParticipantId(e.target.value);
                  clearError('toParticipantId');
                }}
              >
                <option value="">Select receiver</option>
                {participants.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
              {fieldErrors.toParticipantId && (
                <p className="form-error">{fieldErrors.toParticipantId}</p>
              )}
            </div>
          </div>

          {selectedTracker && (
            <div className="repayment-pair-summary" aria-label="Selected settlement balance">
              <div className="repayment-metric-box">
                <span className="repayment-metric-label">Original</span>
                <span className="repayment-metric-value">
                  {formatCurrency(selectedTracker.originalAmountPaise)}
                </span>
              </div>
              <div className="repayment-metric-box">
                <span className="repayment-metric-label">Repaid</span>
                <span className="repayment-metric-value">
                  {formatCurrency(selectedTracker.totalRepaidPaise)}
                </span>
              </div>
              <div className="repayment-metric-box">
                <span className="repayment-metric-label">Remaining</span>
                <span
                  className={`repayment-metric-value ${
                    remainingAmountPaise > 0
                      ? 'repayment-metric-value--remaining'
                      : 'repayment-metric-value--cleared'
                  }`}
                >
                  {formatCurrency(remainingAmountPaise)}
                </span>
              </div>
            </div>
          )}

          <div className="form-row">
            <div className="form-field">
              <div className="form-label-row">
                <label htmlFor="repayment-amount" className="form-label">
                  Amount (₹)<span className="required-mark">*</span>
                </label>
                {hasValidSettlement && remainingAmountPaise > 0 && (
                  <button
                    type="button"
                    className="repayment-fill-btn"
                    onClick={handleFillRemaining}
                  >
                    Fill remaining ({formatCurrency(remainingAmountPaise)})
                  </button>
                )}
              </div>
              <div className="currency-input-wrap">
                <span className="currency-prefix" aria-hidden="true">₹</span>
                <input
                  id="repayment-amount"
                  type="number"
                  step="0.01"
                  min="0"
                  className={`form-input form-input--currency ${fieldErrors.amount ? 'form-input--error' : ''}`}
                  placeholder="e.g., 30 or 88.00"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    clearError('amount');
                  }}
                />
              </div>
              {fieldErrors.amount && <p className="form-error">{fieldErrors.amount}</p>}
            </div>

            <div className="form-field">
              <label htmlFor="repayment-method" className="form-label">
                Payment Method<span className="required-mark">*</span>
              </label>
              <select
                id="repayment-method"
                className={`form-input ${fieldErrors.paymentMethod ? 'form-input--error' : ''}`}
                value={paymentMethod}
                onChange={(e) => {
                  setPaymentMethod(e.target.value);
                  clearError('paymentMethod');
                }}
              >
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
              {fieldErrors.paymentMethod && (
                <p className="form-error">{fieldErrors.paymentMethod}</p>
              )}
            </div>
          </div>

          <div className="form-field">
            <div className="form-label-row">
              <label htmlFor="repayment-note" className="form-label">Note</label>
              <span className="form-optional">Optional ({note.trim().length}/200)</span>
            </div>
            <textarea
              id="repayment-note"
              className={`form-textarea ${fieldErrors.note ? 'form-input--error' : ''}`}
              placeholder="e.g., Paid via GPay after trip..."
              maxLength={200}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                clearError('note');
              }}
            />
            {fieldErrors.note && <p className="form-error">{fieldErrors.note}</p>}
          </div>

          <div className="form-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => !isSubmitting && onClose()}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={isSubmitting || (hasValidSettlement && remainingAmountPaise <= 0)}
            >
              {isSubmitting ? 'Recording...' : 'Record Repayment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default RepaymentForm;
