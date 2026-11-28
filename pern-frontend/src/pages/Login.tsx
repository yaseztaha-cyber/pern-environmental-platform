import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth-context';
import { getDemoStatus } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { Loader2, Shield, Zap, Mail, Lock, ArrowRight, AlertTriangle } from 'lucide-react';
import { showToast } from '../components/Toast';
import { Btn, Card } from '../components/ui';
import { PernLogo } from '../components/PernLogo';

const LOCKOUT_THRESHOLD = 3;
const LOCKOUT_DURATION_SEC = 300;

export default function Login() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { login, refresh } = useAuth();

  const [fieldErrors, setFieldErrors] = useState<{email?: string; password?: string}>({});
  const [submitted, setSubmitted] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutEnd, setLockoutEnd] = useState<number | null>(null);
  const [lockoutRemaining, setLockoutRemaining] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Autofocus the email field on desktop pointers only
  useEffect(() => {
    try {
      if (window.matchMedia('(pointer:fine)').matches) emailRef.current?.focus();
    } catch { /* ignore */ }
  }, []);

  function validateField(name: string, value: string): string {
    if (name === 'email') {
      if (!value) return t('login.validation.emailRequired', 'Email is required');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return t('login.validation.emailInvalid', 'Invalid email');
    }
    if (name === 'password') {
      if (!value) return t('login.validation.passwordRequired', 'Password is required');
      if (value.length < 8) return t('login.validation.passwordMin', 'Min 8 characters');
    }
    return '';
  }

  function handleFieldChange(name: string, value: string) {
    if (submitted) {
      setFieldErrors(prev => ({ ...prev, [name]: validateField(name, value) }));
    }
  }

  function handleFieldBlur(name: string, value: string) {
    if (submitted) {
      setFieldErrors(prev => ({ ...prev, [name]: validateField(name, value) }));
    }
  }

  // Lockout countdown — when lockoutEnd is set, tick every second until the
  // lockout expires. A stale interval is cleared on unmount or new lockout.
  useEffect(() => {
    if (lockoutEnd === null) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((lockoutEnd - Date.now()) / 1000));
      setLockoutRemaining(remaining);
      if (remaining <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
      }
    };
    tick();
    timerRef.current = setInterval(tick, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [lockoutEnd]);

  const isLocked = lockoutRemaining > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const emailErr = validateField('email', email);
    const passErr = validateField('password', password);
    setFieldErrors({ email: emailErr, password: passErr });
    if (emailErr || passErr) {
      showToast(t('login.fillAll', 'Please enter email and password'), 'error');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate('/');
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('EMAIL_NOT_VERIFIED') || err?.code === 'EMAIL_NOT_VERIFIED') {
        showToast(t('login.emailNotVerified', 'Please verify your email first. Check your inbox.'), 'error');
        navigate(`/verify-email?email=${encodeURIComponent(email)}`);
      } else {
        showToast(msg || t('login.failed', 'Login failed. Please try again.'), 'error');
      }
      const next = failedAttempts + 1;
      setFailedAttempts(next);
      if (next >= LOCKOUT_THRESHOLD) {
        setLockoutEnd(Date.now() + LOCKOUT_DURATION_SEC * 1000);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    const enabled = await getDemoStatus().catch(() => false);
    if (!enabled) {
      showToast(t('auth.demoUnavailable', 'Demo mode is not enabled on this server. Set DEMO_MODE=true in the backend .env (local development only).'), 'error');
      return;
    }
    sessionStorage.setItem('pern_demo_user', JSON.stringify({
      id: 'demo-user',
      name: 'Demo User',
      email: 'demo@pern.dev',
      role: 'supervisor',
    }));
    // The auth provider only verifies the session on mount, so re-run the
    // server-side check now that the demo marker exists; otherwise the guard
    // would still see isAuthenticated=false and bounce back to /login.
    await refresh();
    navigate('/');
  };

  return (
    <div className="min-h-screen flex-1 flex items-center justify-center bg-[var(--bg-0)] px-4 py-8">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8 animate-fade-in-up">
          <PernLogo size={72} className="mx-auto mb-4" />
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-gradient">{t('login.title', 'PERN Platform')}</h1>
          <p className="text-[var(--text-tertiary)] mt-2 text-sm">{t('login.subtitle', 'Environmental Health Intelligence')}</p>
        </div>

        {/* Card */}
        <Card hover={false} className="w-full animate-fade-in-up stagger-1">
          <h2 className="text-lg font-semibold text-[var(--text-primary)] mb-1">{t('auth.welcomeBack', 'Welcome back')}</h2>
          <p className="text-sm text-[var(--text-tertiary)] mb-6">{t('login.signInSubtitle', 'Sign in to access your environmental monitoring dashboard')}</p>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">{t('login.email', 'Email')}</label>
              <div className="relative">
                <Mail size={16} aria-hidden="true" className="absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 text-[var(--text-disabled)]" />
                <input
                  ref={emailRef}
                  id="login-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); handleFieldChange('email', e.target.value); }}
                  onBlur={(e) => handleFieldBlur('email', e.target.value)}
                  className={`w-full pl-10 rtl:pl-4 rtl:pr-10 pr-4 py-2.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)] transition-colors ${submitted && fieldErrors.email ? 'border-red-500' : 'border-[var(--border)]'}`}
                  placeholder={t('login.emailPlaceholder', 'you@example.com')}
                  autoComplete="email"
                  aria-invalid={submitted && fieldErrors.email ? true : undefined}
                  aria-describedby={submitted && fieldErrors.email ? 'login-email-error' : undefined}
                />
              </div>
              {submitted && fieldErrors.email && (
                <p id="login-email-error" role="alert" className="text-red-500 text-xs mt-1">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="text-sm font-medium text-[var(--text-secondary)]">{t('login.password', 'Password')}</label>
                <Link to="/forgot-password" className="text-xs text-[var(--emerald)] hover:underline">{t('login.forgotPassword', 'Forgot password?')}</Link>
              </div>
              <div className="relative">
                <Lock size={16} aria-hidden="true" className="absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 text-[var(--text-disabled)]" />
                <input
                  ref={passwordRef}
                  id="login-password"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); handleFieldChange('password', e.target.value); }}
                  onBlur={(e) => handleFieldBlur('password', e.target.value)}
                  className={`w-full pl-10 rtl:pl-4 rtl:pr-10 pr-4 py-2.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)] transition-colors ${submitted && fieldErrors.password ? 'border-red-500' : 'border-[var(--border)]'}`}
                  placeholder={t('login.passwordPlaceholder', 'Enter your password')}
                  autoComplete="current-password"
                  aria-invalid={!!(submitted && fieldErrors.password)}
                  aria-describedby={submitted && fieldErrors.password ? 'login-password-error' : undefined}
                />
              </div>
              {submitted && fieldErrors.password && (
                <p id="login-password-error" role="alert" className="text-red-500 text-xs mt-1">{fieldErrors.password}</p>
              )}
            </div>

            {isLocked && (
              <div className="flex items-center gap-3 p-3 rounded-[var(--radius-sm)] bg-[var(--rose-dim)] border border-[rgba(251,113,113,0.3)] text-[var(--rose)] animate-fade-in" role="alert">
                <AlertTriangle size={18} aria-hidden="true" className="shrink-0" />
                <div className="text-sm">
                  <span className="font-medium">{t('login.accountLocked', 'Account temporarily locked.')}</span>{' '}
                  {t('login.tryAgainIn', 'Try again in {seconds} seconds.', { seconds: lockoutRemaining })}
                </div>
              </div>
            )}

            <Btn type="submit" variant="primary" disabled={loading || isLocked || !email.trim() || !password || !!fieldErrors.email || !!fieldErrors.password} className="w-full justify-center gap-2">
              {loading ? <Loader2 size={18} aria-hidden="true" className="animate-spin" /> : <Shield size={18} aria-hidden="true" />}
              {t('login.signInButton', 'Sign In')}
              {!loading && <ArrowRight size={16} aria-hidden="true" className="ml-auto opacity-60 rtl:ml-0 rtl:mr-auto" />}
            </Btn>
          </form>

          {/* Divider */}
          <div className="flex items-center gap-3 my-4">
            <div className="flex-1 h-px bg-[var(--border)]" />
            <span className="text-[11px] text-[var(--text-disabled)] uppercase tracking-wider">{t('login.or', 'or')}</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          {/* Demo Login */}
          <Btn
            variant="ghost"
            onClick={handleDemoLogin}
            className="w-full justify-center gap-3"
          >
            <Zap size={18} aria-hidden="true" />
            {t('auth.demoAccount', 'Continue with Demo Account')}
          </Btn>

          <div className="mt-4 text-center text-sm text-[var(--text-tertiary)]">
            {t('login.noAccount', "Don't have an account?")}{' '}
            <Link to="/register" className="text-[var(--emerald)] hover:underline">{t('login.signUp', 'Sign up')}</Link>
          </div>
        </Card>

        {/* Footer */}
        <div className="text-center mt-6 space-y-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--emerald)] transition-colors"
          >
            {t('login.backLink', 'Back to the landing page')}
          </Link>
          <div className="text-[11px] text-[var(--text-disabled)]">
            {t('login.footerBrand', 'STEM Gharbiya • PERN v2.7 • 2026')}
          </div>
        </div>
      </div>
    </div>
  );
}