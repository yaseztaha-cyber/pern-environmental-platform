import { type ReactNode } from 'react';
import { BookOpen, FlaskConical, Gauge, Cpu, Signal, Ruler, Sigma } from 'lucide-react';
import { Card, Pill, SectionTitle } from '../ui';
import { SourceChips } from '../../components/ui';
import {
  HEALTH_WEIGHTS, HEALTH_BANDS, RSSI_BANDS, PATH_LOSS_MODEL,
  rssiToDistance, rssiBandLabel, measurementUncertainty,
  theilSenSlope, trendConfidence, rulConfidence,
  healthModelRefs, signalModelRefs, memoryModelRefs, trendModelRefs, rulModelRefs, uncertaintyRefs,
  type ConfidenceVerdict,
} from '../../lib/device-health-science';
import { toCitation } from '../../lib/ai-references';

type TFunc = (key: string, fallback?: string, params?: Record<string, string>) => string;

function ConfidencePill({ verdict, label, t }: { verdict: ConfidenceVerdict; label?: string; t: TFunc }) {
  const tone = verdict.level === 'high' ? ('emerald' as const) : verdict.level === 'medium' ? ('amber' as const) : ('rose' as const);
  return (
    <span title={verdict.basis}>
      <Pill tone={tone} className="text-[9px]">
        {label ? `${label} ` : ''}{t(`deviceHealth.confidence.${verdict.level}`, verdict.level.toUpperCase())} · {verdict.score}%
      </Pill>
    </span>
  );
}

function MethodCard({ icon, title, formula, note, refs, children }: {
  icon: ReactNode; title: string; formula: string; note: string;
  refs: ReturnType<typeof healthModelRefs>; children?: ReactNode;
}) {
  return (
    <Card hover={false}>
      <div className="flex items-start gap-3 mb-2">
        <div className="w-8 h-8 rounded-md flex items-center justify-center bg-[var(--emerald-dim)] text-[var(--emerald)] shrink-0">{icon}</div>
        <div className="min-w-0">
          <div className="section-label mb-1">{title}</div>
          <div className="inline-block font-mono text-[11px] text-[var(--cyan)] bg-black/20 border border-white/[0.05] rounded px-2 py-1 whitespace-pre-wrap">{formula}</div>
        </div>
      </div>
      <p className="text-xs text-[var(--text-tertiary)] leading-relaxed mb-3">{note}</p>
      {children}
      <SourceChips sources={refs} className="mt-3" />
    </Card>
  );
}

interface EnrichedDevice {
  name: string;
  rssi: number | null;
  healthTrend?: { slope: number; r2: number | null; samples: number } | null;
}

