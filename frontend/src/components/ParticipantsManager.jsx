import { useEffect, useState } from 'react';
import { useAuth } from '../context/authContextInstance';
import { addParticipant, fetchTripById, removeParticipant } from '../utils/api';
import { getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';
import '../styles/modal.css';

function ParticipantsManager({ trip, onClose, onParticipantsUpdated }) {
  const { user } = useAuth();
  const [participants, setParticipants] = useState(
    Array.isArray(trip.participants) ? trip.participants : []
  );
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [inputError, setInputError] = useState('');
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [confirmingId, setConfirmingId] = useState(null);
  const [removingId, setRemovingId] = useState(null);

  useModalEscape(true, onClose, Boolean(removingId) || isAdding);

  useEffect(() => {
    const controller = new AbortController();

    async function loadParticipants() {
      try {
        const latestTrip = await fetchTripById(trip._id, controller.signal);
        const list = Array.isArray(latestTrip?.participants) ? latestTrip.participants : [];
        setParticipants(list);
        setFetchError('');
        onParticipantsUpdated(trip._id, list);
      } catch (err) {
        if (err.name === 'AbortError') {
          return;
        }
        setFetchError(err.message || 'Unable to load participants.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadParticipants();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip._id]);

  const handleRetryFetch = async () => {
    setLoading(true);
    setFetchError('');

    try {
      const latestTrip = await fetchTripById(trip._id);
      const list = Array.isArray(latestTrip?.participants) ? latestTrip.participants : [];
      setParticipants(list);
      onParticipantsUpdated(trip._id, list);
    } catch (err) {
      setFetchError(err.message || 'Unable to load participants.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddParticipant = async (e) => {
    e.preventDefault();

    if (isAdding) {
      return;
    }

    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setInputError("Please enter a friend's name.");
      return;
    }

    setInputError('');
    setActionError('');
    setSuccessMessage('');
    setIsAdding(true);

    try {
      const newParticipant = await addParticipant(trip._id, trimmedName);
      const updatedList = [...participants, newParticipant];
      setParticipants(updatedList);
      setNameInput('');
      setSuccessMessage(`${newParticipant.name} added to trip.`);
      onParticipantsUpdated(trip._id, updatedList);
    } catch (err) {
      setActionError(err.message || 'Failed to add participant.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleConfirmRemove = async (participant) => {
    if (removingId) {
      return;
    }

    setActionError('');
    setSuccessMessage('');
    setRemovingId(participant._id);

    try {
      await removeParticipant(trip._id, participant._id);
      const updatedList = participants.filter((p) => p._id !== participant._id);
      setParticipants(updatedList);
      setConfirmingId(null);
      setSuccessMessage(`${participant.name} removed from trip.`);
      onParticipantsUpdated(trip._id, updatedList);
    } catch (err) {
      setActionError(err.message || 'Failed to remove participant.');
    } finally {
      setRemovingId(null);
    }
  };

  const creatorNameLower = String(user?.name || '').trim().toLowerCase();
  const isCreatorIncluded = Boolean(
    creatorNameLower &&
      participants.some(
        (p) =>
          p.isCreator ||
          (user?._id && p.userId === user._id) ||
          String(p.name || '').trim().toLowerCase() === creatorNameLower
      )
  );

  const handleIncludeCreator = async () => {
    if (!user?.name || isAdding || loading || isCreatorIncluded) {
      return;
    }

    setInputError('');
    setActionError('');
    setSuccessMessage('');
    setIsAdding(true);

    try {
      const newParticipant = await addParticipant(trip._id, user.name.trim(), true);
      const updatedList = [...participants, newParticipant];
      setParticipants(updatedList);
      setSuccessMessage(`${newParticipant.name} (You) added to trip.`);
      onParticipantsUpdated(trip._id, updatedList);
    } catch (err) {
      setActionError(err.message || 'Failed to add you to this trip.');
    } finally {
      setIsAdding(false);
    }
  };

  const countLabel =
    participants.length === 1 ? '1 friend' : `${participants.length} friends`;
  const trimmedDestination =
    typeof trip?.destination === 'string' ? trip.destination.trim() : '';

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-friends-title"
    >
      <div className="modal-card">
        <div className="modal-header">
          <div>
            <h2 id="manage-friends-title" className="modal-title">{trip.name}</h2>
            <p className="modal-subtitle">
              {trimmedDestination ? `${trimmedDestination} · ` : ''}
              <span className="participant-count-pill">{countLabel}</span>
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close manage friends modal"
          >
            ×
          </button>
        </div>

        <div className="participants-body">
          <form className="participant-add-form" onSubmit={handleAddParticipant} noValidate>
            <div className="form-label-row">
              <label htmlFor="participant-name-input" className="form-label">
                Add Friend
              </label>
              {!loading && !fetchError && !isCreatorIncluded && user?.name && (
                <button
                  type="button"
                  className="btn-secondary-sm"
                  disabled={isAdding}
                  onClick={handleIncludeCreator}
                >
                  + Include me ({user.name})
                </button>
              )}
            </div>
            <p className="state-description" style={{ fontSize: '0.82rem' }}>
              Friends do not need a Transplit account to split expenses with you.
            </p>
            <div className="participant-input-row">
              <input
                id="participant-name-input"
                type="text"
                className={`form-input ${inputError ? 'form-input--error' : ''}`}
                placeholder="Enter friend's name (e.g., Diya)"
                value={nameInput}
                disabled={isAdding || loading}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (inputError) setInputError('');
                  if (actionError) setActionError('');
                }}
              />
              <button
                type="submit"
                className="btn-primary participant-add-btn"
                disabled={isAdding || loading}
              >
                {isAdding ? 'Adding...' : 'Add'}
              </button>
            </div>
            {inputError && <p className="form-error">{inputError}</p>}
          </form>

          {actionError && (
            <div className="form-alert" role="alert">
              {actionError}
            </div>
          )}

          {successMessage && (
            <div className="success-banner" role="status" aria-live="polite">
              <span>{successMessage}</span>
            </div>
          )}

          {loading && (
            <div className="participants-state" role="status" aria-live="polite">
              <div className="loading-spinner" aria-hidden="true" />
              <p className="state-description">Loading participants...</p>
            </div>
          )}

          {!loading && fetchError && (
            <div className="participants-state participants-state--error" role="alert">
              <p className="state-title">Could not load participants</p>
              <p className="state-description">{fetchError}</p>
              <button type="button" className="btn-primary" onClick={handleRetryFetch}>
                Retry
              </button>
            </div>
          )}

          {!loading && !fetchError && participants.length === 0 && (
            <div className="participants-state">
              <p className="state-description">
                No friends added yet. Add your travel buddies to get started.
              </p>
            </div>
          )}

          {!loading && !fetchError && participants.length > 0 && (
            <ul className="participants-list" aria-label="Trip participants">
              {participants.map((participant) => {
                const isConfirming = confirmingId === participant._id;
                const isRemoving = removingId === participant._id;

                return (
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

                    {isConfirming ? (
                      <div className="participant-confirm-actions">
                        <span className="participant-confirm-text">Remove?</span>
                        <button
                          type="button"
                          className="btn-danger-sm"
                          disabled={isRemoving}
                          onClick={() => handleConfirmRemove(participant)}
                        >
                          {isRemoving ? 'Removing...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary-sm"
                          disabled={isRemoving}
                          onClick={() => setConfirmingId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-remove-sm"
                        disabled={Boolean(removingId)}
                        onClick={() => {
                          setActionError('');
                          setSuccessMessage('');
                          setConfirmingId(participant._id);
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="form-actions">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ParticipantsManager;
