import { useState } from 'react';
import { createTrip } from '../utils/api';
import { getTodayDateInputValue } from '../utils/expenseHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/modal.css';

function CreateTripForm({ isOpen, onClose, onTripCreated }) {
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetForm = () => {
    setName('');
    setDestination('');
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

    if (!trimmedName) {
      errors.name = 'Trip name is required.';
    } else if (trimmedName.length < 2) {
      errors.name = 'Trip name must be at least 2 characters.';
    } else if (trimmedName.length > 80) {
      errors.name = 'Trip name cannot exceed 80 characters.';
    }

    if (trimmedDestination.length > 120) {
      errors.destination = 'Destination cannot exceed 120 characters.';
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

    const today = getTodayDateInputValue();

    try {
      await createTrip({
        name: name.trim(),
        destination: destination.trim(),
        startDate: today,
        endDate: today,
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
            <h2 id="create-trip-title" className="modal-title">Create Trip</h2>
            <p className="modal-subtitle">
              Give your trip a name so you can add friends and split expenses.
            </p>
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
              placeholder="e.g., Goa Weekend or Manali Trip"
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
            <div className="form-label-row">
              <label htmlFor="trip-destination" className="form-label">
                Destination
              </label>
              <span className="form-optional">Optional</span>
            </div>
            <input
              id="trip-destination"
              type="text"
              className={`form-input ${fieldErrors.destination ? 'form-input--error' : ''}`}
              placeholder="e.g., North Goa"
              maxLength={120}
              value={destination}
              onChange={(e) => {
                setDestination(e.target.value);
                clearFieldError('destination');
              }}
            />
            {fieldErrors.destination && <p className="form-error">{fieldErrors.destination}</p>}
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
