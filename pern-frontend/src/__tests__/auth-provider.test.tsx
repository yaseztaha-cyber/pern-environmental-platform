/**
 * F-19: ship-path tests for the REAL AuthProvider + useAuth. The former
 * auth-integration tests mocked useAuth and then asserted the mocks against
 * themselves; here only the network layer (../lib/auth) is mocked and the
 * provider's actual state/storage behavior is exercised.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';

const mockApiLogin = vi.hoisted(() => vi.fn());
const mockApiLogout = vi.hoisted(() => vi.fn());
const mockGetMe = vi.hoisted(() => vi.fn());
const mockRefreshToken = vi.hoisted(() => vi.fn());

vi.mock('../lib/auth', () => ({
  login: mockApiLogin,
  logout: mockApiLogout,
  getMe: mockGetMe,
  refreshToken: mockRefreshToken,
}));

import { AuthProvider, useAuth } from '../lib/auth-context';

let sessionStore: Record<string, string>;
let localStore: Record<string, string>;

function Probe() {
  const { user, loading, isAuthenticated, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="isAuthenticated">{String(isAuthenticated)}</span>
      <span data-testid="user">{user ? user.email : 'null'}</span>
      <button data-testid="btn-login" onClick={() => login('ops@pern.io', 's3cret')}>Login</button>
      <button data-testid="btn-logout" onClick={() => logout()}>Logout</button>
    </div>
  );
}

function renderProbe() {
  return render(<AuthProvider><Probe /></AuthProvider>);
}

describe('AuthProvider (ship-path, F-19)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStore = {};
    localStore = {};
    const makeStorage = (store: Record<string, string>) => ({
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    });
    (globalThis as any).sessionStorage = makeStorage(sessionStore);
    (globalThis as any).localStorage = makeStorage(localStore);
    mockGetMe.mockResolvedValue(null);
    mockRefreshToken.mockResolvedValue(null);
    mockApiLogout.mockResolvedValue(undefined);
  });

  it('hydrates a session only after the server verifies the stored token', async () => {
    sessionStore['pern_auth_token'] = 'server-issued-token';
    mockGetMe.mockResolvedValue({ id: 'u1', name: 'Ops', email: 'ops@pern.io', role: 'supervisor' });

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(mockGetMe).toHaveBeenCalledWith('server-issued-token');
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('true');
    expect(screen.getByTestId('user').textContent).toBe('ops@pern.io');
  });

  it('rejects an unverifiable token: clears storage and stays signed out', async () => {
    sessionStore['pern_auth_token'] = 'stale-token';
    sessionStore['pern_demo_user'] = '{"id":"demo"}';
    mockGetMe.mockResolvedValue(null);
    mockRefreshToken.mockResolvedValue(null);

    renderProbe();

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('false');
    expect(screen.getByTestId('user').textContent).toBe('null');
    expect(sessionStore['pern_auth_token']).toBeUndefined();
    expect(sessionStore['pern_demo_user']).toBeUndefined();
  });

  it('login stores the server-issued token and sets the user', async () => {
    mockApiLogin.mockResolvedValue({
      accessToken: 'fresh-token',
      user: { id: 'u1', name: 'Ops', email: 'ops@pern.io', role: 'supervisor' },
    });

    renderProbe();
    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));

    await act(async () => { screen.getByTestId('btn-login').click(); });

    expect(mockApiLogin).toHaveBeenCalledWith('ops@pern.io', 's3cret');
    expect(sessionStore['pern_auth_token']).toBe('fresh-token');
    expect(screen.getByTestId('user').textContent).toBe('ops@pern.io');
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('true');
  });

  it('logout clears session and local storage and signs the user out', async () => {
    sessionStore['pern_auth_token'] = 'tok';
    sessionStore['pern_demo_user'] = '{"id":"demo"}';
    localStore['pern_auth_token'] = 'tok';
    localStore['pern_demo_user'] = '{"id":"demo"}';
    mockGetMe.mockResolvedValue({ id: 'u1', name: 'Ops', email: 'ops@pern.io', role: 'supervisor' });

    renderProbe();
    await waitFor(() => expect(screen.getByTestId('user').textContent).toBe('ops@pern.io'));

    await act(async () => { screen.getByTestId('btn-logout').click(); });

    expect(mockApiLogout).toHaveBeenCalled();
    expect(sessionStore['pern_auth_token']).toBeUndefined();
    expect(sessionStore['pern_demo_user']).toBeUndefined();
    expect(localStore['pern_auth_token']).toBeUndefined();
    expect(localStore['pern_demo_user']).toBeUndefined();
    expect(screen.getByTestId('user').textContent).toBe('null');
  });
});
