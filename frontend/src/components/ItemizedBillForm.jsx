import { useMemo, useRef, useState } from 'react';
import { createExpense } from '../utils/api';
import { formatCurrency, rupeesToPaise } from '../utils/currencyUtils';
import { getTodayDateInputValue } from '../utils/expenseHelpers';
import {
  calculateItemBreakdown,
  calculateItemizedBill,
  GST_RATES,
  validateItemizedBillForm,
} from '../utils/itemizedCalculations';
import { getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/modal.css';
import '../styles/itemizedBillForm.css';

function createEmptyItem(idNumber, defaultParticipantIds) {
  return {
    id: `item-${idNumber}`,
    itemName: '',
    basePrice: '',
    gstPercentage: 5,
    participantIds: defaultParticipantIds,
  };
}

function ItemizedBillForm({ trip, onClose, onExpenseCreated }) {
  const tripParticipants = useMemo(
    () => (Array.isArray(trip?.participants) ? trip.participants : []),
    [trip]
  );
  const allParticipantIds = useMemo(
    () => tripParticipants.map((p) => String(p._id)),
    [tripParticipants]
  );
  const participantNameById = useMemo(
    () => new Map(tripParticipants.map((p) => [String(p._id), p.name])),
    [tripParticipants]
  );

  const nextItemIdRef = useRef(2);

  const [title, setTitle] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayDateInputValue);
  const [items, setItems] = useState(() => [createEmptyItem(1, allParticipantIds)]);
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState({ itemErrors: {} });
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { itemPreviewById, billSummary } = useMemo(() => {
    const previews = new Map();

    for (const item of items) {
      const basePaise = rupeesToPaise(item.basePrice);
      const gstNum = Number(item.gstPercentage);
      if (
        !item.itemName.trim() ||
        basePaise === null ||
        !GST_RATES.includes(gstNum) ||
        item.participantIds.length === 0
      ) {
        continue;
      }

      try {
        const preview = calculateItemBreakdown({
          itemName: item.itemName,
          baseAmountPaise: basePaise,
          gstPercentage: gstNum,
          participantIds: item.participantIds,
          tripParticipantIds: allParticipantIds,
        });
        previews.set(item.id, preview);
      } catch {
        // Ignore incomplete drafts in live preview
      }
    }

    if (tripParticipants.length === 0 || items.length === 0) {
      return { itemPreviewById: previews, billSummary: { ready: false, error: '' } };
    }

    const readyItems = [];
    for (const item of items) {
      const preview = previews.get(item.id);
      if (!preview) {
        return { itemPreviewById: previews, billSummary: { ready: false, error: '' } };
      }
      readyItems.push({
        itemName: preview.itemName,
        baseAmountPaise: preview.baseAmountPaise,
        gstPercentage: preview.gstPercentage,
        participantIds: preview.participantIds,
      });
    }

    try {
      const result = calculateItemizedBill({
        items: readyItems,
        participants: tripParticipants,
      });
      return { itemPreviewById: previews, billSummary: { ready: true, error: '', ...result } };
    } catch (err) {
      return {
        itemPreviewById: previews,
        billSummary: { ready: false, error: err.message || 'Unable to compute bill summary.' },
      };
    }
  }, [items, allParticipantIds, tripParticipants]);

  const clearBillError = (field) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const clearItemError = (itemId, field) => {
    if (fieldErrors.itemErrors?.[itemId]?.[field]) {
      setFieldErrors((prev) => ({
        ...prev,
        itemErrors: {
          ...prev.itemErrors,
          [itemId]: {
            ...prev.itemErrors[itemId],
            [field]: '',
          },
        },
      }));
    }
  };

  const handleAddItem = () => {
    const nextId = nextItemIdRef.current;
    nextItemIdRef.current += 1;
    setItems((prev) => [...prev, createEmptyItem(nextId, allParticipantIds)]);
    clearBillError('items');
  };

  const handleRemoveItem = (itemId) => {
    if (items.length <= 1) {
      return;
    }
    setItems((prev) => prev.filter((item) => item.id !== itemId));
    setFieldErrors((prev) => {
      const nextItemErrors = { ...(prev.itemErrors || {}) };
      delete nextItemErrors[itemId];
      return { ...prev, itemErrors: nextItemErrors };
    });
  };

  const handleUpdateItemField = (itemId, field, value) => {
    setItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, [field]: value } : item))
    );
    clearItemError(itemId, field);
  };

  const handleToggleItemParticipant = (itemId, participantId) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) {
          return item;
        }
        const nextSet = new Set(item.participantIds);
        if (nextSet.has(participantId)) {
          nextSet.delete(participantId);
        } else {
          nextSet.add(participantId);
        }
        return {
          ...item,
          participantIds: allParticipantIds.filter((id) => nextSet.has(id)),
        };
      })
    );
    clearItemError(itemId, 'participantIds');
  };

  const handleSelectAllForItem = (itemId) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) {
          return item;
        }
        const allSelected = item.participantIds.length === allParticipantIds.length;
        return {
          ...item,
          participantIds: allSelected ? [] : allParticipantIds,
        };
      })
    );
    clearItemError(itemId, 'participantIds');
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

    const { errors, parsedItems } = validateItemizedBillForm({
      title,
      paidBy,
      expenseDate,
      notes,
      items,
      tripParticipants,
    });

    const hasTopErrors = Boolean(errors.title || errors.paidBy || errors.expenseDate || errors.notes || errors.items);
    const hasItemErrors = Object.keys(errors.itemErrors || {}).length > 0;

    if (hasTopErrors || hasItemErrors) {
      setFieldErrors(errors);
      return;
    }

    let calculatedBill;
    try {
      calculatedBill = calculateItemizedBill({
        items: parsedItems,
        participants: tripParticipants,
      });
    } catch (err) {
      setSubmitError(err.message || 'Unable to calculate itemized bill.');
      return;
    }

    const payload = {
      title: title.trim(),
      amountPaise: calculatedBill.totalAmountPaise,
      paidBy,
      splitType: 'itemized',
      category: 'Food',
      expenseDate,
      splits: calculatedBill.splits,
      items: calculatedBill.items,
    };

    const trimmedNotes = notes.trim();
    if (trimmedNotes) {
      payload.notes = trimmedNotes;
    }

    setFieldErrors({ itemErrors: {} });
    setSubmitError('');
    setIsSubmitting(true);

    try {
      const savedExpense = await createExpense(trip._id, payload);
      onExpenseCreated(savedExpense);
    } catch (err) {
      setSubmitError(err.message || 'Unable to save restaurant bill. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="itemized-bill-title"
    >
      <div className="modal-card modal-card--itemized">
        <div className="modal-header">
          <div>
            <h2 id="itemized-bill-title" className="modal-title">Add Itemized Restaurant Bill</h2>
            <p className="modal-subtitle">
              {trip?.name} · {trip?.destination}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={handleCancel}
            disabled={isSubmitting}
            aria-label="Close itemized bill modal"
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

          {/* Restaurant / Bill Header */}
          <div className="form-field">
            <label htmlFor="bill-title" className="form-label">
              Restaurant / Bill Title<span className="required-mark">*</span>
            </label>
            <input
              id="bill-title"
              type="text"
              className={`form-input ${fieldErrors.title ? 'form-input--error' : ''}`}
              placeholder="e.g., Bomdila Restaurant"
              maxLength={100}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                clearBillError('title');
              }}
            />
            {fieldErrors.title && <p className="form-error">{fieldErrors.title}</p>}
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="bill-paid-by" className="form-label">
                Paid By<span className="required-mark">*</span>
              </label>
              <select
                id="bill-paid-by"
                className={`form-input ${fieldErrors.paidBy ? 'form-input--error' : ''}`}
                value={paidBy}
                disabled={tripParticipants.length === 0}
                onChange={(e) => {
                  setPaidBy(e.target.value);
                  clearBillError('paidBy');
                }}
              >
                <option value="">
                  {tripParticipants.length === 0 ? 'No participants in this trip' : 'Select who paid'}
                </option>
                {tripParticipants.map((participant) => (
                  <option key={participant._id} value={participant._id}>
                    {participant.name}
                  </option>
                ))}
              </select>
              {fieldErrors.paidBy && <p className="form-error">{fieldErrors.paidBy}</p>}
            </div>

            <div className="form-field">
              <label htmlFor="bill-date" className="form-label">
                Bill Date<span className="required-mark">*</span>
              </label>
              <input
                id="bill-date"
                type="date"
                className={`form-input ${fieldErrors.expenseDate ? 'form-input--error' : ''}`}
                value={expenseDate}
                onChange={(e) => {
                  setExpenseDate(e.target.value);
                  clearBillError('expenseDate');
                }}
              />
              {fieldErrors.expenseDate && <p className="form-error">{fieldErrors.expenseDate}</p>}
            </div>
          </div>

          {/* Bill Items */}
          <div className="form-field">
            <div className="itemized-section-header">
              <span className="form-label">
                Food Items &amp; GST ({items.length})<span className="required-mark">*</span>
              </span>
              <button
                type="button"
                className="btn-add-item"
                onClick={handleAddItem}
              >
                + Add Item
              </button>
            </div>

            {fieldErrors.items && <p className="form-error">{fieldErrors.items}</p>}

            <div className="itemized-items-list">
              {items.map((item, index) => {
                const itemErr = fieldErrors.itemErrors?.[item.id] || {};
                const preview = itemPreviewById.get(item.id);
                const allSelected =
                  allParticipantIds.length > 0 &&
                  item.participantIds.length === allParticipantIds.length;

                return (
                  <div key={item.id} className="itemized-item-card">
                    <div className="itemized-item-header">
                      <span className="itemized-item-badge">Item {index + 1}</span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          className="btn-remove-sm"
                          onClick={() => handleRemoveItem(item.id)}
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="itemized-item-grid">
                      <div className="form-field">
                        <label htmlFor={`${item.id}-name`} className="form-label">
                          Item Name<span className="required-mark">*</span>
                        </label>
                        <input
                          id={`${item.id}-name`}
                          type="text"
                          className={`form-input ${itemErr.itemName ? 'form-input--error' : ''}`}
                          placeholder="e.g., Thukpa"
                          maxLength={100}
                          value={item.itemName}
                          onChange={(e) =>
                            handleUpdateItemField(item.id, 'itemName', e.target.value)
                          }
                        />
                        {itemErr.itemName && <p className="form-error">{itemErr.itemName}</p>}
                      </div>

                      <div className="form-field">
                        <label htmlFor={`${item.id}-price`} className="form-label">
                          Base Price (₹)<span className="required-mark">*</span>
                        </label>
                        <div className="currency-input-wrap">
                          <span className="currency-prefix" aria-hidden="true">₹</span>
                          <input
                            id={`${item.id}-price`}
                            type="number"
                            step="0.01"
                            min="0"
                            className={`form-input form-input--currency ${itemErr.basePrice ? 'form-input--error' : ''}`}
                            placeholder="e.g., 600"
                            value={item.basePrice}
                            onChange={(e) =>
                              handleUpdateItemField(item.id, 'basePrice', e.target.value)
                            }
                          />
                        </div>
                        {itemErr.basePrice && <p className="form-error">{itemErr.basePrice}</p>}
                      </div>

                      <div className="form-field">
                        <label htmlFor={`${item.id}-gst`} className="form-label">
                          GST Rate<span className="required-mark">*</span>
                        </label>
                        <select
                          id={`${item.id}-gst`}
                          className={`form-input ${itemErr.gstPercentage ? 'form-input--error' : ''}`}
                          value={item.gstPercentage}
                          onChange={(e) =>
                            handleUpdateItemField(item.id, 'gstPercentage', Number(e.target.value))
                          }
                        >
                          {GST_RATES.map((rate) => (
                            <option key={rate} value={rate}>
                              {rate}% GST
                            </option>
                          ))}
                        </select>
                        {itemErr.gstPercentage && (
                          <p className="form-error">{itemErr.gstPercentage}</p>
                        )}
                      </div>
                    </div>

                    <div className="form-field">
                      <div className="itemized-participants-header">
                        <span className="form-label">
                          Shared By ({item.participantIds.length} of {tripParticipants.length})
                          <span className="required-mark">*</span>
                        </span>
                        {tripParticipants.length > 0 && (
                          <button
                            type="button"
                            className="btn-select-all-link"
                            onClick={() => handleSelectAllForItem(item.id)}
                          >
                            {allSelected ? 'Clear all' : 'Select all'}
                          </button>
                        )}
                      </div>

                      {tripParticipants.length === 0 ? (
                        <p className="split-breakdown-empty">
                          Add friends to this trip first via Manage Friends.
                        </p>
                      ) : (
                        <div className="subset-participants-grid">
                          {tripParticipants.map((participant) => {
                            const pid = String(participant._id);
                            const isChecked = item.participantIds.includes(pid);

                            return (
                              <label
                                key={pid}
                                className={`subset-checkbox-card ${isChecked ? 'subset-checkbox-card--checked' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleItemParticipant(item.id, pid)}
                                />
                                <span
                                  className="participant-avatar participant-avatar--sm"
                                  aria-hidden="true"
                                >
                                  {getParticipantInitials(participant.name)}
                                </span>
                                <span className="subset-participant-name">{participant.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {itemErr.participantIds && (
                        <p className="form-error">{itemErr.participantIds}</p>
                      )}
                    </div>

                    {preview && (
                      <div className="itemized-item-preview">
                        <div className="itemized-preview-row">
                          <span>
                            Base: {formatCurrency(preview.baseAmountPaise)} + GST (
                            {preview.gstPercentage}%): {formatCurrency(preview.gstAmountPaise)}
                          </span>
                          <span className="itemized-preview-total">
                            Item Total: {formatCurrency(preview.totalAmountPaise)}
                          </span>
                        </div>
                        <div className="itemized-preview-shares">
                          Shares:{' '}
                          {preview.individualShares
                            .map(
                              (s) =>
                                `${participantNameById.get(s.participantId) || 'Friend'} ${formatCurrency(s.amountPaise)}`
                            )
                            .join(' · ')}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Complete Restaurant Bill Summary */}
          <div className="split-breakdown" aria-label="Restaurant Bill Summary">
            <div className="split-breakdown-header">
              <div>
                <h3 className="split-breakdown-title">Restaurant Bill Summary</h3>
                {title.trim() && billSummary.ready && (
                  <p className="split-breakdown-meta">
                    {title.trim()} · {billSummary.items.length}{' '}
                    {billSummary.items.length === 1 ? 'item' : 'items'}
                  </p>
                )}
              </div>
              {billSummary.ready && (
                <span className="split-breakdown-badge">
                  Total {formatCurrency(billSummary.totalAmountPaise)}
                </span>
              )}
            </div>

            {billSummary.error ? (
              <div className="form-alert" role="alert">{billSummary.error}</div>
            ) : !billSummary.ready ? (
              <p className="split-breakdown-empty">
                Complete each item&apos;s name, base price, GST rate, and friends to preview shares.
              </p>
            ) : (
              <>
                <div className="itemized-summary-totals">
                  <div className="itemized-summary-stat">
                    <span className="itemized-summary-label">Base Subtotal</span>
                    <span className="itemized-summary-value">
                      {formatCurrency(billSummary.baseTotalPaise)}
                    </span>
                  </div>
                  <div className="itemized-summary-stat">
                    <span className="itemized-summary-label">Total GST</span>
                    <span className="itemized-summary-value">
                      {formatCurrency(billSummary.gstTotalPaise)}
                    </span>
                  </div>
                  <div className="itemized-summary-stat">
                    <span className="itemized-summary-label">Bill Total</span>
                    <span className="itemized-summary-value">
                      {formatCurrency(billSummary.totalAmountPaise)}
                    </span>
                  </div>
                </div>

                <ul className="split-breakdown-list">
                  {billSummary.participantTotals.map((member) => (
                    <li key={member.participantId} className="split-breakdown-row">
                      <span className="split-breakdown-name">{member.name}</span>
                      <span className="split-breakdown-amount">
                        {formatCurrency(member.amountPaise)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="split-breakdown-total">
                  <span>Total allocated across friends</span>
                  <span>{formatCurrency(billSummary.totalAmountPaise)}</span>
                </div>
              </>
            )}
          </div>

          <div className="form-field">
            <div className="form-label-row">
              <label htmlFor="bill-notes" className="form-label">Notes</label>
              <span className="form-optional">Optional ({notes.trim().length}/300)</span>
            </div>
            <textarea
              id="bill-notes"
              className={`form-textarea ${fieldErrors.notes ? 'form-input--error' : ''}`}
              placeholder="Any extra notes about this restaurant bill..."
              maxLength={300}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                clearBillError('notes');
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
              {isSubmitting ? 'Saving...' : 'Save Restaurant Bill'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ItemizedBillForm;
