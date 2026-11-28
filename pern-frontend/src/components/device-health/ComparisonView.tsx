import { Card, Pill } from '../ui';
import { formatUptime } from '../../lib/device-health';

type TFunc = (key: string, fallback?: string, params?: Record<string, string>) => string;

function alertTypeLabel(t: TFunc, type: string): string {
  return t(`deviceHealth.alertType.${type}`, type.replace('_', ' '));
}

export default function ComparisonView({ devices, t }: {
  devices: any[];
  t: TFunc;
}) {
  return (
    <Card hover={false} className="mb-6">
      <div className="section-label mb-3">{t('deviceHealth.deviceComparison', 'Device Comparison')}</div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[var(--text-tertiary)] border-b border-[var(--border)]">
              <th className="text-left py-2 pr-4 font-medium">{t('deviceHealth.col.device', 'Device')}</th>
              <th className="text-left py-2 pr-4 font-medium">{t('deviceHealth.col.status', 'Status')}</th>
              <th className="text-right py-2 pr-4 font-medium">{t('deviceHealth.col.health', 'Health')}</th>
              <th className="text-left py-2 pr-4 font-medium">{t('deviceHealth.col.signal', 'Signal')}</th>
              <th className="text-left py-2 pr-4 font-medium">{t('deviceHealth.col.memory', 'Memory')}</th>
              <th className="text-left py-2 pr-4 font-medium">{t('deviceHealth.col.uptime', 'Uptime')}</th>
              <th className="text-right py-2 pr-4 font-medium">{t('deviceHealth.col.cpu', 'CPU')}</th>
              <th className="text-left py-2 pr-4 font-medium">{t('deviceHealth.col.trend', 'Trend')}</th>
              <th className="text-right py-2 pr-4 font-medium">{t('deviceHealth.col.rul', 'RUL')}</th>
              <th className="text-left py-2 font-medium">{t('deviceHealth.col.alerts', 'Alerts')}</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d: any) => (
              <tr key={d.id} className="border-b border-[var(--border)] hover:bg-white/[0.02]">
                <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)]">{d.name}</td>
                <td className="py-2.5 pr-4">
                  <Pill tone={d.status === 'online' ? 'emerald' : 'rose'}>{d.status === 'online' ? t('deviceHealth.status.online', 'ONLINE') : d.status === 'offline' ? t('deviceHealth.status.offline', 'OFFLINE') : d.status.toUpperCase()}</Pill>
                </td>
                <td className="py-2.5 pr-4 text-right">
                  <span className={`font-semibold ${d.healthScore >= 80 ? 'text-[var(--emerald)]' : d.healthScore >= 60 ? 'text-[var(--amber)]' : 'text-[var(--rose)]'}`}>
                    {d.healthScore}%
                  </span>
                </td>
                <td className="py-2.5 pr-4">
                  <div className="w-24">
                    <div className="h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden">
                      <div className="h-full" style={{ width: `${d.rssiQuality}%`, background: 'linear-gradient(90deg,var(--emerald),var(--cyan))' }} />
                    </div>
                    <div className="text-[10px] text-[var(--text-tertiary)] mt-0.5">{d.rssi !== null ? `${d.rssi} dBm` : '—'}</div>
                  </div>
                </td>
                <td className="py-2.5 pr-4">
                  <div className="w-24">
                    <div className="h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden">
                      <div className="h-full" style={{ width: `${d.heapHealth}%`, background: 'linear-gradient(90deg,var(--cyan),var(--violet))' }} />
                    </div>
                    <div className="text-[10px] text-[var(--text-tertiary)] mt-0.5">{d.freeHeap !== null ? `${Math.round(d.freeHeap / 1024)} KB` : '—'}</div>
                  </div>
                </td>
                <td className="py-2.5 pr-4">
                  <div className="w-24">
                    <div className="h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden">
                      <div className="h-full" style={{ width: `${d.uptimeQuality}%`, background: 'linear-gradient(90deg,var(--violet),var(--amber))' }} />
                    </div>
                    <div className="text-[10px] text-[var(--text-tertiary)] mt-0.5">{formatUptime(d.uptimeSeconds)}</div>
                  </div>
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-xs text-[var(--text-secondary)]">
                  {d.cpuFreq !== null ? `${d.cpuFreq} MHz` : '—'}
                </td>
                <td className="py-2.5 pr-4">
                  {!d.healthTrend?.direction ? <Pill tone="slate" className="text-[9px]">{t('deviceHealth.trend.none', 'No trend')}</Pill>
                    : d.healthTrend.direction === 'improving' ? <Pill tone="emerald" className="text-[9px]">{t('deviceHealth.trend.improving', 'Improving')}</Pill>
                    : d.healthTrend.direction === 'degrading' ? <Pill tone="rose" className="text-[9px]">{t('deviceHealth.trend.degrading', 'Degrading')}</Pill>
                    : <Pill tone="cyan" className="text-[9px]">{t('deviceHealth.trend.stable', 'Stable')}</Pill>}
                </td>
                <td className="py-2.5 pr-4 text-right font-mono text-xs text-[var(--text-secondary)]">
                  {d.rulDays !== null ? `${d.rulDays}d` : '—'}
                </td>
                <td className="py-2.5">
                  <div className="flex gap-1">
                    {d.alerts.length > 0 ? d.alerts.slice(0, 2).map((a: any, i: number) => (
                      <Pill key={i} tone={a.severity === 'critical' ? 'rose' : 'amber'} className="text-[9px]">{alertTypeLabel(t, a.type)}</Pill>
                    )) : <span className="text-xs text-[var(--text-tertiary)]">{t('deviceHealth.ok', 'OK')}</span>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
