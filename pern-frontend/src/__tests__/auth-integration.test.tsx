import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockNavigate = vi.fn();
const mockUseAuth = vi.hoisted(() => vi.fn());

const mockAuthLogin = vi.hoisted(() => vi.fn());
const mockAuthLogout = vi.hoisted(() => vi.fn());
const mockAuthGetMe = vi.hoisted(() => vi.fn());
const mockAuthRefreshToken = vi.hoisted(() => vi.fn());

vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
  BrowserRouter: ({ children }: any) => <div>{children}</div>,
  Navigate: ({ to, state }: any) => <div data-testid="navigate" data-to={to} data-state={JSON.stringify(state)} />,
  useLocation: () => ({ pathname: '/dashboard', search: '', hash: '', state: null, key: 'default' }),
}));

vi.mock('../components/ui', () => ({
  LoadingState: () => <div data-testid="loading-state">Loading...</div>,
}));

vi.mock('../lib/api-client', () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({}),
    post: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('../lib/app-context', () => ({
  getCurrentContext: () => ({ type: 'user', id: 'test-user' }),
}));

vi.mock('../lib/auth', () => ({
  login: mockAuthLogin,
  logout: mockAuthLogout,
  getMe: mockAuthGetMe,
  refreshToken: mockAuthRefreshToken,
}));

vi.mock('../lib/auth-context', async () => {
  const actual = await vi.importActual<typeof import('../lib/auth-context')>('../lib/auth-context');
  return {
    ...actual,
    useAuth: mockUseAuth,
  };
});

let sessionStorageStore: Record<string, string> = {};
let localStorageStore: Record<string, string> = {};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorageStore = {};
  localStorageStore = {};
  (globalThis as any).sessionStorage = {
    getItem: vi.fn((k: string) => sessionStorageStore[k] ?? null),
    setItem: vi.fn((k: string, v: string) => { sessionStorageStore[k] = v; }),
    removeItem: vi.fn((k: string) => { delete sessionStorageStore[k]; }),
    clear: vi.fn(() => { sessionStorageStore = {}; }),
  };
  (globalThis as any).localStorage = {
    getItem: vi.fn((k: string) => localStorageStore[k] ?? null),
    setItem: vi.fn((k: string, v: string) => { localStorageStore[k] = v; }),
    removeItem: vi.fn((k: string) => { delete localStorageStore[k]; }),
    clear: vi.fn(() => { localStorageStore = {}; }),
  };
  mockAuthGetMe.mockResolvedValue(null);
  mockAuthRefreshToken.mockResolvedValue(null);
  mockAuthLogin.mockResolvedValue({ accessToken: 'test-token', user: { id: 'u1', name: 'Test', email: 'test@test.com', role: 'supervisor' } });
  mockAuthLogout.mockResolvedValue(undefined);
});

import { AuthProvider } from '../lib/auth-context';
import RequireAuth from '../components/RequireAuth';

function TestConsumer() {
  const { user, loading, isAuthenticated, login, logout } = mockUseAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="isAuthenticated">{String(isAuthenticated)}</span>
      <span data-testid="user">{user ? user.email : 'null'}</span>
      <button data-testid="btn-login" onClick={() => login('test@test.com', 'pass123')}>Login</button>
      <button data-testid="btn-logout" onClick={() => logout()}>Logout</button>
    </div>
  );
}

describe('AuthProvider wraps children and provides auth context', () => {
  it('renders children inside AuthProvider', () => {
    render(
      <AuthProvider>
        <div data-testid="child">Hello</div>
      </AuthProvider>
    );
    expect(screen.getByTestId('child')).toBeTruthy();
  });
});

describe('useAuth hook returns expected shape', () => {
  it('returns user, login, logout, loading, isAuthenticated', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u1', name: 'Test', email: 'test@test.com', role: 'supervisor' },
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      refresh: vi.fn(),
    });

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    expect(screen.getByTestId('loading').textContent).toBe('false');
    expect(screen.getByTestId('isAuthenticated').textContent).toBe('true');
    expect(screen.getByTestId('user').textContent).toBe('test@test.com');
    expect(screen.getByTestId('btn-login')).toBeTruthy();
    expect(screen.getByTestId('btn-logout')).toBeTruthy();
  });
});

// NOTE (F-19): the former "login stores token and sets user" and "logout
// clears token and user" blocks asserted mocked helpers against themselves.
// The real provider storage/verification behavior is covered end-to-end in
// auth-provider.test.tsx.

describe('RequireAuth redirects to /login when not authenticated', () => {
  it('renders Navigate to /login when not authenticated', () => {
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      isAuthenticated: false,
      login: vi.fn(),
      logout: vi.fn(),
      refresh: vi.fn(),
    });

    render(
      <RequireAuth>
        <div data-testid="protected">Protected Content</div>
      </RequireAuth>
    );

    const nav = screen.getByTestId('navigate');
    expect(nav).toBeTruthy();
    expect(nav.getAttribute('data-to')).toBe('/login');
    expect(screen.queryByTestId('protected')).toBeNull();
  });
});

describe('RequireAuth renders children when authenticated', () => {
  it('renders children when user is authenticated', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u1', name: 'Test', email: 'test@test.com', role: 'supervisor' },
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      refresh: vi.fn(),
    });

    render(
      <RequireAuth>
        <div data-testid="protected">Protected Content</div>
      </RequireAuth>
    );

    expect(screen.getByTestId('protected')).toBeTruthy();
    expect(screen.getByTestId('protected').textContent).toBe('Protected Content');
    expect(screen.queryByTestId('navigate')).toBeNull();
  });
});

