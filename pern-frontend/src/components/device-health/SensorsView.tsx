import { Activity, AlertTriangle, ShieldCheck, Gauge as GaugeIcon } from 'lucide-react';
import { Card, StatCard, Pill } from '../ui';

type TFunc = (key: string, fallback?: string, params?: Record<string, string>) => string;

interface SensorStats {
  total: number;
  healthy: number;
  degraded: number;
  failed: number;
  overall: number;
}

function scoreGrad(score: number): string {
  if (score >= 80) return 'linear-gradient(90deg, #059669, #34d399)';
  if (score >= 60) return 'linear-gradient(90deg, #d97706, #fbbf24)';
  return 'linear-gradient(90deg, #e11d48, #fb7185)';
}

export default function SensorsView({ fleetSensorStats, sensorsByKey, t }: {
  fleetSensorStats: SensorStats;
  sensorsByKey: Record<string, any[]>;
  t: TFunc;
}) {
  return (
    <div className="space-y-6 mb-6">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <StatCard label={t('deviceHealth.stat.reports', 'Reports')} value={fleetSensorStats.total} accent="cyan" icon={<Activity size={16} />} />
        <StatCard label={t('deviceHealth.stat.healthy', 'Healthy')} value={fleetSensorStats.healthy} accent="emerald" icon={<ShieldCheck size={16} />} />
        <StatCard label={t('deviceHealth.stat.degraded', 'Degraded')} value={fleetSensorStats.degraded} accent="amber" icon={<AlertTriangle size={16} />} />
        <StatCard label={t('deviceHealth.stat.failed', 'Failed')} value={fleetSensorStats.failed} accent="rose" icon={<AlertTriangle size={16} />} />
        <StatCard label={t('deviceHealth.stat.sensorHealth', 'Sensor Health')} value={fleetSensorStats.overall} unit="%" accent={fleetSensorStats.overall >= 80 ? 'emerald' : fleetSensorStats.overall >= 60 ? 'amber' : 'rose'} icon={<GaugeIcon size={16} />} />
      </div>

      <Card hover={false}>
        <div className="flex items-center justify-between mb-3">
          <div className="section-label mb-0">{t('deviceHealth.sensorFleetByType', 'Sensor Fleet — By Type')}</div>
          <Pill tone="cyan">{t('deviceHealth.sensorTypes', '{count} sensor types', { count: String(Object.keys(sensorsByKey).length) })}</Pill>
        </div>
        {Object.keys(sensorsByKey).length === 0 ? (
          <div className="text-sm text-[var(--text-tertiary)] py-4">{t('deviceHealth.noSensorReadings', 'No sensor readings available yet. Keep live mode running to build sensor health.')}</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {Object.entries(sensorsByKey).map(([key, reports]) => {
              const healthy = reports.filter((r: any) => r.status === 'healthy').length;
              const degraded = reports.filter((r: any) => r.status === 'degraded').length;
              const failed = reports.filter((r: any) => r.status === 'failed').length;
              const worst = reports.reduce((m: number, r: any) => Math.max(m, r.severity), 0);
              const reasons = reports.filter((r: any) => r.reason).slice(0, 2).map((r: any) => r.reason);
              const tone = failed > 0 ? 'rose' as const : degraded > 0 ? 'amber' as const : 'emerald' as const;
              return (
                <div key={key} className="rounded-[var(--radius-md)] border p-3" style={{ borderColor: tone === 'emerald' ? 'var(--border)' : tone === 'amber' ? 'rgba(251,191,36,0.3)' : 'rgba(251,113,113,0.3)', background: tone === 'emerald' ? 'rgba(255,255,255,0.02)' : tone === 'amber' ? 'rgba(251,191,36,0.06)' : 'rgba(251,113,113,0.06)' }}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wide">{key}</span>
                    <Pill tone={tone} className="text-[9px]">{reports.length} {t(reports.length > 1 ? 'deviceHealth.devices' : 'deviceHealth.device', reports.length > 1 ? 'devices' : 'device')}</Pill>
                  </div>
                  <div className="flex gap-2 mb-1.5">
                    {failed > 0 && <span className="text-[10px] text-[var(--rose)] font-semibold">{failed} {t('deviceHealth.failedWord', 'failed')}</span>}
                    {degraded > 0 && <span className="text-[10px] text-[var(--amber)] font-semibold">{degraded} {t('deviceHealth.degradedWord', 'degraded')}</span>}
                    {healthy > 0 && <span className="text-[10px] text-[var(--emerald)] font-semibold">{healthy} {t('deviceHealth.healthyWord', 'healthy')}</span>}
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden">
                    <div className="h-full transition-all duration-700" style={{ width: `${worst > 0 ? Math.min(100, worst) : 0}%`, background: scoreGrad(Math.max(1, 100 - worst)) }} />
                  </div>
                  {reasons.length > 0 && (
                    <div className="mt-1.5 text-[10px] text-[var(--text-tertiary)] leading-tight">
                      {reasons.join(' • ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
