import { Link, useLocation } from 'react-router-dom';
import { useModalEscape } from '../utils/useModalEscape';

function NavIcon({ id }) {
  if (id === 'dashboard') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </svg>
    );
  }

  if (id === 'trips') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6z" />
        <path d="M9 3v15" />
        <path d="M15 6v15" />
      </svg>
    );
  }

  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function Sidebar({ isOpen, onClose }) {
  const { pathname } = useLocation();
  const isTripPage = pathname.startsWith('/trips/');

  useModalEscape(isOpen, onClose);

  return (
    <>
      {isOpen && <div className="sidebar-backdrop" onClick={onClose} aria-hidden="true" />}

      <aside className={`sidebar ${isOpen ? 'sidebar--open' : ''}`} aria-label="Primary navigation">
        <div className="sidebar-top">
          <div className="sidebar-brand-row">
            <div className="brand">
              <div className="brand-mark" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                </svg>
              </div>
              <div>
                <div className="brand-name">Transplit</div>
                <div className="brand-tagline">Travel together. Split smarter.</div>
              </div>
            </div>

            <button
              type="button"
              className="sidebar-close-btn"
              onClick={onClose}
              aria-label="Close navigation menu"
            >
              ×
            </button>
          </div>

          <nav className="sidebar-nav">
            <Link
              to="/"
              onClick={onClose}
              className={`nav-item ${!isTripPage ? 'nav-item--active' : ''}`}
              aria-current={!isTripPage ? 'page' : undefined}
            >
              <NavIcon id="dashboard" />
              <span>Dashboard</span>
            </Link>

            <Link
              to="/"
              onClick={onClose}
              className={`nav-item ${isTripPage ? 'nav-item--active' : ''}`}
              aria-current={isTripPage ? 'page' : undefined}
            >
              <NavIcon id="trips" />
              <span>My Trips</span>
            </Link>

            <a
              href="#settings"
              onClick={(e) => {
                e.preventDefault();
                onClose();
              }}
              className="nav-item"
              aria-disabled="true"
              title="Settings coming soon"
            >
              <NavIcon id="settings" />
              <span>Settings</span>
            </a>
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-profile">
            <div className="sidebar-avatar" aria-hidden="true">RK</div>
            <div>
              <div className="sidebar-profile-name">Rohith Kumar</div>
              <div className="sidebar-profile-role">Traveler Profile</div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
