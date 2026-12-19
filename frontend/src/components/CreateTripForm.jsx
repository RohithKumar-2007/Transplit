import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/authContextInstance';
import { addParticipant, createTrip } from '../utils/api';
import { getTodayDateInputValue } from '../utils/expenseHelpers';
import { getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/modal.css';

function CreateTripForm({ isOpen, isFirstTrip = false, onClose, onTripCreated }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [includeCreator, setIncludeCreator] = useState(true);
  const [createdTrip, setCreatedTrip] = useState(null);

  const [friendName, setFriendName] = useState('');
  const [friendError, setFriendError] = useState('');
  const [isAddingFriend, setIsAddingFriend] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetForm = () => {
    setStep(1);
    setName('');
    setDestination('');
    setIncludeCreator(true);
    setCreatedTrip(null);
    setFriendName('');
    setFriendError('');
    setFieldErrors({});
    setSubmitError('');
  };

  const handleCancel = () => {
    if (isSubmitting || isAddingFriend) {
      return;
    }
    resetForm();
    onClose();
  };

  useModalEscape(isOpen, handleCancel, isSubmitting || isAddingFriend);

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

  const handleSubmitStep1 = async (e) => {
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
      const savedTrip = await createTrip({
        name: name.trim(),
        destination: destination.trim(),
        startDate: today,
        endDate: today,
        participants: [],
        includeCreator,
      });

      if (isFirstTrip) {
        setCreatedTrip(savedTrip);
        setStep(2);
        await onTripCreated({ keepModalOpen: true });
      } else {
        resetForm();
        await onTripCreated({ keepModalOpen: false });
      }
    } catch (err) {
      setSubmitError(err.message || 'Failed to create trip. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentParticipants = Array.isArray(createdTrip?.participants)
    ? createdTrip.participants
    : [];
  const creatorNameLower = String(user?.name || '').trim().toLowerCase();
  const isCreatorAlreadyInTrip = Boolean(
    creatorNameLower &&
      currentParticipants.some(
        (p) => p.isCreator || String(p.name || '').trim().toLowerCase() === creatorNameLower
      )
  );

  const handleAddFriendInStep2 = async (e) => {
    e.preventDefault();
    if (!createdTrip || isAddingFriend) {
      return;
    }

    const trimmedFriend = friendName.trim();
    if (!trimmedFriend) {
      setFriendError("Enter a friend's name.");
      return;
    }

    setFriendError('');
    setIsAddingFriend(true);

    try {
      const added = await addParticipant(createdTrip._id, trimmedFriend);
      setCreatedTrip((prev) => ({
        ...prev,
        participants: [...(prev?.participants || []), added],
      }));
      setFriendName('');
      await onTripCreated({ keepModalOpen: true });
    } catch (err) {
      setFriendError(err.message || 'Could not add friend.');
    } finally {
      setIsAddingFriend(false);
    }
  };

  const handleIncludeCreatorInStep2 = async () => {
    if (!createdTrip || !user?.name || isAddingFriend || isCreatorAlreadyInTrip) {
      return;
    }

    setFriendError('');
    setIsAddingFriend(true);

    try {
      const added = await addParticipant(createdTrip._id, user.name.trim(), true);
      setCreatedTrip((prev) => ({
        ...prev,
        participants: [...(prev?.participants || []), added],
      }));
      await onTripCreated({ keepModalOpen: true });
    } catch (err) {
      setFriendError(err.message || 'Could not add you to this trip.');
    } finally {
      setIsAddingFriend(false);
    }
  };

  const handleFinishGuidedFlow = ({ openAddExpense = false } = {}) => {
    if (!createdTrip) {
      handleCancel();
      return;
    }
    const targetTripId = createdTrip._id;
    resetForm();
    onClose();
    navigate(`/trips/${targetTripId}`, {
      state: openAddExpense ? { openAddExpense: true } : undefined,
    });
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
            <h2 id="create-trip-title" className="modal-title">
              {step === 1
                ? 'Create Trip'
                : step === 2
                  ? 'Add Friends'
                  : 'Add Your First Expense'}
            </h2>
            <p className="modal-subtitle">
              {step === 1 && 'Give your trip a name so you can add friends and split expenses.'}
              {step === 2 && `Add friends joining "${createdTrip?.name || ''}".`}
              {step === 3 && 'Start splitting expenses or go straight to your trip.'}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={handleCancel}
            disabled={isSubmitting || isAddingFriend}
            aria-label="Close create trip form"
          >
            ×
          </button>
        </div>

        {(isFirstTrip || step > 1) && (
          <div className="setup-stepper" aria-label="First trip setup steps">
            <span className={`setup-step ${step === 1 ? 'setup-step--active' : 'setup-step--done'}`}>
              1. Trip name
            </span>
            <span className={`setup-step ${step === 2 ? 'setup-step--active' : step > 2 ? 'setup-step--done' : ''}`}>
              2. Add friends
            </span>
            <span className={`setup-step ${step === 3 ? 'setup-step--active' : ''}`}>
              3. First expense
            </span>
          </div>
        )}

        {step === 1 && (
          <form className="trip-form" onSubmit={handleSubmitStep1} noValidate>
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

            <div className="form-field">
              <label className="checkbox-card" htmlFor="trip-include-creator">
                <input
                  id="trip-include-creator"
                  type="checkbox"
                  checked={includeCreator}
                  onChange={(e) => setIncludeCreator(e.target.checked)}
                />
                <div className="checkbox-card-body">
                  <span className="checkbox-card-title">
                    Include me in this trip{user?.name ? ` (${user.name})` : ''}
                  </span>
                  <span className="checkbox-card-desc">
                    Uncheck if you are only organizing without sharing trip expenses.
                  </span>
                </div>
              </label>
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
                {isSubmitting
                  ? 'Creating...'
                  : isFirstTrip
                    ? 'Next: Add Friends'
                    : 'Create Trip'}
              </button>
            </div>
          </form>
        )}

        {step === 2 && createdTrip && (
          <div className="trip-form">
            <form className="participant-add-form" onSubmit={handleAddFriendInStep2} noValidate>
              <div className="form-label-row">
                <label htmlFor="guided-friend-input" className="form-label">
                  Add Friend
                </label>
                {!isCreatorAlreadyInTrip && user?.name && (
                  <button
                    type="button"
                    className="btn-secondary-sm"
                    disabled={isAddingFriend}
                    onClick={handleIncludeCreatorInStep2}
                  >
                    + Include me ({user.name})
                  </button>
                )}
              </div>

              <div className="participant-input-row">
                <input
                  id="guided-friend-input"
                  type="text"
                  className={`form-input ${friendError ? 'form-input--error' : ''}`}
                  placeholder="Enter friend's name (e.g., Bhavya)"
                  value={friendName}
                  disabled={isAddingFriend}
                  onChange={(e) => {
                    setFriendName(e.target.value);
                    if (friendError) setFriendError('');
                  }}
                />
                <button
                  type="submit"
                  className="btn-primary participant-add-btn"
                  disabled={isAddingFriend}
                >
                  {isAddingFriend ? 'Adding...' : 'Add'}
                </button>
              </div>
              {friendError && <p className="form-error">{friendError}</p>}
            </form>

            {currentParticipants.length === 0 ? (
              <div className="participants-state">
                <p className="state-description">
                  No friends added yet. Add at least one friend to split expenses.
                </p>
              </div>
            ) : (
              <ul className="participants-list" aria-label="Added trip participants">
                {currentParticipants.map((participant) => (
                  <li key={participant._id} className="participant-row">
                    <div className="participant-info">
                      <span className="participant-avatar" aria-hidden="true">
                        {getParticipantInitials(participant.name)}
                      </span>
                      <span className="participant-name">
                        {participant.name}
                        {participant.isCreator ? ' (You)' : ''}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleFinishGuidedFlow({ openAddExpense: false })}
              >
                Skip to Trip
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => setStep(3)}
              >
                Next: First Expense
              </button>
            </div>
          </div>
        )}

        {step === 3 && createdTrip && (
          <div className="trip-form">
            <div className="setup-ready-card">
              <p className="state-title">
                &ldquo;{createdTrip.name}&rdquo; is ready!
              </p>
              <p className="state-description">
                {currentParticipants.length === 0
                  ? 'You can add friends and record your first shared expense now or later.'
                  : `${currentParticipants.length} ${currentParticipants.length === 1 ? 'person is' : 'people are'} in this trip. Add your first expense now to see balances right away.`}
              </p>
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => handleFinishGuidedFlow({ openAddExpense: false })}
              >
                Go to Trip
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => handleFinishGuidedFlow({ openAddExpense: true })}
              >
                + Add First Expense
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CreateTripForm;
