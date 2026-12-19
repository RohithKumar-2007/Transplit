import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/authContextInstance';
import { evaluateRouteAccess, resolvePostLoginPath } from '../utils/authGuardHelpers';

export function AuthSessionSpinner() {
  return (
    <div className="auth-loading-state" role="status" aria-live="polite">
      <div className="loading-spinner" aria-hidden="true" />
      <p className="state-description">Checking your session...</p>
    </div>
  );
}

export function ProtectedRoute({ children }) {
  const { user, authLoading } = useAuth();
  const location = useLocation();
  const decision = evaluateRouteAccess({
    isAuthenticated: Boolean(user),
    authLoading,
    mode: 'protected',
  });

  if (decision.action === 'loading') {
    return <AuthSessionSpinner />;
  }

  if (decision.action === 'redirect') {
    return <Navigate to={decision.redirectTo} state={{ from: location }} replace />;
  }

  return children;
}

export function PublicOnlyRoute({ children }) {
  const { user, authLoading } = useAuth();
  const location = useLocation();
  const decision = evaluateRouteAccess({
    isAuthenticated: Boolean(user),
    authLoading,
    mode: 'public_only',
  });

  if (decision.action === 'loading') {
    return <AuthSessionSpinner />;
  }

  if (decision.action === 'redirect') {
    return <Navigate to={resolvePostLoginPath(location.state)} replace />;
  }

  return children;
}
