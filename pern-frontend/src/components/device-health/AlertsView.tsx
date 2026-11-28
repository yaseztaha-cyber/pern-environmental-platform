import { AlertTriangle, ShieldCheck, ShieldAlert } from 'lucide-react';
import { Card, Btn, Pill } from '../ui';

type TFunc = (key: string, fallback?: string, params?: Record<string, string>) => string;

interface Alert {
  type: string;
  severity: 'warning' | 'critical';
  message: string;
  deviceId?: string;
  deviceName?: string;
}

export default function AlertsView({ filteredAlerts, alertFilter, setAlertFilter, allAlerts, t }: {
  filteredAlerts: Alert[];
  alertFilter: 'all' | 'warning' | 'critical';
  setAlertFilter: (f: 'all' | 'warning' | 'critical') => void;
  allAlerts: Alert[];
  t: TFunc;
}) {
  return (
    <Card hover={false} className="mb-6">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="section-label mb-0 mr-auto">{t('deviceHealth.activeAlerts', 'Active Health Alerts')}</div>
        {(['all', 'warning', 'critical'] as const).map(f => (
          <Btn key={f} variant={alertFilter === f ? 'primary' : 'ghost'} size="sm" onClick={() => setAlertFilter(f)}>
            {f === 'all' ? t('deviceHealth.severity.all', 'All') : f === 'warning' ? t('deviceHealth.severity.warning', 'Warning') : t('deviceHealth.severity.critical', 'Critical')}
            {f !== 'all' && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px]" style={{ background: f === 'critical' ? 'var(--rose-dim)' : 'var(--amber-dim)', color: f === 'critical' ? 'var(--rose)' : 'var(--amber)' }}>
                {allAlerts.filter(a => a.severity === f).length}
              </span>
            )}
          </Btn>
        ))}
      </div>
      {filteredAlerts.length === 0 ? (
        <div className="text-sm text-[var(--text-tertiary)] py-4 flex items-center gap-2">
          <ShieldCheck size={16} className="text-[var(--emerald)]" /> {alertFilter === 'all' ? t('deviceHealth.noAlerts', 'No alerts. All devices healthy.') : t('deviceHealth.noAlertsFiltered', 'No {filter} alerts. All devices healthy.', { filter: alertFilter === 'warning' ? t('deviceHealth.severity.warning', 'warning') : t('deviceHealth.severity.critical', 'critical') })}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredAlerts.map((a, i) => (
            <div key={i} className="flex items-center justify-between gap-3 p-3 rounded-[var(--radius-md)] bg-white/[0.03] border border-[var(--border)]">
              <div className="flex items-center gap-3 min-w-0">
                <AlertTriangle size={16} className={a.severity === 'critical' ? 'text-[var(--rose)] shrink-0' : 'text-[var(--amber)] shrink-0'} />
                <div className="min-w-0">
                  <span className="font-medium text-[var(--text-primary)] text-sm">{a.deviceName}</span>
                  <span className="text-[var(--text-tertiary)] text-sm"> — {a.message}</span>
                </div>
              </div>
              <Pill tone={a.severity === 'critical' ? 'rose' : 'amber'} className="shrink-0">{a.severity === 'critical' ? t('deviceHealth.severityLabel.critical', 'CRITICAL') : t('deviceHealth.severityLabel.warning', 'WARNING')}</Pill>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
