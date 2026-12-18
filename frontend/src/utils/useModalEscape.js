import { useEffect } from 'react';

/**
 * Register an Escape-key listener while a modal or drawer is open.
 */
export function useModalEscape(isActive, onClose, disabled = false) {
  useEffect(() => {
    if (!isActive || disabled || typeof onClose !== 'function') {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, onClose, disabled]);
}
