import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3, Search, RefreshCw, ChevronRight, GitCompareArrows,
  AlertTriangle, CheckCircle2, FlaskConical, Database, Calendar, Activity,
} from 'lucide-react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { apiClient } from '../lib/api-client';
import { PageHeader, Card, Pill, SectionTitle, EmptyState, LoadingState, Btn } from '../components/ui';
import { CHART_TICK, CHART_AXIS, ChartGrid, ChartTooltip } from '../components/charts';

function fmt(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n < 100 ? n.toFixed(digits) : n.toFixed(0);
}

function fmtDate(v: string | null | undefined): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function horizonLabel(r: any): string {
  const h = r?.results?.horizon_steps ?? r?.horizon_steps;
  const kind = r?.results?.horizon_kind ?? r?.horizon_kind;
  if (kind === 'next_observation') return 'Next available observation';
  if (!h || h === 1) return '1-day ahead';
  return `${h}-day ahead`;
}

const CATEGORY_LABEL: Record<string, string> = {
  temporal_forecast: 'Forecasting (walk-forward)',
  spatial_generalization: 'Spatial generalization',
  reference_holdout: 'Reference holdout',
  feature_ablation: 'Feature ablation',
  forecast: 'Reference holdout (legacy)',
  generalization: 'Reference holdout (legacy)',
};

