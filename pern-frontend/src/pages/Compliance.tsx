import { useState, useEffect, useMemo } from 'react';
import { apiClient } from '../lib/api-client';
import { SENSOR_TYPES } from '../lib/constants';
import { useI18n } from '../lib/i18n';
import { PageHeader, Card, Pill, Btn, ProgressRing, SectionTitle, fmt } from '../components/ui';
import { CheckCircle2, XCircle, AlertTriangle, Download, Globe, BarChart3, HeartPulse, Shield, ShieldCheck } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { ChartGrid, ChartTooltip, CHART_TICK } from '../components/charts';
import type { ComplianceStandard, ComplianceCheck, ComplianceStats, ComplianceTrend } from '../lib/types';

/* ---------- Merged from pages/Vulnerable.tsx (Vulnerable Groups tab) ---------- */

const VULN_GROUPS = [
  { id: 'children', labelKey: 'vulnerable.group.children', label: 'Children (0-12)', thresholds: { pm25: 10, co2: 600, tmp: 32, hum: 70, no2: 15 } },
  { id: 'elderly', labelKey: 'vulnerable.group.elderly', label: 'Elderly (65+)', thresholds: { pm25: 12, co2: 800, tmp: 30, hum: 65, no2: 20 } },
  { id: 'pregnant', labelKey: 'vulnerable.group.pregnant', label: 'Pregnant Women', thresholds: { pm25: 10, co2: 700, tmp: 30, hum: 65, no2: 15 } },
  { id: 'respiratory', labelKey: 'vulnerable.group.respiratory', label: 'Respiratory Conditions', thresholds: { pm25: 8, co2: 500, tmp: 28, hum: 60, no2: 10 } },
  { id: 'cardiovascular', labelKey: 'vulnerable.group.cardiovascular', label: 'Cardiovascular Conditions', thresholds: { pm25: 10, co2: 700, tmp: 30, hum: 65, no2: 12 } },
  { id: 'immunocompromised', labelKey: 'vulnerable.group.immunocompromised', label: 'Immunocompromised', thresholds: { pm25: 8, co2: 600, tmp: 28, hum: 60, no2: 10 } },
  { id: 'general', labelKey: 'vulnerable.group.general', label: 'General Population', thresholds: { pm25: 25, co2: 1000, tmp: 35, hum: 75, no2: 30 } },
];

const VULN_RECOMMENDATIONS: Record<string, string[]> = {
  pm25: ['Close windows and use air purifiers', 'Avoid outdoor exercise during peak hours', 'Wear N95 masks outdoors'],
  co2: ['Open windows for ventilation', 'Reduce indoor occupancy if possible', 'Use CO₂ monitors to track levels'],
  tmp: ['Stay hydrated', 'Use fans or air conditioning', 'Avoid direct sun exposure during peak hours'],
  hum: ['Use dehumidifiers if humidity is high', 'Monitor for mold growth', 'Maintain HVAC systems regularly'],
  no2: ['Avoid areas with heavy traffic', 'Ensure proper ventilation for gas appliances', 'Monitor NO₂ levels near industrial zones'],
};

const VULN_RECOMMENDATION_KEYS: Record<string, string[]> = {
  pm25: ['vulnerable.reco.pm25.0', 'vulnerable.reco.pm25.1', 'vulnerable.reco.pm25.2'],
  co2: ['vulnerable.reco.co2.0', 'vulnerable.reco.co2.1', 'vulnerable.reco.co2.2'],
  tmp: ['vulnerable.reco.tmp.0', 'vulnerable.reco.tmp.1', 'vulnerable.reco.tmp.2'],
  hum: ['vulnerable.reco.hum.0', 'vulnerable.reco.hum.1', 'vulnerable.reco.hum.2'],
  no2: ['vulnerable.reco.no2.0', 'vulnerable.reco.no2.1', 'vulnerable.reco.no2.2'],
};

