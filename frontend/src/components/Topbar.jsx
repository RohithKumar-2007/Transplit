import { useLocation } from 'react-router-dom';

function Topbar({ isMenuOpen = false, onMenuToggle }) {
  const { pathname } = useLocation();
  const isTripPage = pathname.startsWith('/trips/');

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onMenuToggle}
          aria-expanded={isMenuOpen}
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <line x1="4" y1="6" x2="20" y2="6" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="18" x2="20" y2="18" />
          </svg>
        </button>
        <div>
          <h1 className="topbar-title">{isTripPage ? 'Trip Details' : 'Dashboard'}</h1>
          <p className="topbar-subtitle">
            {isTripPage
              ? 'View trip overview, travel buddies, and upcoming expenses.'
              : 'Welcome back! Organize your group trips and shared expenses in one place.'}
          </p>
        </div>
      </div>

      <div className="topbar-profile" aria-label="User profile placeholder">
        <div className="topbar-avatar" aria-hidden="true">RK</div>
        <span className="topbar-profile-label">Profile</span>
      </div>
    </header>
  );
}

export default Topbar;