export default function BenchmarkResults() {
  const [runs, setRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [dataset, setDataset] = useState('');
  const [target, setTarget] = useState('');
  const [method, setMethod] = useState('');
  const [category, setCategory] = useState('');

  const [selected, setSelected] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [compareIds, setCompareIds] = useState<string[]>([]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.listPublishedBenchmarks({ limit: 200 });
      setRuns(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load published results');
      setRuns([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    try {
      const run = await apiClient.getPublishedBenchmark(id);
      setSelected(run);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load this result');
    } finally {
      setDetailLoading(false);
    }
  };

  const datasets = useMemo(() => Array.from(new Set(runs.map(r => r.dataset_id).filter(Boolean))).sort(), [runs]);
  const targets = useMemo(() => Array.from(new Set(runs.map(r => r.target_variable).filter(Boolean))).sort(), [runs]);
  const categories = useMemo(() => Array.from(new Set(runs.map(r => r.benchmark_type).filter(Boolean))).sort(), [runs]);
  const methods = useMemo(() => {
    const s = new Set<string>();
    for (const r of runs) for (const k of Object.keys(r.methods || {})) s.add(k);
    return Array.from(s).sort();
  }, [runs]);

  const filtered = useMemo(() => {
    return runs.filter(r => {
      if (category && r.benchmark_type !== category) return false;
      if (dataset && r.dataset_id !== dataset) return false;
      if (target && r.target_variable !== target) return false;
      if (method && !Object.prototype.hasOwnProperty.call(r.methods || {}, method)) return false;
      if (search) {
        const q = search.toLowerCase();
        const hay = `${r.title || ''} ${r.benchmark_type || ''} ${r.dataset_id || ''} ${r.target_variable || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [runs, dataset, target, method, search, category]);

  const latest = useMemo(() => {
    const dates = runs.map(r => r.completed_at || r.executed_at).filter(Boolean).map((d: string) => new Date(d).getTime());
    return dates.length ? new Date(Math.max(...dates)).toISOString() : null;
  }, [runs]);

  const bestByDataset = useMemo(() => {
    const map = new Map<string, { target: string; method: string; mae: number }>();
    for (const r of runs) {
      if (typeof r.primary_value !== 'number') continue;
      const key = `${r.dataset_id}|${r.target_variable}`;
      const cur = map.get(key);
      if (!cur || r.primary_value < cur.mae) {
        map.set(key, { target: r.target_variable, method: r.model || '—', mae: r.primary_value });
      }
    }
    return Array.from(map.entries()).map(([k, v]) => {
      const [ds] = k.split('|');
      return { dataset: ds, ...v };
    });
  }, [runs]);

  const residualBins = useMemo(() => {
    const s = selected?.series;
    if (!s || !Array.isArray(s.actual) || !Array.isArray(s.persistence_prediction) || s.actual.length === 0) return [];
    const residuals = s.actual.map((a: number, i: number) => a - (s.persistence_prediction[i] ?? a)).filter((v: number) => Number.isFinite(v));
    if (!residuals.length) return [];
    const min = Math.min(...residuals), max = Math.max(...residuals);
    const bins = 12, width = (max - min) / bins || 1;
    const out = Array.from({ length: bins }, (_, k) => ({ bin: (min + k * width).toFixed(1), count: 0 }));
    for (const r of residuals) {
      let k = Math.floor((r - min) / width);
      if (k >= bins) k = bins - 1;
      if (k < 0) k = 0;
      out[k].count += 1;
    }
    return out;
  }, [selected]);

  const compareRuns = runs.filter(r => compareIds.includes(r.id));

  const foldChart = useMemo(() => {
    const folds = selected?.results?.folds;
    if (!Array.isArray(folds) || folds.length < 2) return [];
    const best = selected?.model;
    return folds.map((f: any) => ({
      fold: `F${f.fold}`,
      best: f.metrics?.[best]?.mae ?? null,
      persistence: f.metrics?.persistence?.mae ?? null,
    }));
  }, [selected]);

  const siteRows = useMemo(() => {
    const sites = selected?.results?.sites;
    if (!sites || typeof sites !== 'object') return [];
    const best = selected?.model;
    return Object.entries(sites).map(([site, metrics]: [string, any]) => ({
      site,
      best: metrics?.[best]?.mae ?? null,
      persistence: metrics?.persistence?.mae ?? null,
      n: metrics?.[best]?.n_test ?? null,
    }));
  }, [selected]);
  const comparisonState = useMemo(() => {
    if (compareRuns.length < 2) return { ok: false, reasons: [] as string[] };
    const base = compareRuns[0];
    const reasons: string[] = [];
    for (const r of compareRuns.slice(1)) {
      if (r.target_variable !== base.target_variable) reasons.push(`Different prediction target (${base.target_variable} vs ${r.target_variable})`);
      if (r.dataset_id !== base.dataset_id) reasons.push(`Different dataset (${base.dataset_id} vs ${r.dataset_id})`);
      if (r.benchmark_type !== base.benchmark_type) reasons.push(`Different evaluation methodology (${base.benchmark_type} vs ${r.benchmark_type})`);
    }
    return { ok: reasons.length === 0, reasons: Array.from(new Set(reasons)) };
  }, [compareRuns]);

  const toggleCompare = (id: string) => {
    setCompareIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  if (loading) {
    return (
      <div className="max-w-[1400px] mx-auto">
        <PageHeader title="Benchmark Results" subtitle="Published, read-only evaluation results" />
        <LoadingState label="Loading published benchmark results…" />
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto">
      <PageHeader
        title="Benchmark Results"
        subtitle="Published evaluations of forecasting methods against historical environmental data"
        right={
          <div className="flex items-center gap-2">
            <Pill tone="emerald"><CheckCircle2 size={12} className="mr-1" /> Read-only</Pill>
            <Btn variant="ghost" size="sm" onClick={load}><RefreshCw size={12} className="mr-1" /> Refresh</Btn>
          </div>
        }
      />

      {error && (
        <div className="mb-5 flex items-start gap-2 p-3 rounded-lg border border-[var(--rose)]/30 bg-[var(--rose)]/10 text-xs text-[var(--text-secondary)]">
          <AlertTriangle size={14} className="text-[var(--rose)] mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <div className="p-4 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
          <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Published evaluations</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{runs.length}</div>
        </div>
        <div className="p-4 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
          <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Datasets</div>
          <div className="text-2xl font-bold tabular-nums mt-1">{datasets.length}</div>
        </div>
        <div className="p-4 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
          <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Latest evaluation</div>
          <div className="text-sm font-semibold mt-2">{fmtDate(latest)}</div>
        </div>
        <div className="p-4 rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
          <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Methods evaluated</div>
          <div className="text-sm font-semibold mt-2">{methods.length ? methods.join(', ') : '—'}</div>
        </div>
      </div>

      {/* Headline findings */}
      {bestByDataset.length > 0 && (
        <Card hover={false} className="p-4 mb-6">
          <SectionTitle><Activity size={14} className="inline mr-2 text-[var(--emerald)]" />Headline findings</SectionTitle>
          <div className="mt-2 space-y-2">
            {bestByDataset.map((b, i) => (
              <div key={i} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-semibold text-[var(--text-primary)]">{b.method}</span>
                <span className="text-[var(--text-tertiary)]">was the best method for</span>
                <span className="font-mono text-[var(--text-secondary)]">{b.target}</span>
                <span className="text-[var(--text-tertiary)]">on</span>
                <span className="font-mono text-[var(--text-secondary)]">{b.dataset}</span>
                <span className="text-[var(--text-tertiary)]">(MAE</span>
                <span className="font-mono font-semibold text-[var(--emerald)]">{fmt(b.mae)}</span>
                <span className="text-[var(--text-tertiary)]">— lower is better)</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[var(--text-tertiary)] mt-3">
            Only deterministic baselines (persistence and climatology) are evaluated in these published runs. No machine-learning
            model performance is claimed here.
          </p>
        </Card>
      )}

      {runs.length === 0 && !error && (
        <EmptyState
          icon={<BarChart3 size={24} />}
          title="No published results yet"
          message="Completed benchmark evaluations will appear here once they are reviewed and published."
        />
      )}

      {runs.length > 0 && (
        <>
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <div className="relative">
              <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search results…"
                className="pl-7 pr-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)] w-56"
              />
            </div>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)]">
              <option value="">All categories</option>
              {categories.map(c => <option key={c} value={c}>{CATEGORY_LABEL[c] || c}</option>)}
            </select>
            <select value={dataset} onChange={(e) => setDataset(e.target.value)} className="px-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)]">
              <option value="">All datasets</option>
              {datasets.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <select value={target} onChange={(e) => setTarget(e.target.value)} className="px-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)]">
              <option value="">All targets</option>
              {targets.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <select value={method} onChange={(e) => setMethod(e.target.value)} className="px-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)]">
              <option value="">All methods</option>
              {methods.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <span className="text-[11px] text-[var(--text-tertiary)]">{filtered.length} of {runs.length}</span>
          </div>

          {/* Results table */}
          <div className="overflow-x-auto rounded-lg border border-[var(--border)] mb-6">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                  <th className="p-2.5 w-8"></th>
                  <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Evaluation</th>
                  <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Best method</th>
                  <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Dataset</th>
                  <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Target</th>
                  <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">MAE ↓</th>
                  <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Samples</th>
                  <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Date</th>
                  <th className="p-2.5 w-6"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr
                    key={r.id}
                    onClick={() => openDetail(r.id)}
                    className={`border-b border-[var(--border)] cursor-pointer transition-colors hover:bg-white/[0.03] ${selected?.id === r.id ? 'bg-white/[0.04]' : ''}`}
                  >
                    <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={compareIds.includes(r.id)}
                        onChange={() => toggleCompare(r.id)}
                        aria-label={`Select ${r.title} for comparison`}
                        className="cursor-pointer"
                      />
                    </td>
                    <td className="p-2.5 text-[var(--text-primary)] font-medium">
                      {CATEGORY_LABEL[r.benchmark_type] || r.benchmark_type}
                      <div className="text-[10px] font-normal text-[var(--text-tertiary)]">{horizonLabel(r)}</div>
                    </td>
                    <td className="p-2.5 font-mono text-[var(--text-secondary)]">{r.model || '—'}</td>
                    <td className="p-2.5 font-mono text-[var(--text-secondary)]">{r.dataset_id || '—'}</td>
                    <td className="p-2.5 font-mono text-[var(--text-secondary)]">{r.target_variable || '—'}</td>
                    <td className="p-2.5 text-right font-mono text-[var(--text-primary)] font-semibold">{fmt(r.primary_value)}</td>
                    <td className="p-2.5 text-right font-mono text-[var(--text-tertiary)]">{r.n_test ?? '—'}</td>
                    <td className="p-2.5 text-right text-[var(--text-tertiary)] whitespace-nowrap">{fmtDate(r.executed_at)}</td>
                    <td className="p-2.5 text-[var(--text-disabled)]"><ChevronRight size={12} /></td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={9} className="p-6 text-center text-[var(--text-tertiary)]">No published results match these filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Comparison */}
          {compareRuns.length >= 2 && (
            <Card hover={false} className="p-4 mb-6">
              <div className="flex items-center gap-2 mb-2">
                <GitCompareArrows size={15} className="text-[var(--cyan)]" />
                <h3 className="text-sm font-semibold">Compare {compareRuns.length} results</h3>
                <div className="h-px flex-1 bg-[var(--border)]" />
                <Btn variant="ghost" size="sm" onClick={() => setCompareIds([])}>Clear</Btn>
              </div>
              {!comparisonState.ok ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-[var(--amber)]"><AlertTriangle size={13} /> These results cannot be compared directly:</div>
                  <ul className="text-[11px] text-[var(--text-tertiary)] list-disc ml-6">
                    {comparisonState.reasons.map((m, i) => <li key={i}>{m}</li>)}
                  </ul>
                  <div className="text-[10px] text-[var(--text-disabled)] mt-1">No ranking is produced for incomparable evaluations.</div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)]">
                        <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Result</th>
                        <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Best method</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">MAE ↓</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Persistence MAE</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Climatology MAE</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Difference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {compareRuns.map(r => {
                        const best = Math.min(...compareRuns.map(c => c.primary_value).filter((v: number) => Number.isFinite(v)));
                        const delta = Number.isFinite(r.primary_value) ? r.primary_value - best : null;
                        return (
                          <tr key={r.id} className="border-b border-[var(--border)] last:border-b-0">
                            <td className="p-2 font-mono text-[var(--text-secondary)]">{r.id}<div className="text-[10px] text-[var(--text-disabled)]">{fmtDate(r.executed_at)}</div></td>
                            <td className="p-2 font-mono text-[var(--text-secondary)]">{r.model || '—'}</td>
                            <td className="p-2 text-right font-mono font-semibold text-[var(--text-primary)]">{fmt(r.primary_value)}</td>
                            <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmt(r.methods?.persistence?.mae)}</td>
                            <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmt(r.methods?.climatology?.mae)}</td>
                            <td className="p-2 text-right font-mono" style={{ color: delta === 0 ? 'var(--emerald)' : 'var(--text-secondary)' }}>
                              {delta === null ? '—' : delta === 0 ? 'best' : `+${delta.toFixed(3)}`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {/* Detail */}
          {detailLoading && <LoadingState label="Loading evaluation details…" />}

          {!detailLoading && selected && (
            <Card hover={false} className="p-5">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h2 className="text-base font-bold capitalize">{selected.benchmark_type} evaluation</h2>
                <Pill tone="emerald">Published</Pill>
                <div className="h-px flex-1 bg-[var(--border)]" />
                <span className="text-[10px] font-mono text-[var(--text-tertiary)]">{selected.id}</span>
              </div>
              <p className="text-[11px] text-[var(--text-tertiary)] mb-4">
                Evaluated {fmtDate(selected.executed_at)} · {selected.dataset_id} · target <span className="font-mono">{selected.target_variable}</span>
              </p>

              {/* Key metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Best method</div>
                  <div className="text-sm font-semibold mt-0.5 font-mono">{selected.model || '—'}</div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">MAE (lower is better)</div>
                  <div className="text-xl font-bold mt-0.5 font-mono">{fmt(selected.primary_value)}</div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Evaluation samples</div>
                  <div className="text-sm font-semibold mt-0.5 font-mono">{selected.n_test ?? '—'}</div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Training samples</div>
                  <div className="text-sm font-semibold mt-0.5 font-mono">{selected.n_train ?? '—'}</div>
                </div>
              </div>

              {/* Method comparison */}
              <div className="mb-5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">Method comparison</div>
                <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                        <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Method</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">MAE ↓</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">RMSE ↓</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">R² ↑</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">MASE ↓</th>
                        <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Evaluation n</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(selected.methods || {}).map(([name, m]: [string, any]) => (
                        <tr key={name} className="border-b border-[var(--border)] last:border-b-0">
                          <td className="p-2 font-mono text-[var(--text-secondary)]">{name}</td>
                          <td className="p-2 text-right font-mono font-medium text-[var(--text-primary)]">{fmt(m?.mae)}</td>
                          <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmt(m?.rmse)}</td>
                          <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmt(m?.r2)}</td>
                          <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmt(m?.mase)}</td>
                          <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{m?.n_test ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Charts */}
              {selected.predictions_available && selected.series ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">Observed vs predicted</div>
                    <p className="text-[10px] text-[var(--text-disabled)] mb-2">Chronological holdout window. Dotted lines are the evaluated baselines.</p>
                    <div className="h-56 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={(selected.series.actual || []).map((a: number, i: number) => ({
                          i,
                          actual: a,
                          persistence: selected.series.persistence_prediction?.[i] ?? null,
                          climatology: selected.series.climatology_prediction?.[i] ?? null,
                        }))}>
                          <ChartGrid vertical={false} />
                          <XAxis dataKey="i" tick={CHART_TICK} {...CHART_AXIS} />
                          <YAxis tick={CHART_TICK} {...CHART_AXIS} width={40} />
                          <Tooltip content={<ChartTooltip />} />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          <Line type="monotone" dataKey="actual" name="Observed" stroke="var(--emerald)" dot={false} strokeWidth={1.6} />
                          <Line type="monotone" dataKey="persistence" name="Persistence" stroke="var(--cyan)" dot={false} strokeWidth={1.2} strokeDasharray="4 3" />
                          <Line type="monotone" dataKey="climatology" name="Climatology" stroke="var(--amber)" dot={false} strokeWidth={1.2} strokeDasharray="2 3" />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">Prediction error distribution</div>
                    <p className="text-[10px] text-[var(--text-disabled)] mb-2">Observed − persistence prediction. Centered near zero means little systematic bias.</p>
                    <div className="h-56 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={residualBins}>
                          <ChartGrid vertical={false} />
                          <XAxis dataKey="bin" tick={CHART_TICK} {...CHART_AXIS} />
                          <YAxis tick={CHART_TICK} {...CHART_AXIS} width={30} allowDecimals={false} />
                          <Tooltip content={<ChartTooltip />} />
                          <Bar dataKey="count" name="Count" fill="var(--cyan)" radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2 p-3 mb-5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[11px] text-[var(--text-tertiary)]">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <span>Per-point predictions were not stored for this run, so observed-vs-predicted charts are unavailable. The metrics above are the persisted evaluation results.</span>
                </div>
              )}

              {/* Per-fold performance */}
              {foldChart.length > 1 && (
                <div className="mb-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">Performance by evaluation fold</div>
                  <p className="text-[10px] text-[var(--text-disabled)] mb-2">
                    Walk-forward validation: each fold trains only on earlier dates and is scored on a later window.
                    Variability across folds is reported instead of one lucky split.
                  </p>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="h-52 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={foldChart}>
                          <ChartGrid vertical={false} />
                          <XAxis dataKey="fold" tick={CHART_TICK} {...CHART_AXIS} />
                          <YAxis tick={CHART_TICK} {...CHART_AXIS} width={40} />
                          <Tooltip content={<ChartTooltip />} />
                          <Legend wrapperStyle={{ fontSize: 10 }} />
                          <Bar dataKey="best" name={`Best (${selected.model || '—'})`} fill="var(--emerald)" radius={[2, 2, 0, 0]} />
                          <Bar dataKey="persistence" name="Persistence" fill="var(--cyan)" radius={[2, 2, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                            <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Fold</th>
                            <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Evaluation period</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">n</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Best MAE</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Persistence MAE</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(selected.results?.folds || []).map((f: any) => (
                            <tr key={f.fold} className="border-b border-[var(--border)] last:border-b-0">
                              <td className="p-2 text-[var(--text-secondary)]">F{f.fold}</td>
                              <td className="p-2 text-[10px] font-mono text-[var(--text-tertiary)]">{(f.evaluation_period || []).join(' → ')}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{f.n_test ?? '—'}</td>
                              <td className="p-2 text-right font-mono font-medium text-[var(--text-primary)]">{fmt(f.metrics?.[selected.model]?.mae)}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmt(f.metrics?.persistence?.mae)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Per-site performance */}
              {siteRows.length > 0 && (
                <div className="mb-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">Performance on unseen sites</div>
                  <p className="text-[10px] text-[var(--text-disabled)] mb-2">
                    Each row is a monitoring site withheld from training for that fold. This is spatial transfer, not a future forecast at a new site.
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                          <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Held-out site</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">n</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Best MAE</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Persistence MAE</th>
                        </tr>
                      </thead>
                      <tbody>
                        {siteRows.map((s) => (
                          <tr key={s.site} className="border-b border-[var(--border)] last:border-b-0">
                            <td className="p-2 font-mono text-[10px] text-[var(--text-secondary)]">{s.site}</td>
                            <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{s.n ?? '—'}</td>
                            <td className="p-2 text-right font-mono font-medium text-[var(--text-primary)]">{fmt(s.best)}</td>
                            <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmt(s.persistence)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Feature ablation */}
              {Array.isArray(selected.results?.ablations) && selected.results.ablations.length > 0 && (
                <div className="mb-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">Feature ablation</div>
                  <p className="text-[10px] text-[var(--text-disabled)] mb-2">
                    Same folds, incrementally more features. If MAE does not improve as features are added,
                    the extra information is not helping this horizon.
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                          <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Feature set</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium"># features</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Linear MAE</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">HGB-residual MAE</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selected.results.ablations.map((a: any) => (
                          <tr key={a.group} className="border-b border-[var(--border)] last:border-b-0">
                            <td className="p-2 text-[var(--text-secondary)]">{a.group.replace(/_/g, ' ')}</td>
                            <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{a.n_features}</td>
                            <td className="p-2 text-right font-mono text-[var(--text-primary)]">{fmt(a.models?.linear_regression?.mae)}</td>
                            <td className="p-2 text-right font-mono text-[var(--text-primary)]">{fmt(a.models?.hist_gradient_boosting_residual?.mae)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Prediction intervals */}
              {selected.results?.uncertainty?.available ? (
                <div className="mb-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">Prediction intervals</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Target coverage</div>
                      <div className="text-sm font-semibold font-mono">{Math.round((selected.results.uncertainty.level ?? 0.9) * 100)}%</div>
                    </div>
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Measured coverage</div>
                      <div className="text-sm font-semibold font-mono" style={{ color: (selected.results.uncertainty.coverage ?? 0) >= (selected.results.uncertainty.level ?? 0.9) ? 'var(--emerald)' : 'var(--amber)' }}>
                        {Math.round((selected.results.uncertainty.coverage ?? 0) * 100)}%
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Mean interval width</div>
                      <div className="text-sm font-semibold font-mono">±{fmt((selected.results.uncertainty.mean_width ?? 0) / 2)} {selected.results?.unit || ''}</div>
                    </div>
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Calibration n</div>
                      <div className="text-sm font-semibold font-mono">{selected.results.uncertainty.n_calibration ?? '—'}</div>
                    </div>
                  </div>
                  {Array.isArray(selected.results.uncertainty.folds) && selected.results.uncertainty.folds.some((f: any) => f.available) && (
                    <div className="overflow-x-auto rounded-t-none rounded-b-lg border border-t-0 border-[var(--border)]">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                            <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Fold</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Coverage</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Mean width</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Calibration n</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Evaluated n</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selected.results.uncertainty.folds.map((f: any) => (
                            <tr key={f.fold} className="border-b border-[var(--border)] last:border-b-0">
                              <td className="p-2 text-[var(--text-secondary)]">F{f.fold}</td>
                              {f.available ? (
                                <>
                                  <td className="p-2 text-right font-mono text-[var(--text-primary)]">{Math.round((f.coverage ?? 0) * 100)}%</td>
                                  <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">±{fmt((f.mean_width ?? 0) / 2)}</td>
                                  <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{f.n_calibration}</td>
                                  <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{f.n_evaluated}</td>
                                </>
                              ) : (
                                <td colSpan={4} className="p-2 text-[10px] text-[var(--text-tertiary)]">{f.reason || 'unavailable'}</td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className="text-[10px] text-[var(--text-disabled)] mt-2">
                    {selected.results.uncertainty.method === 'split_conformal' ? 'Split-conformal prediction intervals' : 'Prediction intervals'}
                    {' '}calibrated only on folds preceding the evaluation window.{(selected.results.uncertainty.coverage ?? 0) < (selected.results.uncertainty.level ?? 0.9)
                      ? ' Measured coverage is below the nominal level, so intervals are under-covering on this evaluation window and should not be treated as guaranteed bounds.'
                      : ''}
                  </p>
                </div>
              ) : (
                <div className="mb-5 flex items-start gap-2 p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[11px] text-[var(--text-tertiary)]">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                  <span>Prediction intervals are unavailable for this evaluation{selected.results?.uncertainty?.reason ? ` (${selected.results.uncertainty.reason})` : ''}. No uncertainty range is claimed.</span>
                </div>
              )}

              {/* Methodology + limitations */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">How this was evaluated</div>
                  <dl className="text-[11px] space-y-1.5">
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Dataset</dt><dd className="font-mono text-[var(--text-secondary)]">{selected.dataset_id || '—'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Prediction target</dt><dd className="font-mono text-[var(--text-secondary)]">{selected.results?.target_label || selected.target_variable || '—'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Forecast horizon</dt><dd className="font-mono text-[var(--text-secondary)]">{horizonLabel(selected)}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Target / unit</dt><dd className="font-mono text-[var(--text-secondary)]">{selected.target_variable || '—'} · {selected.results?.unit || '—'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Split</dt><dd className="font-mono text-[var(--text-secondary)]">{selected.reproducibility?.split_policy || '—'} ({Math.round((selected.reproducibility?.split_ratio ?? 0.8) * 100)}/{Math.round(100 - (selected.reproducibility?.split_ratio ?? 0.8) * 100)})</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Train / evaluation</dt><dd className="font-mono text-[var(--text-secondary)]">{selected.n_train ?? '—'} / {selected.n_test ?? '—'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Folds / sites</dt><dd className="font-mono text-[var(--text-secondary)]">{(selected.results?.folds || []).length} / {selected.results?.n_sites_total ?? '—'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Methodology</dt><dd className="font-mono text-[var(--text-secondary)]">{selected.results?.methodology_version || selected.reproducibility?.methodology_version || '—'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Baselines</dt><dd className="font-mono text-[var(--text-secondary)]">{(selected.reproducibility?.baselines || []).join(', ') || '—'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Engine</dt><dd className="font-mono text-[var(--text-secondary)]">{selected.reproducibility?.engine_version || '—'}</dd></div>
                  </dl>
                  <div className="mt-3 text-[10px] text-[var(--text-disabled)] leading-relaxed">
                    What this shows: how well each method predicts the target on data it was not fitted on, using a chronological
                    holdout that preserves time order. What it does not show: real-world sensor accuracy, uncertainty intervals,
                    or performance of machine-learning models (none were evaluated).
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">Interpretation notes</div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-[11px] text-[var(--text-tertiary)] space-y-2">
                    <div className="flex gap-2"><Database size={12} className="mt-0.5 shrink-0" /><span>MAE is the average absolute error in the target's own units. RMSE penalizes large errors more heavily.</span></div>
                    <div className="flex gap-2"><Calendar size={12} className="mt-0.5 shrink-0" /><span>Only one chronological 80/20 split was used — not a full walk-forward backtest.</span></div>
                    <div className="flex gap-2"><FlaskConical size={12} className="mt-0.5 shrink-0" /><span>Prediction intervals, R², and per-site results are not available for these evaluations and are therefore not shown.</span></div>
                  </div>
                </div>
              </div>

              {selected.limitations && (
                <div className="mt-4 flex items-start gap-2 p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                  <AlertTriangle size={13} className="text-[var(--amber)] mt-0.5 shrink-0" />
                  <div className="text-[11px] text-[var(--text-tertiary)]">{selected.limitations}</div>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
