import { useState, useEffect, useRef } from 'react';
import { useI18n } from '../lib/i18n';

export default function OnboardingModal() {
  const { t } = useI18n();
  const nextRef = useRef<HTMLButtonElement>(null);
  const [show, setShow] = useState(() => {
    try {
      return !localStorage.getItem('pern_onboarded');
    } catch {
      return false;
    }
  });
  const [step, setStep] = useState(0);

  const ONBOARDING_STEPS = [
    {
      title: t('onboarding.step1.title', 'Welcome to PERN'),
      description: t('onboarding.step1.desc', 'Your comprehensive Environmental Intelligence Platform for real-time monitoring, AI analysis, and automation.'),
    },
    {
      title: t('onboarding.step2.title', 'Live Mode vs Simulation'),
      description: t('onboarding.step2.desc', 'Toggle between real MQTT sensor data (Live) and simulated data. Live mode requires a running MQTT broker.'),
    },
    {
      title: t('onboarding.step3.title', 'Virtual Sensors'),
      description: t('onboarding.step3.desc', 'PERN automatically computes 10 virtual (soft) sensors from your physical readings with confidence scores.'),
    },
    {
      title: t('onboarding.step4.title', 'Automation & Control'),
      description: t('onboarding.step4.desc', 'Create rules that automatically control devices (fans, pumps, buzzers) and send real push notifications via ntfy.'),
    },
  ];

  const finish = () => {
    try {
      localStorage.setItem('pern_onboarded', 'true');
    } catch { /* ignore */ }
    setShow(false);
  };

  useEffect(() => {
    if (!show) return;
    // Autofocus the primary action on desktop pointers only
    try {
      if (window.matchMedia('(pointer:fine)').matches) nextRef.current?.focus();
    } catch { /* ignore */ }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  if (!show) return null;

  const next = () => {
    if (step < ONBOARDING_STEPS.length - 1) {
      setStep(step + 1);
    } else {
      finish();
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[100] p-4" role="dialog" aria-modal="true" aria-label={t('onboarding.tourLabel', 'Onboarding tour')}
      onClick={finish}
      onKeyDown={(e) => { if (e.key === 'Escape') finish(); }}>
      <div className="glass max-w-lg w-full p-8 rounded-3xl relative" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={finish}
          aria-label={t('onboarding.close', 'Close tour')}
          className="absolute top-4 right-4 rtl:right-auto rtl:left-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-sm transition-colors"
        >
          ✕
        </button>
        <div className="text-[var(--emerald)] text-xs tracking-widest mb-1">{t('onboarding.stepOf', 'STEP {step} / {total}', { step: step + 1, total: ONBOARDING_STEPS.length })}</div>
        <div className="text-2xl font-semibold tracking-tight mb-3">{ONBOARDING_STEPS[step].title}</div>
        <p className="text-[var(--text-secondary)] mb-8 leading-relaxed">{ONBOARDING_STEPS[step].description}</p>

        <div className="flex gap-3">
          <button
            onClick={finish}
            className="flex-1 py-3 bg-white/10 hover:bg-white/20 rounded-2xl text-sm"
          >
            {t('onboarding.skip', 'Skip Tour')}
          </button>
          <button
            onClick={next}
            ref={nextRef}
            className="flex-1 py-3 bg-[var(--emerald)] hover:opacity-90 rounded-2xl text-sm font-medium"
          >
            {step === ONBOARDING_STEPS.length - 1 ? t('onboarding.getStarted', 'Get Started') : t('onboarding.next', 'Next')}
          </button>
        </div>
      </div>
    </div>
  );
}
