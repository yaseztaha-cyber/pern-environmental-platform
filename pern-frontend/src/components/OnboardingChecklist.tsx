import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router';
import { Cpu, Gauge, BellRing, BrainCircuit, UserCheck, X } from 'lucide-react';
import { Card, Btn, Pill } from './ui';
import { useI18n } from '../lib/i18n';

const STEP_DEFS = [
  {
    key: 'pern_onboarded_connect_device',
    titleKey: 'checklist.step.connect.title',
    descKey: 'checklist.step.connect.desc',
    fallbackTitle: 'Connect Device',
    fallbackDesc: 'Register and connect your first IoT sensor device to start receiving data.',
    icon: Cpu,
    action: '/device-connection',
  },
  {
    key: 'pern_onboarded_view_sensors',
    titleKey: 'checklist.step.sensors.title',
    descKey: 'checklist.step.sensors.desc',
    fallbackTitle: 'View Sensors',
    fallbackDesc: 'Browse live and virtual sensor readings in real time.',
    icon: Gauge,
    action: '/sensors',
  },
  {
    key: 'pern_onboarded_create_alert',
    titleKey: 'checklist.step.alert.title',
    descKey: 'checklist.step.alert.desc',
    fallbackTitle: 'Create Alert',
    fallbackDesc: 'Set up automated alerts to get notified when thresholds are breached.',
    icon: BellRing,
    action: '/alerts',
  },
  {
    key: 'pern_onboarded_explore_ai',
    titleKey: 'checklist.step.ai.title',
    descKey: 'checklist.step.ai.desc',
    fallbackTitle: 'Explore AI',
    fallbackDesc: 'Use the AI engine for predictions, anomaly detection, and smart analysis.',
    icon: BrainCircuit,
    action: '/ai',
  },
  {
    key: 'pern_onboarded_complete_profile',
    titleKey: 'checklist.step.profile.title',
    descKey: 'checklist.step.profile.desc',
    fallbackTitle: 'Complete Profile',
    fallbackDesc: 'Fill in your profile details and configure organization settings.',
    icon: UserCheck,
    action: '/settings',
  },
];

const DISMISS_KEY = 'pern_onboarded:checklist';

export default function OnboardingChecklist() {
  const { t } = useI18n();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const navigate = useNavigate();

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, 'true');
    } catch { /* ignore */ }
    setDismissed(true);
  }, []);

  if (dismissed) return null;

  const readDone = (key: string) => {
    try {
      return localStorage.getItem(key) === 'true';
    } catch {
      return false;
    }
  };
  const completedCount = STEP_DEFS.filter(s => readDone(s.key)).length;

  return (
    <Card hover={false} className="mb-4 md:mb-6 animate-fade-in-up">
      <div className="flex items-center justify-between p-4 border-b border-[var(--border)]">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t('checklist.title', 'Getting Started')}</h3>
          <Pill tone={completedCount === STEP_DEFS.length ? 'emerald' : 'cyan'}>
            {completedCount}/{STEP_DEFS.length}
          </Pill>
        </div>
        <button
          onClick={dismiss}
          className="min-w-[44px] min-h-[44px] p-1 rounded-[var(--radius-xs)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors flex items-center justify-center"
          aria-label={t('checklist.dismiss', 'Dismiss checklist')}
          title={t('checklist.dismiss', 'Dismiss checklist')}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="p-4 space-y-3">
        {STEP_DEFS.map(step => {
          const completed = readDone(step.key);
          const Icon = step.icon;
          return (
            <div key={step.key} className="flex items-center gap-3 group">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                completed
                  ? 'bg-[var(--emerald-dim)] text-[var(--emerald)]'
                  : 'bg-[var(--surface-hover)] text-[var(--text-tertiary)]'
              }`}>
                {completed ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <Icon size={14} aria-hidden="true" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`text-sm font-medium ${completed ? 'text-[var(--text-tertiary)] line-through' : 'text-[var(--text-primary)]'}`}>
                    {t(step.titleKey, step.fallbackTitle)}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-tertiary)] mt-0.5">{t(step.descKey, step.fallbackDesc)}</p>
              </div>
              {!completed && (
                <Btn
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate(step.action)}
                >
                  {t('checklist.go', 'Go')}
                </Btn>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
