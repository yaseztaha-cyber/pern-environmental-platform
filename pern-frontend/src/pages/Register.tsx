import { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { register } from '../lib/auth';
import { useI18n } from '../lib/i18n';
import { Loader2, UserPlus, Mail, Lock, User, ArrowLeft } from 'lucide-react';
import { showToast } from '../components/Toast';
import { Btn, Card } from '../components/ui';
import { PernLogo } from '../components/PernLogo';

export default function Register() {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const [fieldErrors, setFieldErrors] = useState<{name?: string; email?: string; password?: string; confirmPassword?: string}>({});
  const [touched, setTouched] = useState<{name?: boolean; email?: boolean; password?: boolean; confirmPassword?: boolean}>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  function validateField(fieldName: string, value: string): string {
    if (fieldName === 'name') {
      if (!value.trim()) return t('register.validation.nameRequired', 'Name is required');
    }
    if (fieldName === 'email') {
      if (!value) return t('register.validation.emailRequired', 'Email is required');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return t('register.validation.emailInvalid', 'Invalid email');
    }
    if (fieldName === 'password') {
      if (!value) return t('register.validation.passwordRequired', 'Password is required');
      if (value.length < 8) return t('register.validation.passwordMin', 'Min 8 characters');
    }
    if (fieldName === 'confirmPassword') {
      if (!value) return t('register.validation.confirmRequired', 'Please confirm your password');
      if (value !== password) return t('register.validation.passwordMismatch', 'Passwords do not match');
    }
    return '';
  }

  function handleFieldChange(fieldName: string, value: string) {
    if (touched[fieldName as keyof typeof touched]) {
      setFieldErrors(prev => ({ ...prev, [fieldName]: validateField(fieldName, value) }));
      if (fieldName === 'password' && touched.confirmPassword) {
        setFieldErrors(prev => ({ ...prev, confirmPassword: validateField('confirmPassword', confirmPassword) }));
      }
    }
  }

  function handleFieldBlur(fieldName: string, value: string) {
    setTouched(prev => ({ ...prev, [fieldName]: true }));
    setFieldErrors(prev => ({ ...prev, [fieldName]: validateField(fieldName, value) }));
    if (fieldName === 'password' && touched.confirmPassword) {
      setFieldErrors(prev => ({ ...prev, confirmPassword: validateField('confirmPassword', confirmPassword) }));
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameError = validateField('name', name);
    const emailError = validateField('email', email.trim());
    const passwordError = validateField('password', password);
    const confirmError = validateField('confirmPassword', confirmPassword);
    if (nameError || emailError || passwordError || confirmError) {
      setTouched({ name: true, email: true, password: true, confirmPassword: true });
      setFieldErrors({ name: nameError, email: emailError, password: passwordError, confirmPassword: confirmError });
      showToast(t('register.fillAll', 'Please fill in all fields'), 'error');
      // Focus the first invalid field
      if (nameError) nameRef.current?.focus();
      else if (emailError) emailRef.current?.focus();
      else if (passwordError) passwordRef.current?.focus();
      else confirmRef.current?.focus();
      return;
    }
    setLoading(true);
    try {
      await register(name.trim(), email.trim(), password);
      showToast(t('register.success', 'Account created! Check your email to verify.'), 'success');
      navigate('/login');
    } catch (err: any) {
      showToast(err.message || t('register.failed', 'Registration failed'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-0)] px-4 py-8">
      <div className="w-full max-w-md">
        <div className="text-center mb-8 animate-fade-in-up">
          <PernLogo size={72} className="mx-auto mb-4" />
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-gradient">{t('register.title', 'Create Account')}</h1>
          <p className="text-[var(--text-tertiary)] mt-2 text-sm">{t('register.subtitle', 'Join the Environmental Intelligence Platform')}</p>
        </div>

        <Card hover={false} className="animate-fade-in-up stagger-1">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="register-name" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">{t('register.name', 'Full Name')}</label>
              <div className="relative">
                <User size={16} aria-hidden="true" className="absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 text-[var(--text-disabled)]" />
                <input
                  ref={nameRef}
                  id="register-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => { setName(e.target.value); handleFieldChange('name', e.target.value); }}
                  onBlur={(e) => handleFieldBlur('name', e.target.value)}
                  className={`w-full pl-10 rtl:pl-4 rtl:pr-10 pr-4 py-2.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)] transition-colors ${fieldErrors.name && touched.name ? 'border-red-500' : 'border-[var(--border)]'}`}
                  placeholder={t('register.namePlaceholder', 'Your name')}
                  aria-invalid={!!(fieldErrors.name && touched.name)}
                  aria-describedby={fieldErrors.name && touched.name ? 'register-name-error' : undefined}
                />
              </div>
              {fieldErrors.name && touched.name && (
                <p id="register-name-error" role="alert" className="text-red-500 text-xs mt-1">{fieldErrors.name}</p>
              )}
            </div>

            <div>
              <label htmlFor="register-email" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">{t('register.email', 'Email')}</label>
              <div className="relative">
                <Mail size={16} aria-hidden="true" className="absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 text-[var(--text-disabled)]" />
                <input
                  ref={emailRef}
                  id="register-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); handleFieldChange('email', e.target.value); }}
                  onBlur={(e) => handleFieldBlur('email', e.target.value)}
                  className={`w-full pl-10 rtl:pl-4 rtl:pr-10 pr-4 py-2.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)] transition-colors ${fieldErrors.email && touched.email ? 'border-red-500' : 'border-[var(--border)]'}`}
                  placeholder={t('register.emailPlaceholder', 'you@example.com')}
                  autoComplete="email"
                  aria-invalid={!!(fieldErrors.email && touched.email)}
                  aria-describedby={fieldErrors.email && touched.email ? 'register-email-error' : undefined}
                />
              </div>
              {fieldErrors.email && touched.email && (
                <p id="register-email-error" role="alert" className="text-red-500 text-xs mt-1">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label htmlFor="register-password" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">{t('register.password', 'Password')}</label>
              <div className="relative">
                <Lock size={16} aria-hidden="true" className="absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 text-[var(--text-disabled)]" />
                <input
                  ref={passwordRef}
                  id="register-password"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); handleFieldChange('password', e.target.value); }}
                  onBlur={(e) => handleFieldBlur('password', e.target.value)}
                  className={`w-full pl-10 rtl:pl-4 rtl:pr-10 pr-4 py-2.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)] transition-colors ${fieldErrors.password && touched.password ? 'border-red-500' : 'border-[var(--border)]'}`}
                  placeholder={t('register.passwordPlaceholder', 'Min. 8 characters')}
                  autoComplete="new-password"
                  aria-invalid={!!(fieldErrors.password && touched.password)}
                  aria-describedby={fieldErrors.password && touched.password ? 'register-password-error' : undefined}
                />
              </div>
              {fieldErrors.password && touched.password && (
                <p id="register-password-error" role="alert" className="text-red-500 text-xs mt-1">{fieldErrors.password}</p>
              )}
            </div>

            <div>
              <label htmlFor="register-confirm" className="block text-sm font-medium text-[var(--text-secondary)] mb-1.5">{t('register.confirmPassword', 'Confirm Password')}</label>
              <div className="relative">
                <Lock size={16} aria-hidden="true" className="absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 text-[var(--text-disabled)]" />
                <input
                  ref={confirmRef}
                  id="register-confirm"
                  name="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => { setConfirmPassword(e.target.value); handleFieldChange('confirmPassword', e.target.value); }}
                  onBlur={(e) => handleFieldBlur('confirmPassword', e.target.value)}
                  className={`w-full pl-10 rtl:pl-4 rtl:pr-10 pr-4 py-2.5 rounded-[var(--radius-sm)] bg-[var(--surface)] border text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)] transition-colors ${fieldErrors.confirmPassword && touched.confirmPassword ? 'border-red-500' : 'border-[var(--border)]'}`}
                  placeholder={t('register.confirmPasswordPlaceholder', 'Re-enter your password')}
                  autoComplete="new-password"
                  aria-invalid={!!(fieldErrors.confirmPassword && touched.confirmPassword)}
                  aria-describedby={fieldErrors.confirmPassword && touched.confirmPassword ? 'register-confirm-error' : undefined}
                />
              </div>
              {fieldErrors.confirmPassword && touched.confirmPassword && (
                <p id="register-confirm-error" role="alert" className="text-red-500 text-xs mt-1">{fieldErrors.confirmPassword}</p>
              )}
            </div>

            <Btn type="submit" variant="primary" disabled={loading || !name.trim() || !email.trim() || !password || !confirmPassword || !!fieldErrors.name || !!fieldErrors.email || !!fieldErrors.password || !!fieldErrors.confirmPassword} className="w-full justify-center gap-2">
              {loading ? <Loader2 size={18} aria-hidden="true" className="animate-spin" /> : <UserPlus size={18} aria-hidden="true" />}
              {t('register.submit', 'Create Account')}
            </Btn>
          </form>

          <div className="mt-4 text-center text-sm text-[var(--text-tertiary)]">
            {t('register.hasAccount', 'Already have an account?')}{' '}
            <Link to="/login" className="text-[var(--emerald)] hover:underline">{t('register.signIn', 'Sign in')}</Link>
          </div>
        </Card>

        <div className="text-center mt-6">
          <Link to="/" className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] hover:text-[var(--emerald)] transition-colors">
            <ArrowLeft size={12} aria-hidden="true" />
            {t('login.backLink', 'Back to the landing page')}
          </Link>
        </div>
      </div>
    </div>
  );
}
