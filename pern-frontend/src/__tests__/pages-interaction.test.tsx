/**
 * F-19: frontend interaction coverage beyond static smoke tests.
 *
 * Covers the Login form (client validation, canonical error-envelope
 * rendering, EMAIL_NOT_VERIFIED handling, client-side lockout) through
 * real DOM interactions with api-layer modules hermetically mocked.
 *
 * Notes on the real component behavior exercised here:
 * - Blur on a field runs its validator; an invalid field shows an
 *   alert(role="alert") and the submit handler short-circuits with
 *   showToast('Please enter email and password', 'error') without
 *   calling login().
 * - A rejected login shows the envelope message via showToast(msg, 'error')
 *   and re-enables the button (no lockout until 3 failures).
 * - EMAIL_NOT_VERIFIED routes to /verify-email?email=...
 * - 3 failures lock the account (button disabled); a 4th click must not
 *   call login again.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockNavigate = vi.fn();
const mockLogin = vi.hoisted(() => vi.fn());
const showToastMock = vi.hoisted(() => vi.fn());
const mockT = (key: string, fallback?: string) => fallback || key;

vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
  BrowserRouter: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('../lib/i18n', () => ({
  useI18n: () => ({ t: mockT, locale: 'en' as const, setLocale: () => {}, dir: 'ltr' as const }),
}));

vi.mock('../lib/auth-context', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Test', email: 't@t.com', role: 'viewer' },
    loading: false,
    isAuthenticated: false,
    login: mockLogin,
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock('../lib/api-client', () => ({
  apiClient: { get: vi.fn().mockResolvedValue({}) },
}));

vi.mock('../components/Toast', () => ({
  showToast: showToastMock,
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('../components/OnboardingChecklist', () => ({ default: () => null }));

import Login from '../pages/Login';

beforeEach(() => {
  mockNavigate.mockClear();
  mockLogin.mockClear();
  mockLogin.mockResolvedValue(undefined);
  showToastMock.mockClear();
});

function fill(email: string, password: string) {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
}

function submit() {
  fireEvent.click(screen.getByText('Sign In'));
}

describe('Login interactions (F-19)', () => {
  it('rejects invalid-but-typed values with field errors and never calls login', async () => {
    render(<Login />);
    fill('nope', 'short');
    // Both fields hold non-empty values, so the button is enabled.
    expect(screen.getByText('Sign In')).not.toBeDisabled();
    submit();
    expect(mockLogin).not.toHaveBeenCalled();
    await waitFor(() => expect(showToastMock).toHaveBeenCalledWith(
      'Please enter email and password', 'error'));
    // Field-level validation renders the per-field error paragraphs.
    await waitFor(() => expect(document.getElementById('login-email-error')).toHaveTextContent('Invalid email'));
    await waitFor(() => expect(document.getElementById('login-password-error')).toHaveTextContent('Min 8 characters'));
  });

  it('rejects invalid credentials with the envelope message, then re-enables submit', async () => {
    mockLogin.mockRejectedValue(
      Object.assign(new Error('Invalid credentials'), { code: 'INVALID_CREDENTIALS' }),
    );
    render(<Login />);
    fill('user@example.com', 'password123');
    submit();
    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith('user@example.com', 'password123'));
    await waitFor(() => expect(showToastMock).toHaveBeenCalledWith('Invalid credentials', 'error'));
    expect(mockNavigate).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText('Sign In')).not.toBeDisabled());
    expect(document.getElementById('login-email-error')).not.toBeInTheDocument();
  });

  it('shows the verify-email path for EMAIL_NOT_VERIFIED', async () => {
    mockLogin.mockRejectedValue(
      Object.assign(new Error('Email not verified'), { code: 'EMAIL_NOT_VERIFIED' }),
    );
    render(<Login />);
    fill('user@example.com', 'password123');
    submit();
    await waitFor(() => expect(showToastMock).toHaveBeenCalledWith(
      expect.stringContaining('verify your email first'), 'error'));
    expect(mockNavigate).toHaveBeenCalledWith('/verify-email?email=user%40example.com');
  });

  it('locks the account after 3 failed attempts and ignores a 4th click', async () => {
    mockLogin.mockRejectedValue(new Error('Invalid credentials'));
    render(<Login />);
    for (let i = 0; i < 3; i++) {
      fill('user@example.com', 'password123');
      submit();
      await waitFor(() => expect(showToastMock).toHaveBeenCalledTimes(i + 1));
    }
    // lockoutRemaining is set one render tick after lockoutEnd (useEffect).
    await waitFor(() => screen.getByText(/account temporarily locked/i));
    expect(screen.getByText('Sign In')).toBeDisabled();
    submit();
    expect(mockLogin).toHaveBeenCalledTimes(3);
  });
});