describe('RequireAuth shows loading state', () => {
  it('shows loading state while auth is loading', () => {
    mockUseAuth.mockReturnValue({
      user: null,
      loading: true,
      isAuthenticated: false,
      login: vi.fn(),
      logout: vi.fn(),
      refresh: vi.fn(),
    });

    render(
      <RequireAuth>
        <div data-testid="protected">Protected Content</div>
      </RequireAuth>
    );

    expect(screen.getByTestId('loading-state')).toBeTruthy();
    expect(screen.queryByTestId('protected')).toBeNull();
    expect(screen.queryByTestId('navigate')).toBeNull();
  });
});

describe('Token refresh flow', () => {
  it('calls refreshToken when access token is expired and stores new token', async () => {
    mockAuthRefreshToken.mockResolvedValue('new-refreshed-token');
    mockAuthGetMe
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'u1', name: 'Refreshed', email: 'refresh@test.com', role: 'supervisor' });

    sessionStorageStore['pern_auth_token'] = 'expired-token';

    mockUseAuth.mockReturnValue({
      user: { id: 'u1', name: 'Refreshed', email: 'refresh@test.com', role: 'supervisor' },
      loading: false,
      isAuthenticated: true,
      login: vi.fn(),
      logout: vi.fn(),
      refresh: vi.fn(),
    });

    render(
      <AuthProvider>
        <TestConsumer />
      </AuthProvider>
    );

    expect(screen.getByTestId('isAuthenticated').textContent).toBe('true');
    expect(screen.getByTestId('user').textContent).toBe('refresh@test.com');

    await waitFor(() => {
      expect(mockAuthRefreshToken).toHaveBeenCalled();
    });

    expect(sessionStorageStore['pern_auth_token']).toBe('new-refreshed-token');
  });

  it('does NOT fall back to demo mode when token invalid and refresh fails', async () => {
    mockAuthGetMe.mockResolvedValue(null);
    mockAuthRefreshToken.mockResolvedValue(null);

    sessionStorageStore['pern_auth_token'] = 'invalid-token';

    const { useAuth: realUseAuth } = await vi.importActual<typeof import('../lib/auth-context')>('../lib/auth-context');

    function RealConsumer() {
      const { user, loading, isAuthenticated } = realUseAuth();
      return (
        <div>
          <span data-testid="real-loading">{String(loading)}</span>
          <span data-testid="real-auth">{String(isAuthenticated)}</span>
          <span data-testid="real-user">{user ? user.email : 'null'}</span>
        </div>
      );
    }

    render(
      <AuthProvider>
        <RealConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('real-loading').textContent).toBe('false');
    });
    // No session is created from thin air: token cleared, no demo keys written.
    expect(screen.getByTestId('real-auth').textContent).toBe('false');
    expect(screen.getByTestId('real-user').textContent).toBe('null');
    expect(sessionStorageStore['pern_auth_token']).toBeUndefined();
    expect(sessionStorageStore['pern_demo_user']).toBeUndefined();
  });

  it('accepts a server-verified demo session and flags it as demo', async () => {
    mockAuthGetMe.mockResolvedValue({ id: 'demo-user', name: 'Demo User', email: 'demo@pern.dev', role: 'supervisor', demo: true });
    mockAuthRefreshToken.mockResolvedValue(null);

    sessionStorageStore['pern_auth_token'] = 'demo-token';

    const { useAuth: realUseAuth } = await vi.importActual<typeof import('../lib/auth-context')>('../lib/auth-context');

    function RealDemoConsumer() {
      const { user, loading, isAuthenticated } = realUseAuth();
      return (
        <div>
          <span data-testid="demo-loading">{String(loading)}</span>
          <span data-testid="demo-auth">{String(isAuthenticated)}</span>
          <span data-testid="demo-flag">{user && (user as any).demo ? 'demo' : 'real'}</span>
        </div>
      );
    }

    render(
      <AuthProvider>
        <RealDemoConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('demo-loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('demo-auth').textContent).toBe('true');
    expect(screen.getByTestId('demo-flag').textContent).toBe('demo');
    expect(mockAuthGetMe).toHaveBeenCalledWith('demo-token');
  });

  it('rejects an unverified local demo marker (local constant grants nothing)', async () => {
    mockAuthGetMe.mockResolvedValue(null);
    mockAuthRefreshToken.mockResolvedValue(null);

    // Attacker plants a local demo marker without any server session.
    sessionStorageStore['pern_demo_user'] = '{"id":"demo-user","role":"supervisor"}';
    sessionStorageStore['pern_auth_token'] = 'demo-token';

    const { useAuth: realUseAuth } = await vi.importActual<typeof import('../lib/auth-context')>('../lib/auth-context');

    function RealRejectConsumer() {
      const { user, loading, isAuthenticated } = realUseAuth();
      return (
        <div>
          <span data-testid="rej-loading">{String(loading)}</span>
          <span data-testid="rej-auth">{String(isAuthenticated)}</span>
          <span data-testid="rej-user">{user ? user.email : 'null'}</span>
        </div>
      );
    }

    render(
      <AuthProvider>
        <RealRejectConsumer />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('rej-loading').textContent).toBe('false');
    });
    expect(screen.getByTestId('rej-auth').textContent).toBe('false');
    expect(screen.getByTestId('rej-user').textContent).toBe('null');
    expect(sessionStorageStore['pern_auth_token']).toBeUndefined();
  });
});
