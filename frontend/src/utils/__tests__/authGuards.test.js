import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateRouteAccess,
  resolvePostLoginPath,
} from '../authGuardHelpers.js';

describe('authGuardHelpers', () => {
  it('holds rendering with loading state until session hydration finishes', () => {
    assert.deepStrictEqual(
      evaluateRouteAccess({ isAuthenticated: false, authLoading: true, mode: 'protected' }),
      { action: 'loading', redirectTo: null }
    );
    assert.deepStrictEqual(
      evaluateRouteAccess({ isAuthenticated: true, authLoading: true, mode: 'public_only' }),
      { action: 'loading', redirectTo: null }
    );
  });

  it('redirects unauthenticated users from protected routes to /login and allows them on /login or /register', () => {
    assert.deepStrictEqual(
      evaluateRouteAccess({ isAuthenticated: false, authLoading: false, mode: 'protected' }),
      { action: 'redirect', redirectTo: '/login' }
    );
    assert.deepStrictEqual(
      evaluateRouteAccess({ isAuthenticated: false, authLoading: false, mode: 'public_only' }),
      { action: 'allow', redirectTo: null }
    );
  });

  it('allows authenticated users on protected routes and redirects them away from /login or /register', () => {
    assert.deepStrictEqual(
      evaluateRouteAccess({ isAuthenticated: true, authLoading: false, mode: 'protected' }),
      { action: 'allow', redirectTo: null }
    );
    assert.deepStrictEqual(
      evaluateRouteAccess({ isAuthenticated: true, authLoading: false, mode: 'public_only' }),
      { action: 'redirect', redirectTo: '/' }
    );
  });

  it('resolves post-login redirect path safely to intended destination or defaults to /', () => {
    assert.strictEqual(resolvePostLoginPath(null), '/');
    assert.strictEqual(resolvePostLoginPath({ from: { pathname: '/trips/65a123' } }), '/trips/65a123');
    assert.strictEqual(
      resolvePostLoginPath({ from: { pathname: '/account', search: '?tab=profile' } }),
      '/account?tab=profile'
    );
    assert.strictEqual(resolvePostLoginPath({ from: { pathname: '/login' } }), '/');
    assert.strictEqual(resolvePostLoginPath({ from: { pathname: '/register' } }), '/');
    assert.strictEqual(resolvePostLoginPath({ from: { pathname: 'https://evil.com' } }), '/');
  });
});
