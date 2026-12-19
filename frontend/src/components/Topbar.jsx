import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/authContextInstance';
import { getParticipantInitials } from '../utils/tripHelpers';
import { useModalEscape } from '../utils/useModalEscape';

function Topbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, authLoading, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useModalEscape(mobileMenuOpen, () => setMobileMenuOpen(false));

  const isMyTripsActive = pathname === '/' || pathname.startsWith('/trips/');
  const isAccountActive = pathname === '/account';

  const handleLogoutClick = async () => {
    if (isLoggingOut) {
      return;
    }
    setIsLoggingOut(true);
    setMobileMenuOpen(false);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <div className="navbar-left">
          <Link
            to={user ? '/' : '/login'}
            className="navbar-brand"
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="navbar-brand-mark" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
              </svg>
            </span>
            <span>Transplit</span>
          </Link>

          {user && (
            <nav className="navbar-links" aria-label="Main navigation">
              <Link
                to="/"
                className={`navbar-link ${isMyTripsActive ? 'navbar-link--active' : ''}`}
                aria-current={pathname === '/' ? 'page' : undefined}
              >
                My Trips
              </Link>
            </nav>
          )}
        </div>

        {!authLoading && user && (
          <>
            <div className="navbar-actions">
              <Link
                to="/account"
                className={`navbar-account-btn ${isAccountActive ? 'navbar-link--active' : ''}`}
                aria-current={isAccountActive ? 'page' : undefined}
              >
                <span className="navbar-avatar" aria-hidden="true">
                  {getParticipantInitials(user.name)}
                </span>
                <span>{user.name}</span>
              </Link>

              <button
                type="button"
                className="navbar-logout-btn"
                onClick={handleLogoutClick}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? 'Logging out...' : 'Log out'}
              </button>
            </div>

            <button
              type="button"
              className="navbar-mobile-toggle"
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                {mobileMenuOpen ? (
                  <>
                    <line x1="6" y1="6" x2="18" y2="18" />
                    <line x1="6" y1="18" x2="18" y2="6" />
                  </>
                ) : (
                  <>
                    <line x1="4" y1="7" x2="20" y2="7" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <line x1="4" y1="17" x2="20" y2="17" />
                  </>
                )}
              </svg>
            </button>
          </>
        )}

        {!authLoading && !user && (
          <div className="navbar-auth-links">
            <Link
              to="/login"
              className={`navbar-link ${pathname === '/login' ? 'navbar-link--active' : ''}`}
            >
              Log in
            </Link>
            <Link
              to="/register"
              className={`navbar-link ${pathname === '/register' ? 'navbar-link--active' : ''}`}
            >
              Sign up
            </Link>
          </div>
        )}
      </div>

      {user && mobileMenuOpen && (
        <nav className="navbar-mobile-drawer" aria-label="Mobile navigation">
          <Link
            to="/"
            className={`navbar-link ${isMyTripsActive ? 'navbar-link--active' : ''}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            My Trips
          </Link>

          <Link
            to="/account"
            className={`navbar-link ${isAccountActive ? 'navbar-link--active' : ''}`}
            onClick={() => setMobileMenuOpen(false)}
          >
            Account ({user.name})
          </Link>

          <button
            type="button"
            className="navbar-logout-btn"
            onClick={handleLogoutClick}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? 'Logging out...' : 'Log out'}
          </button>
        </nav>
      )}
    </header>
  );
}

export default Topbar;
