/**
 * Self-hosted JWT Authentication API
 * Replaces Logto OIDC with local bcrypt + JWT auth
 */

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export interface AuthUser {
  id: string;
  name?: string;
  email?: string;
  role?: string;
  emailVerified?: boolean;
  /** True only when the server granted demo access (explicit DEMO_MODE opt-in). */
  demo?: boolean;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

async function authPost<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include', // send/receive refresh cookie
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // F-16 canonical envelope: { success: false, error: { code, message } }.
    // Older/string errors are still handled for robustness.
    const apiError = (data as any)?.error;
    const message =
      typeof apiError === 'string'
        ? apiError
        : apiError?.message || (data as any)?.message || `Auth error ${res.status}`;
    const err = new Error(message) as Error & { code?: string };
    if (apiError && typeof apiError === 'object' && typeof apiError.code === 'string') {
      err.code = apiError.code;
    }
    throw err;
  }
  return data as T;
}

export async function register(name: string, email: string, password: string): Promise<AuthResponse> {
  return authPost<AuthResponse>('/auth/register', { name, email, password });
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  return authPost<AuthResponse>('/auth/login', { email, password });
}

export async function logout(): Promise<void> {
  await authPost('/auth/logout', {});
}

export async function getMe(token: string): Promise<AuthUser | null> {
  try {
    const res = await fetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function refreshToken(): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.accessToken || null;
  } catch {
    return null;
  }
}

/**
 * Asks the server whether demo access is enabled. Never trusted for
 * privileges — only to decide whether to offer the demo button. The server
 * still verifies every request independently.
 */
export async function getDemoStatus(): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/auth/demo-status`, { credentials: 'include' });
    if (!res.ok) return false;
    const data = await res.json();
    return data.demoMode === true;
  } catch {
    return false;
  }
}

export async function verifyEmail(token: string): Promise<boolean> {
  try {
    const data = await authPost<{ success: boolean }>('/auth/verify-email', { token });
    return !!data.success;
  } catch {
    return false;
  }
}

export async function resendVerification(email: string): Promise<void> {
  await authPost('/auth/resend-verification', { email });
}

export async function forgotPassword(email: string): Promise<void> {
  await authPost('/auth/forgot-password', { email });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await authPost('/auth/reset-password', { token, password });
}
