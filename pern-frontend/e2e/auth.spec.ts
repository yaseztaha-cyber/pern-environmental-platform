import { test, expect, type Page } from '@playwright/test';

const BASE = 'http://localhost:5174/index.html';

/**
 * F-13: this suite must never "pass" by bypassing auth. Sessions are only
 * created through the real server flow:
 *  - offline specs (no backend) assert the honest failure/redirect paths;
 *  - backend specs require real credentials via E2E_EMAIL / E2E_PASSWORD and
 *    are skipped — loudly — when the environment is absent.
 */
const E2E_EMAIL = process.env.E2E_EMAIL;
const E2E_PASSWORD = process.env.E2E_PASSWORD;
const HAS_CREDS = Boolean(E2E_EMAIL && E2E_PASSWORD);
const BACKEND_LIVE = process.env.E2E_BACKEND === '1';

async function gotoLogin(page: Page) {
  await page.goto(`${BASE}#/login`);
  await page.waitForSelector('#login-email', { timeout: 15_000 });
}

async function signIn(page: Page, email: string, password: string) {
  await page.fill('#login-email', email);
  await page.fill('#login-password', password);
  await page.click('button[type="submit"]');
}

/**
 * Wait for the authenticated app shell, then dismiss the first-visit
 * onboarding tour overlay (fresh Playwright contexts always see it) so
 * subsequent interactions are not blocked.
 */
async function waitForDashboard(page: Page) {
  await page.waitForSelector('[aria-label="Collapse sidebar"]', { timeout: 20_000 });
  const closeTour = page.locator('[aria-label="Close tour"]');
  if (await closeTour.isVisible().catch(() => false)) {
    await closeTour.click();
  }
}

test.describe('auth guard and login validation (no backend required)', () => {
  test('unauthenticated visit to a protected route redirects to /login', async ({ page }) => {
    await page.goto(`${BASE}#/`);
    // The guard must land on the real login form — not merely show branding.
    await expect(page.locator('#login-email')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#login-password')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('client-side validation blocks malformed credentials', async ({ page }) => {
    await gotoLogin(page);
    await page.fill('#login-email', 'not-an-email');
    // Blur the email field → inline validation must appear.
    await page.locator('#login-password').focus();
    await expect(page.locator('#login-email-error')).toBeVisible({ timeout: 5_000 });
    await page.fill('#login-password', 'short');
    // Blur the password field → min-length validation must appear.
    await page.locator('#login-email').focus();
    await expect(page.locator('#login-password-error')).toBeVisible({ timeout: 5_000 });
    // The form must refuse to submit while invalid.
    await expect(page.locator('button[type="submit"]')).toBeDisabled();
  });

  test('demo button never fabricates a session when the server has not enabled demo mode', async ({ page }) => {
    test.skip(BACKEND_LIVE, 'Offline-only assertion — a live backend may legitimately enable demo mode.');
    await gotoLogin(page);
    await page.getByRole('button', { name: /Demo Account/i }).click();
    await expect(page.getByText(/Demo mode is not enabled/i)).toBeVisible({ timeout: 15_000 });
    const token = await page.evaluate(() => sessionStorage.getItem('pern_auth_token'));
    expect(token).toBeNull();
    await expect(page.locator('#login-email')).toBeVisible();
  });
});

test.describe('real-credential auth flows (requires E2E_EMAIL/E2E_PASSWORD + live backend)', () => {
  test.skip(!HAS_CREDS, 'Set E2E_EMAIL and E2E_PASSWORD with a real account to run these specs.');

  // Login rate limiting is a real security control (5/min/IP). UI-logging-in
  // for every spec would trip it, so one REAL server session is created up
  // front via the API and injected into the other specs. The canonical
  // form-login flow still has its own dedicated spec below.
  let sharedToken: string | null = null;
  test.beforeAll(async ({ request }) => {
    if (!HAS_CREDS) return;
    const res = await request.post('/api/auth/login', {
      data: { email: E2E_EMAIL, password: E2E_PASSWORD },
    });
    if (res.ok()) {
      sharedToken = (await res.json()).accessToken;
    }
  });

  async function gotoAuthenticated(page: Page) {
    expect(sharedToken, 'shared session token missing — the beforeAll API login did not succeed').toBeTruthy();
    await page.addInitScript((t: string) => {
      try { sessionStorage.setItem('pern_auth_token', t); } catch { /* storage unavailable */ }
    }, sharedToken!);
    await page.goto(`${BASE}#/`);
    await waitForDashboard(page);
  }

  test('valid credentials land on the dashboard shell', async ({ page }) => {
    await gotoLogin(page);
    await signIn(page, E2E_EMAIL!, E2E_PASSWORD!);
    await waitForDashboard(page);
    await expect(page.locator('#login-email')).toHaveCount(0);
    expect(page.url()).toContain('#/');
  });

  test('wrong password stays on login and surfaces an error', async ({ page }) => {
    await gotoLogin(page);
    await signIn(page, E2E_EMAIL!, 'definitely-wrong-password-000');
    // Error feedback must appear; the visitor must NOT enter the app shell.
    await expect(page.getByText(/Login failed|Invalid email or password/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#login-email')).toBeVisible();
    await expect(page.locator('[aria-label="Toggle navigation"]')).toHaveCount(0);
  });

  test('logout returns to the login page and clears the session', async ({ page }) => {
    await gotoAuthenticated(page);

    await page.getByRole('button', { name: /Logout|Sign out/i }).first().click();
    await expect(page.locator('#login-email')).toBeVisible({ timeout: 15_000 });
    const token = await page.evaluate(() => sessionStorage.getItem('pern_auth_token'));
    expect(token).toBeNull();
  });

  test('404 page shows for an unknown route (authenticated)', async ({ page }) => {
    await gotoAuthenticated(page);

    await page.goto(`${BASE}#/nonexistent-route`);
    await expect(page.getByText(/Page not found/i).first()).toBeVisible({ timeout: 15_000 });
  });

  test('language switcher toggles EN/AR', async ({ page }) => {
    await gotoAuthenticated(page);

    const langBtn = page.locator('button[title]').filter({ hasText: /Arabic|English|العربية/ }).first();
    await expect(langBtn).toBeVisible({ timeout: 10_000 });
    const textBefore = await langBtn.textContent();
    await langBtn.click();
    await expect(langBtn).not.toHaveText(textBefore || '', { timeout: 5_000 });
  });

  test('command palette opens with Ctrl+K', async ({ page }) => {
    await gotoAuthenticated(page);

    await page.keyboard.press('Control+k');
    const input = page.locator('input[placeholder*="Search"], input[placeholder*="search"], input[type="text"]').last();
    await expect(input).toBeVisible({ timeout: 5_000 });
  });
});
