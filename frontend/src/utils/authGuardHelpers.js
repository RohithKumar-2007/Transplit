export function resolvePostLoginPath(locationState) {
  const from = locationState?.from;
  if (!from || typeof from.pathname !== 'string' || !from.pathname.startsWith('/')) {
    return '/';
  }
  if (from.pathname === '/login' || from.pathname === '/register') {
    return '/';
  }
  return `${from.pathname}${from.search || ''}`;
}

export function evaluateRouteAccess({ isAuthenticated, authLoading, mode }) {
  if (authLoading) {
    return { action: 'loading', redirectTo: null };
  }

  if (mode === 'protected') {
    return isAuthenticated
      ? { action: 'allow', redirectTo: null }
      : { action: 'redirect', redirectTo: '/login' };
  }

  if (mode === 'public_only') {
    return isAuthenticated
      ? { action: 'redirect', redirectTo: '/' }
      : { action: 'allow', redirectTo: null };
  }

  throw new Error(`Unsupported route mode: ${mode}`);
}