export default function MethodologyView({ methodDevice, healthScores, t }: {
  methodDevice: EnrichedDevice | null;
  healthScores: (d: EnrichedDevice) => number[];
  t: TFunc;
}) {
  const historySpanHours = (d: EnrichedDevice): number => 0;
  const trendVerdict = (d: EnrichedDevice): ConfidenceVerdict | null => {
    if (!d.healthTrend) return null;
    return trendConfidence(d.healthTrend.r2 ?? 0, d.healthTrend.samples);
  };
  const rulVerdict = (d: EnrichedDevice): ConfidenceVerdict | null => {
    if (d.rssi === null || !d.healthTrend) return null;
    return rulConfidence(d.healthTrend.r2 ?? 0, d.healthTrend.samples, historySpanHours(d));
  };

  return (
    <div className="space-y-5 mb-6">
      <div className="glass-panel rounded-2xl p-5 animate-fade-slide-up">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-[var(--emerald-dim)] text-[var(--emerald)] shrink-0"><FlaskConical size={16} /></div>
          <div>
            <h3 className="text-sm font-semibold">{t('deviceHealth.methodologyTitle', 'Scientific methodology & sources')}</h3>
            <p className="text-xs text-[var(--text-tertiary)] mt-0.5 leading-relaxed">
              {t('deviceHealth.methodBody.a', 'Every score, trend, and prediction in this dashboard is computed from transparent, cited formulas. International standards and peer-reviewed literature back each model — hover any source chip for the full citation, or open the ')}
              <span className="text-[var(--emerald)]">{t('deviceHealth.references', 'References')}</span>
              {t('deviceHealth.methodBody.b', ' page for the complete library with BibTeX / CSV export.')}
            </p>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <MethodCard icon={<Gauge size={15} />} title={t('deviceHealth.method.composite', 'COMPOSITE HEALTH SCORE')} formula={'Score = 0.40·Signal + 0.35·Memory + 0.25·Uptime'} note={t('deviceHealth.method.compositeNote', 'A weighted composite of the three subsystems that most determine whether a node is useful: connectivity (lost link = no data), memory (heap exhaustion destabilises firmware) and uptime (sustained operation evidences a non-resetting node).')} refs={healthModelRefs()}>
          <div className="space-y-2 mb-3">
            {HEALTH_WEIGHTS.map(w => (
              <div key={w.key}>
                <div className="flex items-center justify-between text-[11px] mb-0.5">
                  <span className="font-medium text-[var(--text-secondary)]">{t(`deviceHealth.weight.${w.key}`, w.label)} · {Math.round(w.weight * 100)}%</span>
                  <span className="text-[9px] text-[var(--text-disabled)] max-w-[60%] text-right">{t(`deviceHealth.weightNote.${w.key}`, w.note)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--surface-hover)] overflow-hidden">
                  <div className="h-full transition-all duration-700" style={{ width: `${w.weight * 100}%`, background: 'linear-gradient(90deg,var(--emerald),var(--cyan))' }} />
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {HEALTH_BANDS.map(b => (
              <span key={b.label} className="text-[10px] px-2 py-0.5 rounded-full border" style={{ borderColor: `${b.color}55`, color: b.color, background: `${b.color}12` }}>
                {b.min}+ {t(`deviceHealth.dist.${b.label}`, b.label)}
              </span>
            ))}
          </div>
        </MethodCard>

        <MethodCard icon={<Signal size={15} />} title={t('deviceHealth.method.signal', 'SIGNAL & RSSI MODEL')} formula={'d = d₀·10^((P₀−RSSI)/(10·n))    quality = ((RSSI+90)/60)·100'} note={t('deviceHealth.method.signalNote', 'RSSI is scaled to a 0–100 quality over the −90…−30 dBm usable window (IEEE 802.11 signal-strength reporting) and converted to an estimated device distance with the log-distance path-loss model (Friis 1946; ITU-R P.1238-11).')} refs={signalModelRefs()}>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3">
            {RSSI_BANDS.map(b => (
              <div key={b.label} className="p-2 rounded-md bg-white/[0.03] border border-[var(--border)]">
                <div className="text-[11px] font-semibold text-[var(--text-primary)]">{t(`deviceHealth.rssiBand.${b.label}`, b.label)}</div>
                <div className="text-[10px] font-mono text-[var(--text-tertiary)]">
                  {b.max === Infinity ? `≥ ${b.min}` : b.min === -Infinity ? `< ${b.max}` : `${b.min}…${b.max}`} dBm
                </div>
              </div>
            ))}
          </div>
          {methodDevice && methodDevice.rssi !== null && (
            <div className="text-[11px] text-[var(--text-tertiary)] rounded-md bg-[var(--emerald-dim)]/60 border border-[var(--emerald-glow)] px-2.5 py-2">
              <span className="text-[var(--emerald)] font-semibold">{methodDevice.name}:</span> RSSI {methodDevice.rssi} dBm
              ({t(`deviceHealth.rssiBand.${rssiBandLabel(methodDevice.rssi)}`, rssiBandLabel(methodDevice.rssi))}) → {t('deviceHealth.estDistance', 'est. distance ≈ {value} m', { value: (rssiToDistance(methodDevice.rssi) ?? 0).toFixed(1) })} {t('deviceHealth.withN', 'with n = {value}.', { value: String(PATH_LOSS_MODEL.pathLossExponent) })}
            </div>
          )}
        </MethodCard>

        <MethodCard icon={<Cpu size={15} />} title={t('deviceHealth.method.memory', 'MEMORY HEALTH & LEAK DETECTION')} formula={'leak rate = Δheap/Δt (KB/hour)    leaking when rate < −5 KB/h'} note={t('deviceHealth.method.memoryNote', 'Free heap is scored against ESP32-class memory budgets (Espressif datasheet / TRM). A memory leak is declared when the ordinary least-squares slope of free heap over time is below −5 KB/hour — fast enough to threaten the device within days.')} refs={memoryModelRefs()}>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-dim)] text-[var(--emerald)]">{t('deviceHealth.method.memHealthy', '≥ 200 KB · healthy')}</span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--emerald-dim)]/50 text-[var(--emerald)]">{t('deviceHealth.method.memGood', '100–200 KB · good')}</span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--amber-dim)] text-[var(--amber)]">{t('deviceHealth.method.memWatch', '50–100 KB · watch')}</span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--rose-dim)] text-[var(--rose)]">{t('deviceHealth.method.memLow', '10–50 KB · low')}</span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--rose-dim)] text-[var(--rose)]">{t('deviceHealth.method.memCritical', '< 10 KB · critical')}</span>
          </div>
        </MethodCard>

        <MethodCard icon={<Ruler size={15} />} title={t('deviceHealth.method.uncertainty', 'MEASUREMENT UNCERTAINTY (GUM)')} formula={'u = value·pct/100·(1/√3)    expanded = k·u (k=2 → ≈95%)'} note={t('deviceHealth.method.uncertaintyNote', 'Type-B standard uncertainty assumes a rectangular distribution over a declared relative accuracy. The expanded uncertainty (coverage factor k = 2) approximates a 95% confidence interval — the recommended reporting convention of the GUM (JCGM 100:2008).')} refs={uncertaintyRefs()}>
          {methodDevice && methodDevice.rssi !== null && (() => {
            const u = measurementUncertainty(methodDevice.rssi, 3, 2);
            return (
              <div className="text-[11px] text-[var(--text-tertiary)] space-y-0.5 rounded-md bg-white/[0.03] border border-[var(--border)] px-2.5 py-2">
                <div><span className="text-[var(--cyan)] font-semibold">{t('deviceHealth.method.exampleRssi', 'Example — {name} RSSI:', { name: methodDevice.name })}</span> {t('deviceHealth.method.declaredAccuracy', 'declared accuracy ±3% (typical 802.11 RSSI report)')}</div>
                <div>{t('deviceHealth.method.stdUncertainty', 'Standard uncertainty u = ')}<span className="font-mono">{u.standardUncertainty.toFixed(2)} dBm</span></div>
                <div>{t('deviceHealth.method.expanded', 'Expanded (k=2, ≈95%) = ')}<span className="font-mono">±{u.expandedUncertainty.toFixed(1)} dBm</span>{t('deviceHealth.method.interval', ' → interval [{a}, {b}] dBm', { a: u.interval[0].toFixed(1), b: u.interval[1].toFixed(1) })}</div>
              </div>
            );
          })()}
        </MethodCard>
      </div>

      <MethodCard icon={<Sigma size={15} />} title={t('deviceHealth.method.trend', 'TREND & REMAINING USEFUL LIFE (PROGNOSTICS)')} formula={'OLS: ŷ = a + b·x  (Gauss 1809)   ·   R² = 1 − Σ(y−ŷ)²/Σ(y−ȳ)²   ·   Theil–Sen: b = median{(yⱼ−yᵢ)/(j−i)}   ·   EWMA: sₜ = α·yₜ + (1−α)·sₜ₋₁'} note={t('deviceHealth.method.trendNote', 'Trends are fitted with ordinary least squares and validated with R² (Moriasi et al. 2007). The Theil–Sen median slope (Theil 1950; Sen 1968) is robust to outliers, and an EWMA (Roberts 1959) smooths the raw signal. Remaining Useful Life extrapolates the degrading health slope to the critical threshold of 40 — a linear degradation model consistent with ISO 13381-1:2015 prognostics.')} refs={[...trendModelRefs(), ...rulModelRefs()]}>
        {methodDevice && methodDevice.healthTrend && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-1">
            {(() => {
              const scores = healthScores(methodDevice);
              const ts = theilSenSlope(scores);
              const tv = trendVerdict(methodDevice);
              const rv = rulVerdict(methodDevice);
              return (
                <>
                  <div className="p-2 rounded-md bg-white/[0.03] border border-[var(--border)]">
                    <div className="text-[9px] uppercase tracking-wide text-[var(--text-tertiary)]">{t('deviceHealth.method.olsSlope', 'OLS slope / sample')}</div>
                    <div className="font-mono text-sm font-semibold text-[var(--text-secondary)]">{methodDevice.healthTrend.slope.toFixed(2)}</div>
                  </div>
                  <div className="p-2 rounded-md bg-white/[0.03] border border-[var(--border)]">
                    <div className="text-[9px] uppercase tracking-wide text-[var(--text-tertiary)]">{t('deviceHealth.method.theilSen', 'Theil–Sen slope')}</div>
                    <div className="font-mono text-sm font-semibold text-[var(--text-secondary)]">{ts.toFixed(2)}</div>
                  </div>
                  <div className="p-2 rounded-md bg-white/[0.03] border border-[var(--border)]">
                    <div className="text-[9px] uppercase tracking-wide text-[var(--text-tertiary)]">{t('deviceHealth.method.fitR2', 'Fit R²')}</div>
                    <div className="font-mono text-sm font-semibold text-[var(--cyan)]">{methodDevice.healthTrend.r2 != null ? methodDevice.healthTrend.r2.toFixed(2) : '—'}</div>
                  </div>
                  <div className="p-2 rounded-md bg-white/[0.03] border border-[var(--border)]">
                    <div className="text-[9px] uppercase tracking-wide text-[var(--text-tertiary)]">{t('deviceHealth.method.samplesSpan', 'Samples / span')}</div>
                    <div className="font-mono text-sm font-semibold text-[var(--text-secondary)]">{methodDevice.healthTrend.samples} / {historySpanHours(methodDevice).toFixed(1)}h</div>
                  </div>
                  <div className="col-span-2 flex flex-wrap gap-1.5">
                    {tv && <ConfidencePill verdict={tv} label={t('deviceHealth.trendConfidence', 'Trend confidence')} t={t} />}
                    {rv && <ConfidencePill verdict={rv} label={t('deviceHealth.rulConfidence', 'RUL confidence')} t={t} />}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </MethodCard>

      <Card hover={false}>
        <div className="flex items-center gap-2 mb-3">
          <BookOpen size={14} className="text-[var(--cyan)]" />
          <div className="section-label mb-0">{t('deviceHealth.applicableStandards', 'APPLICABLE STANDARDS & LITERATURE')}</div>
          <Pill tone="cyan">{t('deviceHealth.sourcesPill', '{count} curated sources', { count: String(healthModelRefs().length) })}</Pill>
        </div>
        <div className="grid md:grid-cols-2 gap-x-6 gap-y-2">
          {healthModelRefs().map(r => (
            <div key={r.id} className="text-[11px] text-[var(--text-tertiary)] leading-relaxed border-l-2 pl-3" style={{ borderColor: 'var(--emerald-glow)' }}>
              <span className="font-medium text-[var(--text-secondary)]">{r.title}</span><br />
              <span>{toCitation(r)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
