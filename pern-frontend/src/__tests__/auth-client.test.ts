/**
 * F-15 live finding: the F-16 canonical error envelope is an object
 * ({ code, message }), and the former `new Error(data.error)` surfaced
 * "[object Object]" to users while hiding the error code. These tests lock
 * the extraction logic in lib/auth.ts.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { login } from '../lib/auth';

describe('lib/auth canonical error handling', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function stubFetch(status: number, body: unknown) {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }) as any;
  }

  it('surfaces the envelope message and code on EMAIL_NOT_VERIFIED', async () => {
    stubFetch(403, {
      success: false,
      error: { code: 'EMAIL_NOT_VERIFIED', message: 'Email not verified' },
      path: '/api/auth/login',
      timestamp: new Date().toISOString(),
    });

    try {
      await login('a@b.c', 'pw');
      expect.unreachable('login should reject');
    } catch (err: any) {
      expect(err.message).toBe('Email not verified');
      expect(err.message).not.toContain('[object Object]');
      expect(err.code).toBe('EMAIL_NOT_VERIFIED');
    }
  });

  it('surfaces the envelope message for invalid credentials', async () => {
    stubFetch(401, {
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
      path: '/api/auth/login',
      timestamp: new Date().toISOString(),
    });

    await expect(login('a@b.c', 'bad')).rejects.toThrow('Invalid email or password');
  });

  it('still handles legacy string errors', async () => {
    stubFetch(500, { error: 'Server exploded' });
    await expect(login('a@b.c', 'pw')).rejects.toThrow('Server exploded');
  });

  it('falls back to status text when the body is not JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('bad json');
      },
    }) as any;

    await expect(login('a@b.c', 'pw')).rejects.toThrow('Auth error 502');
  });
});
