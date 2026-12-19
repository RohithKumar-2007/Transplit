import { useMemo, useRef, useState } from 'react';
import { createExpense, updateExpense } from '../utils/api';
import { formatCurrency, paiseToRupees, rupeesToPaise } from '../utils/currencyUtils';
import {
  EXPENSE_CATEGORIES,
  getTodayDateInputValue,
  getUtcDateKey,
  validateExpenseForm,
} from '../utils/expenseHelpers';
import {
  calculateItemBreakdown,
  calculateItemizedBill,
  GST_RATES,
  validateItemizedBillForm,
} from '../utils/itemizedCalculations';
import {
  calculateCustomSplit,
  calculateEqualSplit,
  calculateSubsetSplit,
  formatPaiseToRupees,
} from '../utils/splitCalculations';
import { getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/modal.css';
import '../styles/itemizedBillForm.css';

function createEmptyBillItem(idNumber, defaultParticipantIds) {
  return {
    id: `item-${idNumber}`,
    itemName: '',
    basePrice: '',
    gstPercentage: 5,
    participantIds: defaultParticipantIds,
  };
}

function buildInitialCustomShares(participants, editingExpense) {
  const map = {};
  const existingSplitById = new Map(
    (editingExpense?.splits || []).map((s) => [String(s.participantId), s.amountPaise])
  );

  for (const participant of participants) {
    const id = String(participant._id);
    if (editingExpense?.splitType === 'custom' && existingSplitById.has(id)) {
      map[id] = formatPaiseToRupees(existingSplitById.get(id));
    } else {
      map[id] = '';
    }
  }
  return map;
}

function buildInitialBillItems(participants, editingExpense) {
  const allIds = participants.map((p) => String(p._id));
  if (
    editingExpense?.splitType === 'itemized' &&
    Array.isArray(editingExpense.items) &&
    editingExpense.items.length > 0
  ) {
    return editingExpense.items.map((item, idx) => ({
      id: `item-${idx + 1}`,
      itemName: item.itemName || '',
      basePrice: formatPaiseToRupees(item.baseAmountPaise),
      gstPercentage: Number.isInteger(item.gstPercentage) ? item.gstPercentage : 5,
      participantIds: Array.isArray(item.participantIds)
        ? item.participantIds.map(String)
        : allIds,
    }));
  }
  return [createEmptyBillItem(1, allIds)];
}

function computeItemizedPreview(splitType, billItems, allParticipantIds, tripParticipants) {
  if (splitType !== 'itemized') {
    return { itemPreviewById: new Map(), itemizedSummary: null };
  }

  const previews = new Map();
  for (const item of billItems) {
    const basePaise = rupeesToPaise(item.basePrice);
    const gstNum = Number(item.gstPercentage);
    if (
      item.itemName.trim() &&
      basePaise !== null &&
      GST_RATES.includes(gstNum) &&
      Array.isArray(item.participantIds) &&
      item.participantIds.length > 0
    ) {
      try {
        previews.set(
          item.id,
          calculateItemBreakdown({
            itemName: item.itemName,
            baseAmountPaise: basePaise,
            gstPercentage: gstNum,
            participantIds: item.participantIds,
            tripParticipantIds: allParticipantIds,
          })
        );
      } catch {
        // Leave preview unset if incomplete/invalid
      }
    }
  }

  const parsedItems = [];
  for (const item of billItems) {
    const basePaise = rupeesToPaise(item.basePrice);
    const gstNum = Number(item.gstPercentage);
    if (
      !item.itemName.trim() ||
      basePaise === null ||
      !GST_RATES.includes(gstNum) ||
      !Array.isArray(item.participantIds) ||
      item.participantIds.length === 0
    ) {
      return { itemPreviewById: previews, itemizedSummary: null };
    }
    parsedItems.push({
      itemName: item.itemName.trim(),
      baseAmountPaise: basePaise,
      gstPercentage: gstNum,
      participantIds: item.participantIds,
    });
  }

  if (tripParticipants.length === 0 || parsedItems.length === 0) {
    return { itemPreviewById: previews, itemizedSummary: null };
  }

  try {
    const summary = calculateItemizedBill({
      items: parsedItems,
      participants: tripParticipants,
    });
    return { itemPreviewById: previews, itemizedSummary: summary };
  } catch {
    return { itemPreviewById: previews, itemizedSummary: null };
  }
}

function AddExpenseForm({
  trip,
  editingExpense = null,
  onClose,
  onExpenseCreated,
  onExpenseUpdated,
}) {
  const isEditing = Boolean(editingExpense?._id);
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

  const initialDate = useMemo(() => {
    if (isEditing) {
      const utcKey = getUtcDateKey(editingExpense.expenseDate);
      if (utcKey && utcKey !== 'unknown') {
        return utcKey;
      }
    }
    return getTodayDateInputValue();
  }, [isEditing, editingExpense]);

  const initialSelectedIds = useMemo(() => {
    if (isEditing && editingExpense?.splitType === 'subset') {
      const ids = new Set((editingExpense.splits || []).map((s) => String(s.participantId)));
      return allParticipantIds.filter((id) => ids.has(id));
    }
    return allParticipantIds;
  }, [isEditing, editingExpense, allParticipantIds]);

  const [title, setTitle] = useState(editingExpense?.title || '');
  const [amount, setAmount] = useState(
    isEditing && Number.isSafeInteger(editingExpense?.amountPaise)
      ? paiseToRupees(editingExpense.amountPaise).toFixed(2)
      : ''
  );
  const [paidBy, setPaidBy] = useState(
    isEditing && editingExpense?.paidBy
      ? String(editingExpense.paidBy)
      : tripParticipants.length === 1
        ? String(tripParticipants[0]._id)
        : ''
  );
  const [expenseDate, setExpenseDate] = useState(initialDate);
  const [category, setCategory] = useState(editingExpense?.category || 'Other');
  const [splitType, setSplitType] = useState(editingExpense?.splitType || 'equal');
  const [selectedParticipantIds, setSelectedParticipantIds] = useState(initialSelectedIds);
  const [customSharesById, setCustomSharesById] = useState(() =>
    buildInitialCustomShares(tripParticipants, editingExpense)
  );
  const [billItems, setBillItems] = useState(() =>
    buildInitialBillItems(tripParticipants, editingExpense)
  );
  const nextItemIdRef = useRef(billItems.length + 1);

  const [fieldErrors, setFieldErrors] = useState({});
  const [itemErrors, setItemErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [pendingPayload, setPendingPayload] = useState(null);
  const [repaymentResetPrompt, setRepaymentResetPrompt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const parsedAmountPaise = rupeesToPaise(amount);

  // Live custom shares preview & validation
  const customPreview = useMemo(() => {
    if (splitType !== 'custom') {
      return null;
    }

    const perParticipantErrors = {};
    const validEntries = [];
    let assignedPaise = 0;

    for (const participant of tripParticipants) {
      const pid = String(participant._id);
      const raw = String(customSharesById[pid] ?? '').trim();

      if (!raw) {
        validEntries.push({ participantId: pid, amountPaise: 0 });
        continue;
      }

      if (Number.isNaN(Number(raw)) || Number(raw) < 0 || !/^\d+(\.\d{1,2})?$/.test(raw)) {
        perParticipantErrors[pid] = 'Enter a valid non-negative amount (up to 2 decimals).';
        continue;
      }

      const sharePaise = raw === '0' || Number(raw) === 0 ? 0 : rupeesToPaise(raw);
      if (sharePaise === null) {
        perParticipantErrors[pid] = 'Enter a valid amount within supported limits.';
        continue;
      }

      assignedPaise += sharePaise;
      validEntries.push({ participantId: pid, amountPaise: sharePaise });
    }

    const hasInputErrors = Object.keys(perParticipantErrors).length > 0;
    const remainingPaise =
      parsedAmountPaise !== null && !hasInputErrors ? parsedAmountPaise - assignedPaise : null;

    return {
      perParticipantErrors,
      hasInputErrors,
      validEntries,
      assignedPaise,
      remainingPaise,
    };
  }, [splitType, tripParticipants, customSharesById, parsedAmountPaise]);

  // Live itemized bill preview & summary
  const { itemPreviewById, itemizedSummary } = useMemo(
    () => computeItemizedPreview(splitType, billItems, allParticipantIds, tripParticipants),
    [splitType, billItems, allParticipantIds, tripParticipants]
  );

  const splitResult = useMemo(() => {
    if (allParticipantIds.length === 0) {
      return { splits: [], totalAllocatedPaise: 0, error: '' };
    }

    if (splitType === 'itemized') {
      if (!itemizedSummary) {
        return { splits: [], totalAllocatedPaise: 0, error: '' };
      }
      return {
        splits: itemizedSummary.splits,
        totalAllocatedPaise: itemizedSummary.totalAmountPaise,
        error: '',
      };
    }

    if (splitType === 'custom') {
      if (!customPreview || customPreview.hasInputErrors || parsedAmountPaise === null) {
        return { splits: [], totalAllocatedPaise: 0, error: '' };
      }
      const nonZeroEntries = customPreview.validEntries.filter((e) => e.amountPaise > 0);
      if (customPreview.remainingPaise !== 0 || nonZeroEntries.length === 0) {
        return {
          splits: nonZeroEntries,
          totalAllocatedPaise: customPreview.assignedPaise,
          error: '',
        };
      }
      try {
        const splits = calculateCustomSplit(parsedAmountPaise, nonZeroEntries, allParticipantIds);
        return { splits, totalAllocatedPaise: parsedAmountPaise, error: '' };
      } catch (err) {
        return { splits: [], totalAllocatedPaise: 0, error: err.message || 'Invalid custom split.' };
      }
    }

    if (parsedAmountPaise === null) {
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
  }, [
    splitType,
    parsedAmountPaise,
    selectedParticipantIds,
    allParticipantIds,
    customPreview,
    itemizedSummary,
  ]);

  const clearFieldError = (field) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const handleSplitTypeChange = (nextType) => {
    setSplitType(nextType);
    if (nextType === 'equal') {
      setSelectedParticipantIds(allParticipantIds);
    } else if (nextType === 'itemized' && !isEditing && category === 'Other') {
      setCategory('Food');
    }
    setFieldErrors({});
    setItemErrors({});
    setSubmitError('');
  };

  const handleToggleParticipant = (participantId) => {
    setSelectedParticipantIds((prev) => {
      const nextSet = new Set(prev);
      if (nextSet.has(participantId)) {
        nextSet.delete(participantId);
      } else {
        nextSet.add(participantId);
      }
      return allParticipantIds.filter((id) => nextSet.has(id));
    });
    clearFieldError('participants');
  };

  const handleCustomShareChange = (participantId, value) => {
    setCustomSharesById((prev) => ({
      ...prev,
      [participantId]: value,
    }));
    clearFieldError('customShares');
  };

  const handleDistributeEquallyToCustom = () => {
    if (parsedAmountPaise === null || allParticipantIds.length === 0) {
      return;
    }
    const equalSplits = calculateEqualSplit(parsedAmountPaise, allParticipantIds);
    const nextShares = {};
    for (const entry of equalSplits) {
      nextShares[entry.participantId] = formatPaiseToRupees(entry.amountPaise);
    }
    setCustomSharesById(nextShares);
    clearFieldError('customShares');
  };

  const handleBillItemChange = (itemId, field, value) => {
    setBillItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, [field]: value } : item))
    );
    setItemErrors((prev) => {
      if (!prev[itemId]) return prev;
      return {
        ...prev,
        [itemId]: { ...prev[itemId], [field]: '' },
      };
    });
  };

  const handleToggleBillItemParticipant = (itemId, participantId) => {
    setBillItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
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
    setItemErrors((prev) => {
      if (!prev[itemId]) return prev;
      return {
        ...prev,
        [itemId]: { ...prev[itemId], participantIds: '' },
      };
    });
  };

  const handleAddBillItem = () => {
    const newId = nextItemIdRef.current;
    nextItemIdRef.current += 1;
    setBillItems((prev) => [...prev, createEmptyBillItem(newId, allParticipantIds)]);
  };

  const handleRemoveBillItem = (itemId) => {
    if (billItems.length <= 1) {
      return;
    }
    setBillItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const handleCancel = () => {
    if (isSubmitting) {
      return;
    }
    onClose();
  };

  useModalEscape(true, handleCancel, isSubmitting);

  const submitPayloadToServer = async (payload) => {
    setSubmitError('');
    setIsSubmitting(true);

    try {
      if (isEditing) {
        const savedExpense = await updateExpense(trip._id, editingExpense._id, payload);
        if (onExpenseUpdated) {
          await onExpenseUpdated(savedExpense, {
            repaymentsReset: Boolean(payload.resetRepayments),
          });
        }
      } else {
        const savedExpense = await createExpense(trip._id, payload);
        if (onExpenseCreated) {
          await onExpenseCreated(savedExpense);
        }
      }
    } catch (err) {
      if (isEditing && err.requiresRepaymentReset) {
        setPendingPayload(payload);
        setRepaymentResetPrompt(err.message);
      } else {
        setSubmitError(err.message || 'Unable to save expense. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) {
      return;
    }

    if (splitType === 'itemized') {
      const { errors, parsedItems } = validateItemizedBillForm({
        title,
        paidBy,
        expenseDate,
        notes: '',
        items: billItems,
        tripParticipants,
      });

      const hasTopErrors = Boolean(errors.title || errors.paidBy || errors.expenseDate || errors.items);
      const hasItemErrors = Object.keys(errors.itemErrors || {}).length > 0;
      if (hasTopErrors || hasItemErrors) {
        setFieldErrors({
          title: errors.title || '',
          paidBy: errors.paidBy || '',
          expenseDate: errors.expenseDate || '',
          items: errors.items || '',
        });
        setItemErrors(errors.itemErrors || {});
        return;
      }

      try {
        const calculated = calculateItemizedBill({
          items: parsedItems,
          participants: tripParticipants,
        });

        setFieldErrors({});
        setItemErrors({});

        await submitPayloadToServer({
          title: title.trim(),
          amountPaise: calculated.totalAmountPaise,
          paidBy,
          splitType: 'itemized',
          category,
          expenseDate,
          items: calculated.items.map((item) => ({
            itemName: item.itemName,
            baseAmountPaise: item.baseAmountPaise,
            gstPercentage: item.gstPercentage,
            gstAmountPaise: item.gstAmountPaise,
            totalAmountPaise: item.totalAmountPaise,
            participantIds: item.participantIds,
            individualShares: item.individualShares,
          })),
          splits: calculated.splits,
        });
      } catch (err) {
        setSubmitError(err.message || 'Unable to calculate itemized bill.');
      }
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
      notes: '',
      tripParticipants,
    });

    if (splitType === 'custom' && customPreview) {
      if (customPreview.hasInputErrors) {
        errors.customShares = 'Fix invalid participant share amounts below.';
      } else if (parsedAmountPaise !== null && customPreview.remainingPaise !== 0) {
        errors.customShares =
          customPreview.remainingPaise > 0
            ? `Assign the remaining ${formatCurrency(customPreview.remainingPaise)} so shares match total.`
            : `Custom shares exceed total by ${formatCurrency(Math.abs(customPreview.remainingPaise))}.`;
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    const amountPaise = rupeesToPaise(amount);
    if (
      splitResult.error ||
      splitResult.splits.length === 0 ||
      splitResult.totalAllocatedPaise !== amountPaise
    ) {
      setFieldErrors({
        ...errors,
        participants: splitResult.error || 'Split calculation does not match total amount.',
      });
      return;
    }

    setFieldErrors({});
    await submitPayloadToServer({
      title: title.trim(),
      amountPaise,
      paidBy,
      splitType,
      category,
      expenseDate,
      splits: splitResult.splits,
    });
  };

  const excludedParticipants =
    splitType === 'subset'
      ? tripParticipants.filter((p) => !selectedParticipantIds.includes(String(p._id)))
      : [];
  const trimmedDestination = typeof trip?.destination === 'string' ? trip.destination.trim() : '';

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
            <h2 id="add-expense-title" className="modal-title">
              {isEditing ? 'Edit Expense' : 'Add Expense'}
            </h2>
            <p className="modal-subtitle">
              {trip?.name}
              {trimmedDestination ? ` · ${trimmedDestination}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={handleCancel}
            disabled={isSubmitting}
            aria-label={isEditing ? 'Close edit expense modal' : 'Close add expense modal'}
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

          {repaymentResetPrompt && pendingPayload && (
            <div className="form-warning-box" role="alertdialog" aria-label="Confirm repayment reset">
              <p className="form-warning-title">Recorded repayments exist for this trip</p>
              <p className="form-warning-text">{repaymentResetPrompt}</p>
              <div className="form-warning-actions">
                <button
                  type="button"
                  className="btn-secondary-sm"
                  disabled={isSubmitting}
                  onClick={() => {
                    setPendingPayload(null);
                    setRepaymentResetPrompt('');
                  }}
                >
                  Keep Existing Repayments
                </button>
                <button
                  type="button"
                  className="btn-danger-sm"
                  disabled={isSubmitting}
                  onClick={() =>
                    submitPayloadToServer({ ...pendingPayload, resetRepayments: true })
                  }
                >
                  {isSubmitting ? 'Saving...' : 'Clear Repayments & Save Changes'}
                </button>
              </div>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="expense-title" className="form-label">
              Expense description<span className="required-mark">*</span>
            </label>
            <input
              id="expense-title"
              type="text"
              className={`form-input ${fieldErrors.title ? 'form-input--error' : ''}`}
              placeholder="e.g., Dinner at Mall Road or Taxi fare"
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
                {splitType === 'itemized' ? 'Calculated Total (₹)' : 'Amount (₹)'}
                <span className="required-mark">*</span>
              </label>
              <div className="currency-input-wrap">
                <span className="currency-prefix" aria-hidden="true">₹</span>
                <input
                  id="expense-amount"
                  type="number"
                  step="0.01"
                  min="0"
                  readOnly={splitType === 'itemized'}
                  className={`form-input form-input--currency ${
                    splitType === 'itemized' ? 'form-input--readonly' : ''
                  } ${fieldErrors.amount ? 'form-input--error' : ''}`}
                  placeholder={splitType === 'itemized' ? 'Auto-summed from items' : 'e.g., 400 or 100.50'}
                  value={
                    splitType === 'itemized'
                      ? itemizedSummary
                        ? paiseToRupees(itemizedSummary.totalAmountPaise).toFixed(2)
                        : ''
                      : amount
                  }
                  onChange={(e) => {
                    setAmount(e.target.value);
                    clearFieldError('amount');
                  }}
                />
              </div>
              {fieldErrors.amount && <p className="form-error">{fieldErrors.amount}</p>}
            </div>

            <div className="form-field">
              <label htmlFor="expense-paid-by" className="form-label">
                Paid by<span className="required-mark">*</span>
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
                    ? 'Add friends to this trip first'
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

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="expense-date" className="form-label">
                Expense date<span className="required-mark">*</span>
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
              <label htmlFor="expense-category" className="form-label">
                Category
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

          <div className="form-field">
            <span className="form-label">
              Split method<span className="required-mark">*</span>
            </span>
            <div className="split-type-grid" role="radiogroup" aria-label="Split method">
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
                  <div className="split-option-title">Equal split</div>
                  <div className="split-option-desc">Split equally among everyone.</div>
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
                  <div className="split-option-title">Selected participants</div>
                  <div className="split-option-desc">Equal split among chosen friends.</div>
                </div>
              </label>

              <label
                className={`split-option ${splitType === 'custom' ? 'split-option--selected' : ''}`}
              >
                <input
                  type="radio"
                  name="splitType"
                  value="custom"
                  checked={splitType === 'custom'}
                  onChange={() => handleSplitTypeChange('custom')}
                />
                <div>
                  <div className="split-option-title">Custom shares</div>
                  <div className="split-option-desc">Enter exact amount per person.</div>
                </div>
              </label>

              <label
                className={`split-option ${splitType === 'itemized' ? 'split-option--selected' : ''}`}
              >
                <input
                  type="radio"
                  name="splitType"
                  value="itemized"
                  checked={splitType === 'itemized'}
                  onChange={() => handleSplitTypeChange('itemized')}
                />
                <div>
                  <div className="split-option-title">Itemized bill (optional)</div>
                  <div className="split-option-desc">Add restaurant items &amp; GST rates.</div>
                </div>
              </label>
            </div>
            {fieldErrors.splitType && <p className="form-error">{fieldErrors.splitType}</p>}
          </div>

          {splitType === 'subset' && (
            <div className="form-field">
              <div className="form-label-row">
                <span className="form-label">Select participants</span>
                <span className="selected-count-badge">
                  {selectedParticipantIds.length} of {tripParticipants.length} selected
                </span>
              </div>

              {tripParticipants.length === 0 ? (
                <div className="participants-state">
                  <p className="state-description">
                    Add friends to this trip first before choosing participants.
                  </p>
                </div>
              ) : (
                <div className="subset-participants-grid">
                  {tripParticipants.map((participant) => {
                    const pid = String(participant._id);
                    const isChecked = selectedParticipantIds.includes(pid);

                    return (
                      <label
                        key={pid}
                        className={`subset-checkbox-card ${isChecked ? 'subset-checkbox-card--checked' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleParticipant(pid)}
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
          )}

          {splitType === 'custom' && (
            <div className="form-field">
              <div className="form-label-row">
                <span className="form-label">Enter custom share per participant</span>
                {parsedAmountPaise !== null && tripParticipants.length > 0 && (
                  <button
                    type="button"
                    className="btn-secondary-sm"
                    onClick={handleDistributeEquallyToCustom}
                  >
                    Fill equally
                  </button>
                )}
              </div>

              {tripParticipants.length === 0 ? (
                <div className="participants-state">
                  <p className="state-description">
                    Add friends to this trip first before assigning custom shares.
                  </p>
                </div>
              ) : (
                <div className="custom-shares-list">
                  {tripParticipants.map((participant) => {
                    const pid = String(participant._id);
                    const rowError = customPreview?.perParticipantErrors?.[pid] || '';
                    return (
                      <div key={pid} className="custom-share-row">
                        <label htmlFor={`custom-share-${pid}`} className="custom-share-person">
                          <span className="participant-avatar participant-avatar--sm" aria-hidden="true">
                            {getParticipantInitials(participant.name)}
                          </span>
                          <span>{participant.name}</span>
                        </label>
                        <div className="custom-share-input-col">
                          <div className="currency-input-wrap">
                            <span className="currency-prefix" aria-hidden="true">₹</span>
                            <input
                              id={`custom-share-${pid}`}
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              className={`form-input form-input--currency ${
                                rowError ? 'form-input--error' : ''
                              }`}
                              value={customSharesById[pid] ?? ''}
                              onChange={(e) => handleCustomShareChange(pid, e.target.value)}
                            />
                          </div>
                          {rowError && <p className="form-error">{rowError}</p>}
                        </div>
                      </div>
                    );
                  })}

                  {customPreview && parsedAmountPaise !== null && !customPreview.hasInputErrors && (
                    <div
                      className={`custom-share-status ${
                        customPreview.remainingPaise === 0
                          ? 'custom-share-status--matched'
                          : 'custom-share-status--mismatch'
                      }`}
                    >
                      <span>Assigned: {formatCurrency(customPreview.assignedPaise)}</span>
                      <span>
                        {customPreview.remainingPaise === 0
                          ? 'Matches total'
                          : customPreview.remainingPaise > 0
                            ? `Remaining: ${formatCurrency(customPreview.remainingPaise)}`
                            : `Over by: ${formatCurrency(Math.abs(customPreview.remainingPaise))}`}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {fieldErrors.customShares && <p className="form-error">{fieldErrors.customShares}</p>}
            </div>
          )}

          {splitType === 'itemized' && (
            <div className="form-field">
              <div className="form-label-row">
                <span className="form-label">Bill items &amp; GST</span>
                <button
                  type="button"
                  className="btn-secondary-sm"
                  onClick={handleAddBillItem}
                >
                  + Add Item
                </button>
              </div>
              {fieldErrors.items && <p className="form-error">{fieldErrors.items}</p>}

              <div className="itemized-items-list">
                {billItems.map((item, idx) => {
                  const err = itemErrors[item.id] || {};
                  const preview = itemPreviewById.get(item.id);
                  return (
                    <div key={item.id} className="itemized-item-card">
                      <div className="itemized-item-card-header">
                        <span className="itemized-item-index">Item {idx + 1}</span>
                        {billItems.length > 1 && (
                          <button
                            type="button"
                            className="btn-remove-sm"
                            onClick={() => handleRemoveBillItem(item.id)}
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      <div className="itemized-item-fields">
                        <div className="form-field">
                          <label htmlFor={`item-name-${item.id}`} className="form-label">
                            Item name<span className="required-mark">*</span>
                          </label>
                          <input
                            id={`item-name-${item.id}`}
                            type="text"
                            maxLength={100}
                            className={`form-input ${err.itemName ? 'form-input--error' : ''}`}
                            placeholder="e.g., Paneer Tikka"
                            value={item.itemName}
                            onChange={(e) => handleBillItemChange(item.id, 'itemName', e.target.value)}
                          />
                          {err.itemName && <p className="form-error">{err.itemName}</p>}
                        </div>

                        <div className="form-field">
                          <label htmlFor={`item-price-${item.id}`} className="form-label">
                            Base price (₹)<span className="required-mark">*</span>
                          </label>
                          <input
                            id={`item-price-${item.id}`}
                            type="number"
                            step="0.01"
                            min="0"
                            className={`form-input ${err.basePrice ? 'form-input--error' : ''}`}
                            placeholder="e.g., 300"
                            value={item.basePrice}
                            onChange={(e) => handleBillItemChange(item.id, 'basePrice', e.target.value)}
                          />
                          {err.basePrice && <p className="form-error">{err.basePrice}</p>}
                        </div>

                        <div className="form-field">
                          <label htmlFor={`item-gst-${item.id}`} className="form-label">
                            GST %
                          </label>
                          <select
                            id={`item-gst-${item.id}`}
                            className={`form-input ${err.gstPercentage ? 'form-input--error' : ''}`}
                            value={item.gstPercentage}
                            onChange={(e) =>
                              handleBillItemChange(item.id, 'gstPercentage', Number(e.target.value))
                            }
                          >
                            {GST_RATES.map((rate) => (
                              <option key={rate} value={rate}>
                                {rate}%
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="form-field">
                        <span className="form-label">Shared by</span>
                        <div className="itemized-item-participants">
                          {tripParticipants.map((participant) => {
                            const pid = String(participant._id);
                            const isChecked = item.participantIds.includes(pid);
                            return (
                              <label
                                key={pid}
                                className={`item-participant-chip ${
                                  isChecked ? 'item-participant-chip--checked' : ''
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleBillItemParticipant(item.id, pid)}
                                />
                                <span>{participant.name}</span>
                              </label>
                            );
                          })}
                        </div>
                        {err.participantIds && (
                          <p className="form-error">{err.participantIds}</p>
                        )}
                      </div>

                      {preview && (
                        <div className="itemized-item-preview">
                          <div className="itemized-preview-row">
                            <span>Base: {formatCurrency(preview.baseAmountPaise)}</span>
                            <span>GST ({preview.gstPercentage}%): {formatCurrency(preview.gstAmountPaise)}</span>
                            <span className="itemized-preview-total">
                              Total: {formatCurrency(preview.totalAmountPaise)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {itemizedSummary && (
                <div className="itemized-bill-totals">
                  <span>Base: {formatCurrency(itemizedSummary.baseTotalPaise)}</span>
                  <span>GST: {formatCurrency(itemizedSummary.gstTotalPaise)}</span>
                  <strong>Bill Total: {formatCurrency(itemizedSummary.totalAmountPaise)}</strong>
                </div>
              )}
            </div>
          )}

          {splitType === 'equal' && fieldErrors.participants && (
            <p className="form-error">{fieldErrors.participants}</p>
          )}

          <div className="split-breakdown" aria-label="Calculated shares preview">
            <div className="split-breakdown-header">
              <h3 className="split-breakdown-title">Each friend pays</h3>
              {splitResult.splits.length > 0 && (
                <span className="split-breakdown-badge">
                  {splitResult.splits.length} {splitResult.splits.length === 1 ? 'person' : 'people'}
                </span>
              )}
            </div>

            {tripParticipants.length === 0 ? (
              <p className="split-breakdown-empty">
                Add friends to this trip to calculate shares.
              </p>
            ) : splitType === 'subset' && selectedParticipantIds.length === 0 ? (
              <p className="split-breakdown-empty">
                Select at least one participant above to calculate shares.
              </p>
            ) : splitType === 'itemized' && !itemizedSummary ? (
              <p className="split-breakdown-empty">
                Complete item names, prices, and friends above to calculate shares.
              </p>
            ) : splitType !== 'itemized' && parsedAmountPaise === null ? (
              <p className="split-breakdown-empty">
                Enter an amount above to preview each friend&apos;s share.
              </p>
            ) : splitResult.error ? (
              <div className="form-alert" role="alert">
                {splitResult.error}
              </div>
            ) : splitType === 'custom' && customPreview?.remainingPaise !== 0 ? (
              <p className="split-breakdown-empty">
                Assign the exact total amount above to preview finalized shares.
              </p>
            ) : (
              <>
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
                  <span>Total</span>
                  <span>{formatCurrency(splitResult.totalAllocatedPaise)}</span>
                </div>
              </>
            )}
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
              disabled={isSubmitting || tripParticipants.length === 0}
            >
              {isSubmitting
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AddExpenseForm;
