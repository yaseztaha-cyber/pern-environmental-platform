import { AlertTriangle, CheckCircle, Loader2, Cpu, Wrench } from 'lucide-react';
import { Card, SectionTitle, Pill } from '../ui';

type TFunc = (key: string, fallback?: string, params?: Record<string, string>) => string;

interface MaintenanceResult {
  overallHealth: 'good' | 'fair' | 'poor' | 'critical';
  issues: Array<{ sensor: string; issue: string; urgency: string }>;
  maintenanceSchedule: Array<{ task: string; dueIn: string; priority: string }>;
  predictedFailures: Array<{ component: string; probability: number; timeframe: string }>;
  recommendations: Array<{ title: string; description: string; priority: string }>;
}

const MAINTENANCE_HEALTH_TONES: Record<string, 'emerald' | 'amber' | 'rose'> = { good: 'emerald', fair: 'amber', poor: 'rose', critical: 'rose' };
const PRIORITY_TONES: Record<string, 'rose' | 'amber' | 'emerald'> = { high: 'rose', medium: 'amber', low: 'emerald' };

function MiniStat({ label, value, tone }: { label: string; value: string; tone: string }) {
  const color = tone === 'rose' ? 'var(--rose)' : tone === 'amber' ? 'var(--amber)' : tone === 'cyan' ? 'var(--cyan)' : 'var(--indigo)';
  return (
    <div className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border)]">
      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">{label}</div>
      <div className="text-sm font-medium mt-0.5" style={{ color }}>{value}</div>
    </div>
  );
}

export default function PredictiveMaintenanceSection({ maintenance, maintenanceLoading, deviceId, t }: {
  maintenance: MaintenanceResult | null;
  maintenanceLoading: boolean;
  deviceId?: string;
  t: TFunc;
}) {
  return (
    <Card hover={false}>
      <SectionTitle>
        <span className="flex items-center gap-2">
          <Wrench size={18} className="text-[var(--amber)]" />
          {t('ai.maint.title', 'Predictive Maintenance')}
          {deviceId && <Pill tone="cyan" className="ms-2">{deviceId}</Pill>}
        </span>
      </SectionTitle>
      {maintenanceLoading && !maintenance ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--text-secondary)]">
          <Loader2 size={14} className="animate-spin" /> {t('ai.maint.loading', 'Analyzing sensor health…')}
        </div>
      ) : !maintenance ? (
        <div className="py-6 text-center text-sm text-[var(--text-secondary)]">{t('ai.maint.unavailable', 'Maintenance analysis unavailable.')}</div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <MiniStat label={t('ai.maint.overallHealth', 'Overall health')} value={maintenance.overallHealth.toUpperCase()} tone={MAINTENANCE_HEALTH_TONES[maintenance.overallHealth] === 'emerald' ? 'cyan' : MAINTENANCE_HEALTH_TONES[maintenance.overallHealth]} />
            <MiniStat label={t('ai.maint.issues', 'Issues')} value={String(maintenance.issues.length)} tone="rose" />
            <MiniStat label={t('ai.maint.schedule', 'Schedule')} value={String(maintenance.maintenanceSchedule.length)} tone="amber" />
            <MiniStat label={t('ai.maint.failures', 'Predicted failures')} value={String(maintenance.predictedFailures.length)} tone="violet" />
          </div>

          {maintenance.issues.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">{t('ai.maint.issues', 'Issues')}</div>
              {maintenance.issues.map((issue, i) => (
                <div key={i} className="flex items-start gap-2 p-3 bg-[var(--bg-tertiary)] rounded-lg border border-[var(--border)]">
                  <AlertTriangle size={14} className={`shrink-0 mt-0.5 ${issue.urgency === 'high' ? 'text-[var(--rose)]' : 'text-[var(--amber)]'}`} />
                  <div className="text-xs text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">{issue.sensor}</span> — {issue.issue}
                  </div>
                  <Pill tone={issue.urgency === 'high' ? 'rose' : 'amber'} className="ms-auto">{issue.urgency.toUpperCase()}</Pill>
                </div>
              ))}
            </div>
          )}

          {maintenance.maintenanceSchedule.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">{t('ai.maint.schedule', 'Maintenance schedule')}</div>
              {maintenance.maintenanceSchedule.map((task, i) => (
                <div key={i} className="flex items-center gap-2 p-3 bg-[var(--bg-tertiary)] rounded-lg border border-[var(--border)]">
                  <CheckCircle size={14} className="shrink-0 text-[var(--emerald)]" />
                  <div className="text-xs text-[var(--text-secondary)] flex-1">{task.task}</div>
                  <span className="text-[10px] text-[var(--text-tertiary)]">{task.dueIn}</span>
                  <Pill tone={PRIORITY_TONES[task.priority] || 'amber'}>{task.priority.toUpperCase()}</Pill>
                </div>
              ))}
            </div>
          )}

          {maintenance.predictedFailures.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">{t('ai.maint.predicted', 'Predicted failures')}</div>
              {maintenance.predictedFailures.map((f, i) => (
                <div key={i} className="flex items-center gap-2 p-3 bg-[var(--bg-tertiary)] rounded-lg border border-[var(--border)]">
                  <Cpu size={14} className="shrink-0 text-[var(--rose)]" />
                  <div className="text-xs text-[var(--text-secondary)] flex-1">{f.component}</div>
                  <span className="text-[10px] text-[var(--text-tertiary)]">{t('ai.maint.timeframe', 'timeframe')}: {f.timeframe}</span>
                  <Pill tone="rose">{(f.probability * 100).toFixed(0)}%</Pill>
                </div>
              ))}
            </div>
          )}

          {maintenance.issues.length === 0 && (
            <div className="flex items-center gap-2 p-3 bg-[var(--bg-tertiary)] rounded-lg border border-[var(--border)] text-xs text-[var(--emerald)]">
              <CheckCircle size={14} /> {t('ai.maint.noIssues', 'All sensors healthy — no maintenance required.')}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