function VulnerablePanel() {
  const { t } = useI18n();
  const [readings, setReadings] = useState<any[]>([]);
  const [selectedGroup, setSelectedGroup] = useState('children');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.getSensorReadings(50).then((data: any) => {
      setReadings(Array.isArray(data) ? data : []);
    }).catch(() => setReadings([])).finally(() => setLoading(false));
  }, []);

  const latestSensors = useMemo(() => {
    const sensors: Record<string, number> = {};
    for (const r of readings.slice(0, 20)) {
      const s = typeof r.sensors === 'string' ? (() => { try { return JSON.parse(r.sensors); } catch { return {}; } })() : (r.sensors || {});
      for (const [k, v] of Object.entries(s)) {
        if (typeof v === 'number' && !sensors[k]) sensors[k] = v;
      }
    }
    return sensors;
  }, [readings]);

  const group = VULN_GROUPS.find(g => g.id === selectedGroup)!;
  const violations = Object.entries(group.thresholds).map(([key, limit]) => {
    const val = latestSensors[key];
    if (val === undefined) return { key, limit, value: null, violated: false, severity: 'safe' as const };
    const violated = key === 'hum' ? val > limit || val < 30 : val > limit;
    const severity = violated ? (val > limit * 1.5 ? 'critical' as const : 'warning' as const) : 'safe' as const;
    return { key, limit, value: val, violated, severity };
  });

  const riskLevel = violations.filter(v => v.severity === 'critical').length > 0 ? 'high' :
    violations.filter(v => v.severity === 'warning').length > 0 ? 'medium' : 'low';

  const riskColor = riskLevel === 'high' ? 'rose' : riskLevel === 'medium' ? 'amber' : 'emerald';
  const riskLabel = riskLevel === 'high' ? t('vulnerable.risk.high', 'HIGH RISK') : riskLevel === 'medium' ? t('vulnerable.risk.medium', 'MEDIUM RISK') : t('vulnerable.risk.low', 'LOW RISK');
  const groupLabel = t(group.labelKey, group.label);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-[var(--text-tertiary)]">{t('vulnerable.subtitle', 'Dynamic risk assessment for {count} risk groups based on real sensor data', { count: VULN_GROUPS.length })}</p>
        <Pill tone={riskColor}>{riskLabel}</Pill>
      </div>

      <div className="flex gap-2 mb-6 flex-wrap" role="group" aria-label={t('vulnerable.selectGroup', 'Select vulnerable group')}>
        {VULN_GROUPS.map(g => (
          <Btn key={g.id} variant={selectedGroup === g.id ? 'primary' : 'ghost'} onClick={() => setSelectedGroup(g.id)}>
            {t(g.labelKey, g.label)}
          </Btn>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6 grid-entrance">
        <Card className="text-center">
          <div className="flex items-center justify-center gap-2 mb-1"><Shield size={16} className="text-[var(--emerald)]" /></div>
          <div className="text-2xl font-bold text-[var(--emerald)]">{violations.filter(v => !v.violated).length}</div>
          <div className="text-[10px] text-[var(--text-disabled)] uppercase">{t('vulnerable.stat.withinLimits', 'Within Limits')}</div>
        </Card>
        <Card className="text-center">
          <div className="flex items-center justify-center gap-2 mb-1"><AlertTriangle size={16} className="text-[var(--amber)]" /></div>
          <div className="text-2xl font-bold text-[var(--amber)]">{violations.filter(v => v.severity === 'warning').length}</div>
          <div className="text-[10px] text-[var(--text-disabled)] uppercase">{t('vulnerable.stat.warning', 'Warning')}</div>
        </Card>
        <Card className="text-center">
          <div className="flex items-center justify-center gap-2 mb-1"><HeartPulse size={16} className="text-[var(--rose)]" /></div>
          <div className="text-2xl font-bold text-[var(--rose)]">{violations.filter(v => v.severity === 'critical').length}</div>
          <div className="text-[10px] text-[var(--text-disabled)] uppercase">{t('vulnerable.stat.critical', 'Critical')}</div>
        </Card>
      </div>

      {loading ? (
        <Card className="text-center py-12 text-[var(--text-disabled)]" hover={false}>{t('vulnerable.loading', 'Loading sensor data…')}</Card>
      ) : (
        <>
          <Card className="mb-6" hover={false}>
            <SectionTitle>{t('vulnerable.section.riskAssessment', 'Risk Assessment — {group}', { group: groupLabel })}</SectionTitle>
            <div className="space-y-2">
              {violations.map(v => (
                <div key={v.key} className="flex items-center justify-between py-3 px-3 rounded-[var(--radius-sm)] bg-[var(--surface)] text-sm">
                  <div className="flex items-center gap-3">
                    {v.severity === 'safe' ? <Shield size={16} className="text-[var(--emerald)]" /> :
                     v.severity === 'warning' ? <AlertTriangle size={16} className="text-[var(--amber)]" /> :
                     <HeartPulse size={16} className="text-[var(--rose)]" />}
                    <span className="font-medium">{SENSOR_TYPES[v.key as keyof typeof SENSOR_TYPES]?.name ?? v.key}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-xs text-[var(--text-disabled)]">{t('vulnerable.label.threshold', 'Threshold: {limit} {unit}', { limit: v.limit, unit: SENSOR_TYPES[v.key as keyof typeof SENSOR_TYPES]?.unit ?? '' })}</span>
                    <span className={`text-xs font-mono ${v.severity === 'safe' ? 'text-[var(--emerald)]' : v.severity === 'warning' ? 'text-[var(--amber)]' : 'text-[var(--rose)]'}`}>
                      {fmt(v.value)} {SENSOR_TYPES[v.key as keyof typeof SENSOR_TYPES]?.unit ?? ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card hover={false}>
            <SectionTitle>{t('vulnerable.section.recommendations', 'Health Recommendations')}</SectionTitle>
            <div className="space-y-3">
              {violations.filter(v => v.violated).map(v => (
                <div key={v.key}>
                  <div className="text-sm font-medium mb-1">{t('vulnerable.aboveThreshold', '{sensor} — above {group} threshold', { sensor: SENSOR_TYPES[v.key as keyof typeof SENSOR_TYPES]?.name ?? v.key, group: groupLabel.toLowerCase() })}</div>
                  <ul className="text-xs text-[var(--text-secondary)] space-y-1">
                    {(VULN_RECOMMENDATIONS[v.key] || ['Monitor levels closely']).map((fallback, i) => {
                      const rk = VULN_RECOMMENDATION_KEYS[v.key]?.[i] ?? 'vulnerable.reco.default';
                      return (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-[var(--text-disabled)]">•</span> {t(rk, fallback)}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              {violations.filter(v => v.violated).length === 0 && (
                <div className="text-sm text-[var(--text-disabled)]">{t('vulnerable.allSafe', 'All parameters are within safe limits for {group}. Continue monitoring.', { group: groupLabel.toLowerCase() })}</div>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

const STANDARDS: ComplianceStandard[] = [
  { id: 'who-pm25-24h', body: 'WHO', param: 'PM2.5', limit: 15, unit: 'µg/m³', period: '24-hour', sensorKey: 'pm25' },
  { id: 'epa-pm25-24h', body: 'EPA', param: 'PM2.5', limit: 35, unit: 'µg/m³', period: '24-hour', sensorKey: 'pm25' },
  { id: 'egypt-pm25-24h', body: 'Egypt', param: 'PM2.5', limit: 50, unit: 'µg/m³', period: '24-hour', sensorKey: 'pm25' },
  { id: 'who-pm10-24h', body: 'WHO', param: 'PM10', limit: 45, unit: 'µg/m³', period: '24-hour', sensorKey: 'pm10' },
  { id: 'who-no2-annual', body: 'WHO', param: 'NO₂', limit: 10, unit: 'µg/m³', period: 'Annual', sensorKey: 'no2' },
  { id: 'who-so2-24h', body: 'WHO', param: 'SO₂', limit: 40, unit: 'µg/m³', period: '24-hour', sensorKey: 'so2' },
  { id: 'who-o3-8h', body: 'WHO', param: 'O₃', limit: 100, unit: 'µg/m³', period: '8-hour', sensorKey: 'o3' },
  { id: 'who-co-8h', body: 'WHO', param: 'CO', limit: 4, unit: 'mg/m³', period: '8-hour', sensorKey: 'co' },
  { id: 'who-ph', body: 'WHO', param: 'pH', limit: '6.5-8.5', unit: '', period: 'Continuous', sensorKey: 'ph', min: 6.5, max: 8.5 },
  { id: 'who-tds', body: 'WHO', param: 'TDS', limit: 500, unit: 'mg/L', period: 'Continuous', sensorKey: 'tds' },
  { id: 'who-do', body: 'WHO', param: 'Dissolved O₂', limit: 5, unit: 'mg/L', period: 'Continuous', sensorKey: 'dO', minVal: 5 },
  { id: 'egypt-pm10-24h', body: 'Egypt', param: 'PM10', limit: 70, unit: 'µg/m³', period: '24-hour', sensorKey: 'pm10' },
];

const BODIES = ['all', 'WHO', 'EPA', 'Egypt'] as const;

type Tab = 'standards' | 'vulnerable';

export default function CompliancePage() {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<Tab>('standards');
  const [readings, setReadings] = useState<any[]>([]);
  const [filterBody, setFilterBody] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [geoStats, setGeoStats] = useState<ComplianceStats | null>(null);
  const [trends, setTrends] = useState<ComplianceTrend[]>([]);

  useEffect(() => {
    apiClient.getSensorReadings(500).then((data: any) => {
      setReadings(Array.isArray(data) ? data : []);
    }).catch(() => setReadings([])).finally(() => setLoading(false));
    apiClient.get('/v3/compliance/stats').then((r: any) => {
      if (r) setGeoStats({ countries: r.unique_countries ?? 0, frameworks: r.frameworks ?? 0, overallPct: r.overall_pct ?? null });
    }).catch(() => {});
    apiClient.get('/v3/compliance/trends').then((r: any) => {
      // Per-country rows come from the summary's `by_country` aggregation.
      if (r && Array.isArray(r.by_country)) setTrends(r.by_country);
    }).catch(() => {});
  }, []);

  const latestSensors: Record<string, number> = useMemo(() => {
    const latest: Record<string, number> = {};
    for (const r of readings.slice(0, 50)) {
      const sensors = typeof r.sensors === 'string' ? (() => { try { return JSON.parse(r.sensors); } catch { return {}; } })() : (r.sensors || {});
      for (const [k, v] of Object.entries(sensors)) {
        if (typeof v === 'number' && !latest[k]) latest[k] = v;
      }
    }
    return latest;
  }, [readings]);

  const checks: ComplianceCheck[] = useMemo(() => STANDARDS.map(s => {
    const val = latestSensors[s.sensorKey];
    if (val === undefined) return { ...s, current: null, pass: null, status: 'no-data' as const };
    let pass = false;
    if (s.min !== undefined && s.max !== undefined) pass = val >= s.min && val <= s.max;
    else if (s.minVal !== undefined) pass = val >= s.minVal;
    else pass = val <= Number(s.limit);
    return { ...s, current: val, pass, status: pass ? 'pass' as const : 'fail' as const };
  }).filter(c => filterBody === 'all' || c.body === filterBody), [latestSensors, filterBody]);

  const periodLabel = (p: string): string => {
    switch (p) {
      case '24-hour': return t('compliance.period.24h', '24-hour');
      case 'Annual': return t('compliance.period.annual', 'Annual');
      case '8-hour': return t('compliance.period.8h', '8-hour');
      case 'Continuous': return t('compliance.period.continuous', 'Continuous');
      default: return p;
    }
  };

  const passed = checks.filter(c => c.pass === true).length;
  const failed = checks.filter(c => c.pass === false).length;
  const noData = checks.filter(c => c.pass === null).length;
  const score = checks.length > 0 ? Math.round((checks.filter(c => c.pass === true).length / checks.length) * 100) : 0;

  return (
    <div className="max-w-[1200px] mx-auto">
      <PageHeader
        title={t('compliance.title', 'Environmental Compliance')}
        subtitle={t('compliance.subtitle', 'WHO / EPA / Egypt regulatory thresholds')}
        right={
          <div className="flex items-center gap-3">
            <ProgressRing value={score} size={44} strokeWidth={4} accent={score >= 80 ? 'emerald' : score >= 50 ? 'amber' : 'rose'} />
            <Pill tone={score >= 80 ? 'emerald' : score >= 50 ? 'amber' : 'rose'}>{t('compliance.compliant', '{score}% compliant', { score })}</Pill>
            <Btn variant="ghost" size="sm" onClick={() => apiClient.downloadCSV(apiClient.exportReadingsCSV(), 'readings.csv').catch(() => {})}>
              <Download size={14} /> {t('common.export', 'Export')}
            </Btn>
          </div>
        }
      />

      <div className="flex gap-1 mb-6 p-1 rounded-lg" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
        {([
          { id: 'standards' as const, label: t('compliance.tabs.standards', 'Standards'), icon: <ShieldCheck size={14} /> },
          { id: 'vulnerable' as const, label: t('compliance.tabs.vulnerable', 'Vulnerable Groups'), icon: <HeartPulse size={14} /> },
        ]).map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              activeTab === tab.id
                ? 'bg-[var(--emerald)]/15 text-[var(--emerald)]'
                : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
            }`}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'vulnerable' && <VulnerablePanel />}

      {activeTab === 'standards' && (
      <>
      <div className="flex gap-2 mb-6 flex-wrap" role="group" aria-label={t('compliance.filterAriaLabel', 'Filter by regulatory body')}>
        {BODIES.map(b => (
          <Btn key={b} variant={filterBody === b ? 'primary' : 'ghost'} size="sm"
            onClick={() => setFilterBody(b)} aria-pressed={filterBody === b}>
            {b === 'all' ? t('compliance.allStandards', 'All Standards') : b}
          </Btn>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6 grid-entrance">
        <Card hover={false} className="text-center">
          <div className="text-2xl font-bold text-[var(--emerald)]">{passed}</div>
          <div className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mt-1">{t('compliance.passing', 'Passing')}</div>
        </Card>
        <Card hover={false} className="text-center">
          <div className="text-2xl font-bold text-[var(--rose)]">{failed}</div>
          <div className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mt-1">{t('compliance.exceeding', 'Exceeding')}</div>
        </Card>
        <Card hover={false} className="text-center">
          <div className="text-2xl font-bold text-[var(--amber)]">{noData}</div>
          <div className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mt-1">{t('compliance.noDataStat', 'No Data')}</div>
        </Card>
        <Card hover={false} className="text-center">
          <div className="text-2xl font-bold text-[var(--text-primary)]">{checks.length}</div>
          <div className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wider mt-1">{t('compliance.filteredStandards', 'Filtered Standards')}</div>
        </Card>
      </div>

      {geoStats && (
        <Card hover={false} className="mb-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-3">
            <Globe size={14} /> {t('compliance.geoOverview', 'Geo-Compliance Overview')}
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-[var(--emerald)]">{geoStats.countries}</div>
              <div className="text-[10px] text-[var(--text-tertiary)] uppercase">{t('compliance.countries', 'Countries')}</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-[var(--cyan)]">{geoStats.frameworks}</div>
              <div className="text-[10px] text-[var(--text-tertiary)] uppercase">{t('compliance.frameworks', 'Frameworks')}</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-[var(--violet)]">{geoStats.overallPct != null ? `${geoStats.overallPct}%` : '—'}</div>
              <div className="text-[10px] text-[var(--text-tertiary)] uppercase">{t('compliance.avgCompliance', 'Avg Compliance')}</div>
            </div>
          </div>
        </Card>
      )}

      {trends.length > 0 && (
        <Card className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 size={14} className="text-[var(--violet)]" />
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">{t('compliance.byCountry', 'Compliance by Country')}</span>
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trends}>
                <ChartGrid />
                <XAxis dataKey="country" tick={CHART_TICK} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={CHART_TICK} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--surface-hover)' }} />
                <Bar dataKey="compliance" name={t('compliance.chart.compliancePct', 'Compliance %')} fill="var(--violet)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {loading ? (
        <Card hover={false} className="text-center py-12 text-[var(--text-tertiary)]">{t('compliance.loading', 'Loading sensor data...')}</Card>
      ) : (
        <Card hover={false}>
          <div className="space-y-1">
            {checks.map(c => (
              <div key={c.id} className="flex items-center justify-between py-3 px-3 rounded-[var(--radius-sm)] hover:bg-[var(--surface)] transition-colors text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  {c.pass === true ? <CheckCircle2 size={16} className="text-[var(--emerald)] shrink-0" /> :
                   c.pass === false ? <XCircle size={16} className="text-[var(--rose)] shrink-0" /> :
                   <AlertTriangle size={16} className="text-[var(--amber)] shrink-0" />}
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--text-primary)]">{c.param === 'Dissolved O₂' ? t('compliance.param.dissolvedO2', 'Dissolved O₂') : c.param}</span>
                    <span className="text-[var(--text-tertiary)] ml-2 rtl:ml-0 rtl:mr-2 text-xs">({c.body} {periodLabel(c.period)})</span>
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <span className="text-xs text-[var(--text-tertiary)]">{t('compliance.limit', 'Limit: {limit} {unit}', { limit: c.limit, unit: c.unit })}</span>
                  <span className={`text-xs font-mono ${c.pass === true ? 'text-[var(--emerald)]' : c.pass === false ? 'text-[var(--rose)]' : 'text-[var(--amber)]'}`}>
                    {c.current !== null ? `${c.current} ${c.unit}` : t('compliance.na', 'N/A')}
                  </span>
                  <Pill tone={c.pass === true ? 'emerald' : c.pass === false ? 'rose' : 'amber'}>
                    {c.pass === true ? t('compliance.status.pass', 'PASS') : c.pass === false ? t('compliance.status.fail', 'FAIL') : t('compliance.na', 'N/A')}
                  </Pill>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
      </>
      )}
    </div>
  );
}
