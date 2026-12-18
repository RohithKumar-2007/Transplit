import { useState } from 'react';
import { createTrip } from '../utils/api';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/modal.css';

function CreateTripForm({ isOpen, onClose, onTripCreated }) {
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [description, setDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetForm = () => {
    setName('');
    setDestination('');
    setStartDate('');
    setEndDate('');
    setDescription('');
    setFieldErrors({});
    setSubmitError('');
  };

  const handleCancel = () => {
    if (isSubmitting) {
      return;
    }
    resetForm();
    onClose();
  };

  useModalEscape(isOpen, handleCancel, isSubmitting);

  if (!isOpen) {
    return null;
  }

  const clearFieldError = (field) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const validateForm = () => {
    const errors = {};
    const trimmedName = name.trim();
    const trimmedDestination = destination.trim();
    const trimmedDescription = description.trim();

    if (!trimmedName) {
      errors.name = 'Trip name is required.';
    } else if (trimmedName.length < 2) {
      errors.name = 'Trip name must be at least 2 characters.';
    } else if (trimmedName.length > 80) {
      errors.name = 'Trip name cannot exceed 80 characters.';
    }

    if (!trimmedDestination) {
      errors.destination = 'Destination is required.';
    }

    if (!startDate) {
      errors.startDate = 'Start date is required.';
    }

    if (!endDate) {
      errors.endDate = 'End date is required.';
    } else if (startDate && endDate < startDate) {
      errors.endDate = 'End date cannot be earlier than start date.';
    }

    if (trimmedDescription.length > 500) {
      errors.description = 'Description cannot exceed 500 characters.';
    }

    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isSubmitting) {
      return;
    }

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError('');
    setIsSubmitting(true);

    try {
      await createTrip({
        name: name.trim(),
        destination: destination.trim(),
        startDate,
        endDate,
        description: description.trim(),
        participants: [],
      });

      resetForm();
      await onTripCreated();
    } catch (err) {
      setSubmitError(err.message || 'Failed to create trip. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-trip-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="create-trip-title" className="modal-title">Create New Trip</h2>
            <p className="modal-subtitle">Add trip details to start organizing your group travel.</p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={handleCancel}
            disabled={isSubmitting}
            aria-label="Close create trip form"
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
            <label htmlFor="trip-name" className="form-label">
              Trip Name<span className="required-mark">*</span>
            </label>
            <input
              id="trip-name"
              type="text"
              className={`form-input ${fieldErrors.name ? 'form-input--error' : ''}`}
              placeholder="e.g., Arunachal Adventure"
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clearFieldError('name');
              }}
            />
            {fieldErrors.name && <p className="form-error">{fieldErrors.name}</p>}
          </div>

          <div className="form-field">
            <label htmlFor="trip-destination" className="form-label">
              Destination<span className="required-mark">*</span>
            </label>
            <input
              id="trip-destination"
              type="text"
              className={`form-input ${fieldErrors.destination ? 'form-input--error' : ''}`}
              placeholder="e.g., Tawang, Arunachal Pradesh"
              value={destination}
              onChange={(e) => {
                setDestination(e.target.value);
                clearFieldError('destination');
              }}
            />
            {fieldErrors.destination && <p className="form-error">{fieldErrors.destination}</p>}
          </div>

          <div className="form-row">
            <div className="form-field">
              <label htmlFor="trip-start-date" className="form-label">
                Start Date<span className="required-mark">*</span>
              </label>
              <input
                id="trip-start-date"
                type="date"
                className={`form-input ${fieldErrors.startDate ? 'form-input--error' : ''}`}
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  clearFieldError('startDate');
                }}
              />
              {fieldErrors.startDate && <p className="form-error">{fieldErrors.startDate}</p>}
            </div>

            <div className="form-field">
              <label htmlFor="trip-end-date" className="form-label">
                End Date<span className="required-mark">*</span>
              </label>
              <input
                id="trip-end-date"
                type="date"
                className={`form-input ${fieldErrors.endDate ? 'form-input--error' : ''}`}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  clearFieldError('endDate');
                }}
              />
              {fieldErrors.endDate && <p className="form-error">{fieldErrors.endDate}</p>}
            </div>
          </div>

          <div className="form-field">
            <div className="form-label-row">
              <label htmlFor="trip-description" className="form-label">Description</label>
              <span className="form-optional">Optional ({description.trim().length}/500)</span>
            </div>
            <textarea
              id="trip-description"
              className={`form-textarea ${fieldErrors.description ? 'form-input--error' : ''}`}
              placeholder="Add notes about this trip..."
              maxLength={500}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                clearFieldError('description');
              }}
            />
            {fieldErrors.description && <p className="form-error">{fieldErrors.description}</p>}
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
              {isSubmitting ? 'Creating...' : 'Create Trip'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default CreateTripForm;
