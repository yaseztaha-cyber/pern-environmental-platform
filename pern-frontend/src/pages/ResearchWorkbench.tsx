import { useState, useEffect, useCallback } from 'react';
import { Plus, List, Play, RefreshCw, BarChart3, Database, Cpu, ShieldCheck, Zap, TrendingUp, FileText, ClipboardList, Settings, Search, ChevronRight, GitCompareArrows, AlertTriangle, XCircle, CheckCircle2 } from 'lucide-react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { apiClient } from '../lib/api-client';
import { PageHeader, Card, Pill, SectionTitle, EmptyState, LoadingState, Btn, StatCard, Badge, ProgressBar } from '../components/ui';
import { CHART_TICK, CHART_AXIS, ChartGrid, ChartTooltip } from '../components/charts';

type StatusBadge = 'draft' | 'running' | 'completed' | 'failed' | 'pending_validation';

function statusTone(s: StatusBadge): 'emerald' | 'cyan' | 'amber' | 'rose' | 'slate' {
  switch (s) {
    case 'completed': return 'emerald';
    case 'running': return 'cyan';
    case 'pending_validation': return 'amber';
    case 'failed': return 'rose';
    default: return 'slate';
  }
}

function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined) return '\u2014';
  return n < 100 ? n.toFixed(2) : n.toFixed(0);
}

export default function ResearchWorkbench() {
  const [activeTab, setActiveTab] = useState<'experiments' | 'benchmarks' | 'models' | 'datasets' | 'quality'>('experiments');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Experiments
  const [experiments, setExperiments] = useState<any[]>([]);
  const [expLoading, setExpLoading] = useState(false);
  const [newExpName, setNewExpName] = useState('');
  const [newExpDesc, setNewExpDesc] = useState('');

  // Benchmarks
  const [benchResults, setBenchResults] = useState<any[]>([]);
  const [benchLoading, setBenchLoading] = useState(false);
  const [benchDetail, setBenchDetail] = useState<any | null>(null);
  const [benchDetailLoading, setBenchDetailLoading] = useState(false);
  const [benchSearch, setBenchSearch] = useState('');
  const [benchStatus, setBenchStatus] = useState('');
  const [benchDataset, setBenchDataset] = useState('');
  const [benchCompare, setBenchCompare] = useState<string[]>([]);
  const [benchCompareRuns, setBenchCompareRuns] = useState<any[]>([]);

  // Models
  const [models, setModels] = useState<any[]>([]);
  const [modelLoading, setModelLoading] = useState(false);

  // Datasets
  const [datasets, setDatasets] = useState<any[]>([]);
  const [dsLoading, setDsLoading] = useState(false);

  // Quality
  const [qualityResults, setQualityResults] = useState<any[]>([]);
  const [qualityLoading, setQualityLoading] = useState(false);

  const sampleObservations = [
    { value: 12.5, timestamp: '2026-01-01T00:00:00Z' },
    { value: 13.1, timestamp: '2026-01-02T00:00:00Z' },
    { value: 11.8, timestamp: '2026-01-03T00:00:00Z' },
    { value: 14.2, timestamp: '2026-01-04T00:00:00Z' },
    { value: 13.9, timestamp: '2026-01-05T00:00:00Z' },
    { value: 15.1, timestamp: '2026-01-06T00:00:00Z' },
    { value: 14.7, timestamp: '2026-01-07T00:00:00Z' },
    { value: 13.3, timestamp: '2026-01-08T00:00:00Z' },
    { value: 12.9, timestamp: '2026-01-09T00:00:00Z' },
    { value: 13.6, timestamp: '2026-01-10T00:00:00Z' },
  ];

  const handleRunDataQuality = async () => {
    setQualityLoading(true);
    try {
      const result = await apiClient.assessDataQuality(sampleObservations);
      setQualityResults([
        { check: 'Quality Status', passed: result.quality_status === 'HEALTHY', value: result.quality_status },
        { check: 'Total Observations', passed: true, value: result.metrics?.total_observations },
        { check: 'Missing Ratio', passed: result.metrics?.missing_ratio <= 0.1, value: result.metrics?.missing_ratio },
        { check: 'Valid Values', passed: true, value: result.metrics?.valid_values },
        { check: 'Unique Timestamps', passed: true, value: result.metrics?.unique_timestamps },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Data quality assessment failed');
    } finally {
      setQualityLoading(false);
    }
  };

  const handleRunSensorHealth = async () => {
    setQualityLoading(true);
    try {
      const result = await apiClient.assessSensorHealth('sensor-1', sampleObservations, 30);
      setQualityResults([
        { check: 'Health Status', passed: result.health_status === 'HEALTHY', value: result.health_status },
        { check: 'Data Availability', passed: result.data_availability > 0.9, value: result.data_availability },
        { check: 'Missing Ratio', passed: result.missing_ratio < 0.1, value: result.missing_ratio },
        { check: 'Noise Level', passed: result.noise_level !== null, value: result.noise_level },
        { check: 'Communication Stability', passed: result.communication_stability > 0.9, value: result.communication_stability },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sensor health assessment failed');
    } finally {
      setQualityLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([
        loadExperiments(),
        loadModels(),
        loadDatasets(),
        loadBenchmarks(),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load research data');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadExperiments = async () => {
    setExpLoading(true);
    try {
      const data = await apiClient.listExperiments();
      const all = Array.isArray(data) ? data : data.experiments || [];
      // Benchmarks and dataset registrations have their own tabs; keep this
      // list to actual experiments so runs are not duplicated/mislabeled.
      setExperiments(all.filter((e: any) => e.task_type !== 'benchmark' && e.task_type !== 'dataset_registration'));
    } catch {
      setExperiments([]);
    } finally {
      setExpLoading(false);
    }
  };

  const loadModels = async () => {
    setModelLoading(true);
    try {
      const data = await apiClient.listModels();
      setModels(Array.isArray(data) ? data : data.models || []);
    } catch {
      setModels([]);
    } finally {
      setModelLoading(false);
    }
  };

  const loadDatasets = async () => {
    setDsLoading(true);
    try {
      const data = await apiClient.listDatasets();
      setDatasets(Array.isArray(data) ? data : data.datasets || []);
    } catch {
      setDatasets([]);
    } finally {
      setDsLoading(false);
    }
  };

  const loadBenchmarks = async (filters?: { search?: string; status?: string; dataset_id?: string }) => {
    try {
      const data = await apiClient.listBenchmarks({
        search: filters?.search || undefined,
        status: filters?.status || undefined,
        dataset_id: filters?.dataset_id || undefined,
        limit: 200,
      });
      setBenchResults(Array.isArray(data) ? data : []);
    } catch {
      setBenchResults([]);
    }
  };

  const openBenchmarkDetail = async (id: string) => {
    setBenchDetailLoading(true);
    try {
      const run = await apiClient.getBenchmark(id);
      setBenchDetail(run);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load benchmark results');
    } finally {
      setBenchDetailLoading(false);
    }
  };

  const toggleBenchCompare = (id: string) => {
    setBenchCompare(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
      setBenchCompareRuns(benchResults.filter(r => next.includes(r.id)));
      return next;
    });
  };

  const applyBenchFilters = async () => {
    await loadBenchmarks({ search: benchSearch, status: benchStatus, dataset_id: benchDataset });
  };

  const handleCreateExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newExpName.trim()) return;
    setExpLoading(true);
    try {
      const result = await apiClient.createExperiment({
        title: newExpName,
        researchQuestion: newExpDesc,
        taskType: 'forecast_benchmark',
        targetVariable: 'target',
        datasetVersion: 'real_labeled',
        datasetHash: 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de',
        inputFeatures: ['temperature'],
        candidateModels: ['persistence', 'climatology'],
        baselines: ['persistence', 'climatology'],
        validationProtocol: 'chronological',
        randomSeeds: [42],
      });
      setExperiments([result, ...experiments]);
      setNewExpName('');
      setNewExpDesc('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create experiment');
    } finally {
      setExpLoading(false);
    }
  };

  const handleExecuteExperiment = async (id: string) => {
    try {
      await apiClient.executeExperiment(id);
      await loadExperiments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to execute experiment');
    }
  };

  const handleReproduceExperiment = async (id: string) => {
    try {
      await apiClient.reproduceExperiment(id);
      await loadExperiments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reproduce experiment');
    }
  };

  const handleRunBenchmark = async (type: string, datasetId: string) => {
    setBenchLoading(true);
    setError(null);
    try {
      const result = await apiClient.runBenchmark('system', {
        dataset_id: datasetId,
        benchmark_type: type,
        datasetFingerprint: datasetId === 'real_labeled'
          ? 'b972ee429bed68ceb1dc767914b2725f678aac07ce2ea17870bce166bd2ca0de'
          : 'd4d69e30395d56709a550d9e246dfc0450d8f94626e51d72594751b9c86d322b',
        targetVariable: datasetId === 'real_labeled' ? 'target' : 'pm25',
        baselines: ['persistence', 'climatology'],
        candidates: [],
        splitPolicy: 'chronological',
      });
      // Persisted history is the source of truth — reload it, then open the run.
      await loadBenchmarks({ search: benchSearch, status: benchStatus, dataset_id: benchDataset });
      if (result && result.benchmark_id) {
        setBenchCompareRuns([]);
        setBenchCompare([]);
        await openBenchmarkDetail(result.benchmark_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Benchmark failed');
    } finally {
      setBenchLoading(false);
    }
  };

  const handlePromoteModel = async (id: string) => {
    if (!window.confirm('Promote this model to champion?')) return;
    try {
      await apiClient.promoteModel(id, { source: 'research_workbench', promoted_by: 'user' });
      await loadModels();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to promote model');
    }
  };

  // Residual histogram for the selected run, computed from the persisted
  // evaluation series (actual − persistence prediction). Empty when unavailable.
  const residualBins = (() => {
    const series = benchDetail?.series;
    if (!series || !Array.isArray(series.actual) || !Array.isArray(series.persistence_prediction)) return [];
    if (series.actual.length === 0) return [];
    const residuals: number[] = series.actual
      .map((a: number, i: number) => a - (series.persistence_prediction[i] ?? a))
      .filter((v: number) => Number.isFinite(v));
    if (residuals.length === 0) return [];
    const min = Math.min(...residuals);
    const max = Math.max(...residuals);
    const binCount = 12;
    const width = (max - min) / binCount || 1;
    const bins = Array.from({ length: binCount }, (_, k) => ({
      bin: (min + k * width).toFixed(1),
      count: 0,
    }));
    for (const r of residuals) {
      let k = Math.floor((r - min) / width);
      if (k >= binCount) k = binCount - 1;
      if (k < 0) k = 0;
      bins[k].count += 1;
    }
    return bins;
  })();

  if (loading) {
    return (
      <div className="max-w-[1400px] mx-auto py-8">
        <PageHeader title="Research Workbench" subtitle="Experiment tracking · Benchmarking · Model governance" />
        <LoadingState label="Loading research workbench…" />
      </div>
    );
  }

  return (
    <div className="max-w-[1400px] mx-auto py-6">
      <PageHeader
        title="Research Workbench"
        subtitle="Experiment tracking · Benchmarking · Model governance · Dataset registry"
        right={
          <div className="flex items-center gap-2">
            <Btn variant="ghost" size="sm" onClick={() => loadAll()}>
              <RefreshCw size={14} /> Refresh
            </Btn>
          </div>
        }
      />

      {error && (
        <Card hover={false} className="border-[var(--rose)] bg-[var(--rose-dim)]/20">
          <div className="p-4 flex items-start gap-3">
            <ShieldCheck size={16} className="text-[var(--rose)] mt-0.5" />
            <div className="text-sm text-[var(--rose)]">{error}</div>
          </div>
        </Card>
      )}

      <div className="flex gap-2 mb-6 border-b border-[var(--border)] pb-2">
        {[
          { id: 'experiments' as const, label: 'Experiments', icon: <List size={16} /> },
          { id: 'benchmarks' as const, label: 'Benchmarks', icon: <BarChart3 size={16} /> },
          { id: 'models' as const, label: 'Model Registry', icon: <Database size={16} /> },
          { id: 'datasets' as const, label: 'Datasets', icon: <FileText size={16} /> },
          { id: 'quality' as const, label: 'Data Quality', icon: <ShieldCheck size={16} /> },
        ].map(tab => (
          <Btn
            key={tab.id}
            variant={activeTab === tab.id ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab(tab.id)}
            className={`border-none ${activeTab === tab.id ? 'text-[var(--emerald)] bg-[var(--emerald-dim)]' : ''}`}
          >
            {tab.icon} {tab.label}
          </Btn>
        ))}
      </div>

      {/* Experiments Tab */}
      {activeTab === 'experiments' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex-1">
              <SectionTitle>
                <List size={16} className="inline mr-2 text-[var(--emerald)]" />
                Research Experiments
              </SectionTitle>
              <p className="text-xs text-[var(--text-tertiary)]">Create, execute, and reproduce research experiments.</p>
            </div>
            <Btn variant="primary" size="sm" onClick={() => setActiveTab('benchmarks')}>
              <Plus size={14} /> Run Benchmark
            </Btn>
          </div>

          <div className="bg-[var(--surface)] rounded-[var(--radius-md)] border border-[var(--border)] p-4">
            <form onSubmit={handleCreateExperiment} className="flex flex-wrap gap-3 items-end">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mb-1">Experiment name</label>
                <input
                  value={newExpName}
                  onChange={e => setNewExpName(e.target.value)}
                  placeholder="e.g. PM2.5 persistence vs climatology"
                  className="w-full px-3 py-1.5 rounded-[var(--radius-sm)] bg-white/5 border border-[var(--border)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--emerald)]"
                />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label className="block text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mb-1">Description</label>
                <input
                  value={newExpDesc}
                  onChange={e => setNewExpDesc(e.target.value)}
                  placeholder="Benchmark description"
                  className="w-full px-3 py-1.5 rounded-[var(--radius-sm)] bg-white/5 border border-[var(--border)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--emerald)]"
                />
              </div>
              <Btn variant="primary" size="sm" loading={expLoading} disabled={expLoading}>
                <Plus size={14} /> Create
              </Btn>
            </form>
          </div>

          {experiments.length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={24} />}
              title="No experiments yet"
              message="Create your first research experiment to track forecasts, benchmarks, and model evaluations."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Name</th>
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Type</th>
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Status</th>
                    <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Created</th>
                    <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {experiments.map(exp => (
                    <tr key={exp.id || exp._id} className="border-b border-[var(--border)] hover:bg-white/[0.02] transition-colors">
                      <td className="p-2.5 text-[var(--text-secondary)] font-medium">{exp.name || 'Unnamed'}</td>
                      <td className="p-2.5 text-right text-[var(--text-tertiary)] font-mono">{exp.type || 'forecast_benchmark'}</td>
                      <td className="p-2.5">
                        <Pill tone={statusTone(exp.status as StatusBadge)}>
                          {exp.status || 'draft'}
                        </Pill>
                      </td>
                      <td className="p-2.5 text-right text-[var(--text-tertiary)] font-mono">
                        {new Date(exp.created_at || exp.createdAt || Date.now()).toLocaleDateString()}
                      </td>
                      <td className="p-2.5 text-right">
                        <Btn variant="ghost" size="sm" onClick={() => handleExecuteExperiment(exp.id || exp._id)} disabled={exp.status === 'running'}>
                          <Play size={12} /> {exp.status === 'running' ? 'Running…' : 'Run'}
                        </Btn>
                        <Btn variant="ghost" size="sm" onClick={() => handleReproduceExperiment(exp.id || exp._id)} className="ml-1">
                          <RefreshCw size={12} />
                        </Btn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Benchmarks Tab */}
      {activeTab === 'benchmarks' && (
        <div className="space-y-6">
          <SectionTitle>
            <BarChart3 size={16} className="inline mr-2 text-[var(--cyan)]" />
            Benchmark Runner
          </SectionTitle>
          <p className="text-xs text-[var(--text-tertiary)]">Run forecast, generalization, and multi-horizon benchmarks on registered datasets. Every run is persisted and inspectable below.</p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { label: 'Forecast (Phase 3.1)', type: 'forecast', desc: 'Persistence vs climatology on chronological split' },
              { label: 'Generalization (Phase 3.2)', type: 'generalization', desc: 'Rolling windows, condition breakdown, bootstrap CI' },
              { label: 'Multi-Horizon (Phase 3.3)', type: 'multihorizon', desc: 'Per-site same-site forecasting at h=1,3,7,14' },
            ].map((b, i) => (
              <Card key={i} hover={false} className="p-4">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">{b.label}</div>
                    <div className="text-[10px] text-[var(--text-tertiary)]">{b.desc}</div>
                  </div>
                  <Pill tone="slate">{b.type}</Pill>
                </div>
                <div className="flex gap-2">
                  <Btn
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRunBenchmark(b.type, 'real_labeled')}
                    disabled={benchLoading}
                    loading={benchLoading}
                  >
                    Run on real_labeled
                  </Btn>
                  <Btn
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRunBenchmark(b.type, 'openaq_labeled')}
                    disabled={benchLoading}
                    loading={benchLoading}
                  >
                    Run on openaq
                  </Btn>
                </div>
              </Card>
            ))}
          </div>

          {/* Run history */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <SectionTitle>
                <ClipboardList size={15} className="inline mr-2 text-[var(--text-tertiary)]" />
                Run History
                <span className="ml-2 text-xs font-normal text-[var(--text-tertiary)]">({benchResults.length})</span>
              </SectionTitle>
              <Btn variant="ghost" size="sm" onClick={applyBenchFilters}>
                <RefreshCw size={12} className="mr-1" /> Refresh
              </Btn>
            </div>

            <div className="flex flex-wrap items-center gap-2 mb-3">
              <div className="relative">
                <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
                <input
                  value={benchSearch}
                  onChange={(e) => setBenchSearch(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') applyBenchFilters(); }}
                  placeholder="Search benchmark or target…"
                  className="pl-7 pr-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)] w-56"
                />
              </div>
              <select
                value={benchStatus}
                onChange={(e) => setBenchStatus(e.target.value)}
                className="px-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)]"
              >
                <option value="">All statuses</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
              </select>
              <select
                value={benchDataset}
                onChange={(e) => setBenchDataset(e.target.value)}
                className="px-2 py-1.5 text-xs rounded border border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-primary)]"
              >
                <option value="">All datasets</option>
                <option value="real_labeled">real_labeled</option>
                <option value="openaq_labeled">openaq_labeled</option>
              </select>
              <Btn variant="ghost" size="sm" onClick={applyBenchFilters}>Apply</Btn>
            </div>

            {benchResults.length === 0 ? (
              <EmptyState
                icon={<BarChart3 size={24} />}
                title="No benchmark runs yet"
                message="Run a benchmark above. Results are persisted to PostgreSQL and will remain available after a refresh."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                      <th className="p-2.5 w-8"></th>
                      <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Benchmark</th>
                      <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Model</th>
                      <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Dataset</th>
                      <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Target</th>
                      <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Status</th>
                      <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">MAE</th>
                      <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Eval n</th>
                      <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Executed</th>
                      <th className="p-2.5 w-6"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchResults.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => openBenchmarkDetail(r.id)}
                        className={`border-b border-[var(--border)] cursor-pointer transition-colors hover:bg-white/[0.03] ${benchDetail && benchDetail.id === r.id ? 'bg-white/[0.04]' : ''}`}
                      >
                        <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={benchCompare.includes(r.id)}
                            onChange={() => toggleBenchCompare(r.id)}
                            className="cursor-pointer"
                            aria-label={`Select ${r.title} for comparison`}
                          />
                        </td>
                        <td className="p-2.5 text-[var(--text-primary)] font-medium">
                          <div>{r.benchmark_type} <span className="text-[var(--text-tertiary)] font-normal">benchmark</span></div>
                          <div className="text-[10px] text-[var(--text-disabled)] font-mono">{r.id}</div>
                        </td>
                        <td className="p-2.5 text-[var(--text-secondary)] font-mono">{r.model || '\u2014'}</td>
                        <td className="p-2.5 text-[var(--text-secondary)] font-mono">{r.dataset_id || '\u2014'}</td>
                        <td className="p-2.5 text-[var(--text-secondary)] font-mono">{r.target_variable || '\u2014'}</td>
                        <td className="p-2.5">
                          <Pill tone={r.status === 'completed' ? 'emerald' : r.status === 'failed' ? 'rose' : 'amber'}>
                            {r.status}
                          </Pill>
                        </td>
                        <td className="p-2.5 text-right text-[var(--text-primary)] font-mono">{fmtNum(r.primary_value)}</td>
                        <td className="p-2.5 text-right text-[var(--text-tertiary)] font-mono">{r.n_test ?? '\u2014'}</td>
                        <td className="p-2.5 text-right text-[var(--text-tertiary)] font-mono whitespace-nowrap">
                          {r.executed_at ? new Date(r.executed_at).toLocaleDateString() : '\u2014'}
                        </td>
                        <td className="p-2.5 text-[var(--text-disabled)]"><ChevronRight size={12} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Comparison */}
          {benchCompareRuns.length >= 2 && (
            <Card hover={false} className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <GitCompareArrows size={15} className="text-[var(--cyan)]" />
                <h3 className="text-sm font-semibold">Compare {benchCompareRuns.length} runs</h3>
                <div className="h-px flex-1 bg-[var(--border)]" />
                <Btn variant="ghost" size="sm" onClick={() => { setBenchCompare([]); setBenchCompareRuns([]); }}>Clear</Btn>
              </div>

              {(() => {
                const base = benchCompareRuns[0];
                const issues: string[] = [];
                for (const r of benchCompareRuns.slice(1)) {
                  if (r.target_variable !== base.target_variable) issues.push(`Different prediction target (${base.target_variable} vs ${r.target_variable}).`);
                  if (r.dataset_id !== base.dataset_id) issues.push(`Different dataset (${base.dataset_id} vs ${r.dataset_id}).`);
                  if (r.benchmark_type !== base.benchmark_type) issues.push(`Different methodology (${base.benchmark_type} vs ${r.benchmark_type}).`);
                }
                const completed = benchCompareRuns.filter(r => r.status === 'completed');
                if (completed.length < 2) issues.push('At least two completed runs are required to compare performance.');
                const uniq = Array.from(new Set(issues));
                if (uniq.length > 0) {
                  return (
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs text-[var(--amber)]"><AlertTriangle size={13} /> These runs are not directly comparable:</div>
                      <ul className="text-[11px] text-[var(--text-tertiary)] list-disc ml-6">
                        {uniq.map((m, i) => <li key={i}>{m}</li>)}
                      </ul>
                      <div className="text-[10px] text-[var(--text-disabled)] mt-1">No ranking is produced for incompatible runs.</div>
                    </div>
                  );
                }
                return (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border)]">
                          <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Run</th>
                          <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Best method</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Best MAE</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Persistence MAE</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Climatology MAE</th>
                          <th className="p-2 text-right text-[var(--text-disabled)] font-medium">Δ vs best</th>
                        </tr>
                      </thead>
                      <tbody>
                        {benchCompareRuns.map(r => {
                          const bestMae = Math.min(...completed.map(c => c.primary_value).filter(v => typeof v === 'number'));
                          const delta = typeof r.primary_value === 'number' ? r.primary_value - bestMae : null;
                          return (
                            <tr key={r.id} className="border-b border-[var(--border)]">
                              <td className="p-2 font-mono text-[var(--text-secondary)]">{r.id}<div className="text-[10px] text-[var(--text-disabled)]">{r.benchmark_type}</div></td>
                              <td className="p-2 font-mono text-[var(--text-secondary)]">{r.model || '\u2014'}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-primary)]">{fmtNum(r.primary_value)}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmtNum(r.methods?.persistence?.mae)}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmtNum(r.methods?.climatology?.mae)}</td>
                              <td className="p-2 text-right font-mono" style={{ color: delta === 0 ? 'var(--emerald)' : 'var(--text-secondary)' }}>
                                {delta === null ? '\u2014' : delta === 0 ? 'best' : `+${delta.toFixed(3)}`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </Card>
          )}

          {/* Selected run detail */}
          {benchDetailLoading && <LoadingState label="Loading benchmark results…" />}

          {!benchDetailLoading && benchDetail && (
            <Card hover={false} className="p-5">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h3 className="text-sm font-semibold">{benchDetail.title}</h3>
                <Pill tone={benchDetail.status === 'completed' ? 'emerald' : 'rose'}>{benchDetail.status}</Pill>
                <div className="h-px flex-1 bg-[var(--border)]" />
                <span className="text-[10px] text-[var(--text-tertiary)] font-mono">{benchDetail.id}</span>
              </div>
              <p className="text-[11px] text-[var(--text-tertiary)] mb-4">
                Executed {benchDetail.executed_at ? new Date(benchDetail.executed_at).toLocaleString() : '\u2014'}
                {benchDetail.completed_at ? ` · completed ${new Date(benchDetail.completed_at).toLocaleTimeString()}` : ''}
              </p>

              {benchDetail.status !== 'completed' && (
                <div className="flex items-start gap-2 p-3 mb-4 rounded-lg bg-[var(--rose)]/10 border border-[var(--rose)]/20">
                  <XCircle size={14} className="text-[var(--rose)] mt-0.5 shrink-0" />
                  <div className="text-xs text-[var(--text-secondary)]">
                    <div className="font-medium text-[var(--rose)]">This run did not produce evaluation metrics.</div>
                    <div className="mt-0.5">{benchDetail.error || 'No error detail was recorded.'}</div>
                  </div>
                </div>
              )}

              {benchDetail.status === 'completed' && (
                <>
                  {/* Primary metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Best method</div>
                      <div className="text-sm font-semibold mt-0.5 font-mono">{benchDetail.model || '\u2014'}</div>
                    </div>
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">MAE (lower is better)</div>
                      <div className="text-xl font-bold mt-0.5 font-mono">{fmtNum(benchDetail.primary_value)}</div>
                    </div>
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Train / eval samples</div>
                      <div className="text-sm font-semibold mt-0.5 font-mono">{benchDetail.n_train ?? '\u2014'} / {benchDetail.n_test ?? '\u2014'}</div>
                    </div>
                    <div className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">Target</div>
                      <div className="text-sm font-semibold mt-0.5 font-mono">{benchDetail.target_variable || '\u2014'}</div>
                    </div>
                  </div>

                  {/* Baseline metrics */}
                  <div className="mb-5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">Method comparison</div>
                    <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[var(--border)] bg-[var(--bg-secondary)]">
                            <th className="p-2 text-left text-[var(--text-disabled)] font-medium">Method</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">MAE</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">RMSE</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">n_train</th>
                            <th className="p-2 text-right text-[var(--text-disabled)] font-medium">n_test</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(benchDetail.methods || {}).map(([name, m]: [string, any]) => (
                            <tr key={name} className="border-b border-[var(--border)] last:border-b-0">
                              <td className="p-2 font-mono text-[var(--text-secondary)]">{name}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-primary)] font-medium">{fmtNum(m?.mae)}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{fmtNum(m?.rmse)}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{m?.n_train ?? '\u2014'}</td>
                              <td className="p-2 text-right font-mono text-[var(--text-tertiary)]">{m?.n_test ?? '\u2014'}</td>
                            </tr>
                          ))}
                          {Object.keys(benchDetail.methods || {}).length === 0 && (
                            <tr><td colSpan={5} className="p-3 text-center text-[var(--text-tertiary)]">No metrics stored for this run.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Charts from real persisted series */}
                  {benchDetail.predictions_available && benchDetail.series ? (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">Actual vs predicted (chronological test window)</div>
                        <div className="h-56 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-2">
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={(benchDetail.series.actual || []).map((a: number, i: number) => ({
                              i,
                              actual: a,
                              persistence: benchDetail.series.persistence_prediction?.[i] ?? null,
                              climatology: benchDetail.series.climatology_prediction?.[i] ?? null,
                            }))}>
                              <ChartGrid vertical={false} />
                              <XAxis dataKey="i" tick={CHART_TICK} {...CHART_AXIS} />
                              <YAxis tick={CHART_TICK} {...CHART_AXIS} width={40} />
                              <Tooltip content={<ChartTooltip />} />
                              <Legend wrapperStyle={{ fontSize: 10 }} />
                              <Line type="monotone" dataKey="actual" name="Actual" stroke="var(--emerald)" dot={false} strokeWidth={1.6} />
                              <Line type="monotone" dataKey="persistence" name="Persistence" stroke="var(--cyan)" dot={false} strokeWidth={1.2} strokeDasharray="4 3" />
                              <Line type="monotone" dataKey="climatology" name="Climatology" stroke="var(--amber)" dot={false} strokeWidth={1.2} strokeDasharray="2 3" />
                            </LineChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">Residual distribution (actual − persistence)</div>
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
                      <span>{benchDetail.results?.series_note || 'Per-point evaluation series were not stored for this run, so actual-vs-predicted and residual charts are unavailable. Metrics above are the persisted evaluation results.'}</span>
                    </div>
                  )}
                </>
              )}

              {/* Methodology */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">Evaluation methodology</div>
                  <dl className="text-[11px] space-y-1.5">
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Dataset</dt><dd className="font-mono text-[var(--text-secondary)]">{benchDetail.dataset_id || '\u2014'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Dataset fingerprint</dt><dd className="font-mono text-[var(--text-secondary)] truncate max-w-[220px]" title={benchDetail.dataset_fingerprint || ''}>{benchDetail.dataset_fingerprint ? benchDetail.dataset_fingerprint.slice(0, 16) + '…' : '\u2014'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Split policy</dt><dd className="font-mono text-[var(--text-secondary)]">{benchDetail.reproducibility?.split_policy || '\u2014'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Split ratio</dt><dd className="font-mono text-[var(--text-secondary)]">{benchDetail.reproducibility?.split_ratio ?? '\u2014'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Train / test</dt><dd className="font-mono text-[var(--text-secondary)]">{benchDetail.n_train ?? '\u2014'} / {benchDetail.n_test ?? '\u2014'}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Engine</dt><dd className="font-mono text-[var(--text-secondary)]">{benchDetail.reproducibility?.engine_version || '\u2014'}</dd></div>
                  </dl>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">Reproducibility configuration</div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-3">
                    <dl className="text-[11px] space-y-1.5">
                      <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Benchmark type</dt><dd className="font-mono text-[var(--text-secondary)]">{benchDetail.benchmark_type}</dd></div>
                      <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Baselines</dt><dd className="font-mono text-[var(--text-secondary)]">{(benchDetail.reproducibility?.baselines || []).join(', ') || '\u2014'}</dd></div>
                      <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Candidates</dt><dd className="font-mono text-[var(--text-secondary)]">{(benchDetail.reproducibility?.candidates || []).join(', ') || 'none'}</dd></div>
                      <div className="flex justify-between gap-3"><dt className="text-[var(--text-tertiary)]">Execution time</dt><dd className="font-mono text-[var(--text-secondary)]">{benchDetail.reproducibility?.execution_time_ms != null ? `${benchDetail.reproducibility.execution_time_ms} ms` : '\u2014'}</dd></div>
                    </dl>
                    <div className="mt-2 pt-2 border-t border-[var(--border)]">
                      <Btn
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          try {
                            const result = await apiClient.runBenchmark('system', {
                              dataset_id: benchDetail.dataset_id,
                              benchmark_type: benchDetail.benchmark_type,
                              datasetFingerprint: benchDetail.dataset_fingerprint,
                              targetVariable: benchDetail.target_variable,
                              baselines: benchDetail.reproducibility?.baselines || ['persistence', 'climatology'],
                              candidates: benchDetail.reproducibility?.candidates || [],
                              splitPolicy: benchDetail.reproducibility?.split_policy || 'chronological',
                            });
                            await loadBenchmarks({ search: benchSearch, status: benchStatus, dataset_id: benchDataset });
                            if (result?.benchmark_id) await openBenchmarkDetail(result.benchmark_id);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Reproduction failed');
                          }
                        }}
                        disabled={benchLoading}
                      >
                        <Play size={12} className="mr-1" /> Reproduce with saved configuration
                      </Btn>
                    </div>
                  </div>
                </div>
              </div>

              {benchDetail.limitations && (
                <div className="mt-4 flex items-start gap-2 p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                  <AlertTriangle size={13} className="text-[var(--amber)] mt-0.5 shrink-0" />
                  <div className="text-[11px] text-[var(--text-tertiary)]">{benchDetail.limitations}</div>
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {/* Models Tab */}
      {activeTab === 'models' && (
        <div className="space-y-6">
          <SectionTitle>
            <Database size={16} className="inline mr-2 text-[var(--violet)]" />
            Model Registry
          </SectionTitle>
          <p className="text-xs text-[var(--text-tertiary)]">Register, track, and promote research models.</p>

          {models.length === 0 ? (
            <EmptyState
              icon={<Database size={24} />}
              title="No models registered"
              message="Register models from completed experiments to track performance and governance."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Name</th>
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Target</th>
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Version</th>
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Status</th>
                    <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">MAE</th>
                    <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((m, i) => (
                    <tr key={m.id || m._id || i} className="border-b border-[var(--border)] hover:bg-white/[0.02] transition-colors">
                      <td className="p-2.5 text-[var(--text-secondary)] font-medium">{m.name || 'Unnamed'}</td>
                      <td className="p-2.5 text-[var(--text-tertiary)] font-mono">{m.target || '\u2014'}</td>
                      <td className="p-2.5 text-[var(--text-tertiary)] font-mono">{m.version || '1.0.0'}</td>
                      <td className="p-2.5">
                        <Pill tone={m.status === 'champion' ? 'emerald' : 'slate'}>
                          {m.status || 'candidate'}
                        </Pill>
                      </td>
                      <td className="p-2.5 text-right text-[var(--text-primary)] font-mono">
                        {fmtNum(m.metrics?.mae ?? null)}
                      </td>
                      <td className="p-2.5 text-right">
                        <Btn
                          variant="ghost"
                          size="sm"
                          onClick={() => handlePromoteModel(m.id || m._id)}
                          disabled={m.status === 'champion'}
                        >
                          {m.status === 'champion' ? 'Champion' : 'Promote'}
                        </Btn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Datasets Tab */}
      {activeTab === 'datasets' && (
        <div className="space-y-6">
          <SectionTitle>
            <FileText size={16} className="inline mr-2 text-[var(--amber)]" />
            Dataset Registry
          </SectionTitle>
          <p className="text-xs text-[var(--text-tertiary)]">View registered research datasets and their metadata.</p>

          {datasets.length === 0 ? (
            <EmptyState
              icon={<FileText size={24} />}
              title="No datasets registered"
              message="Register datasets through the research engine or via the OpenAQ acquisition pipeline."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Dataset ID</th>
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Rows</th>
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Columns</th>
                    <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Provenance</th>
                    <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Fingerprint</th>
                  </tr>
                </thead>
                <tbody>
                  {datasets.map((ds, i) => (
                    <tr key={ds.dataset_id || ds.id || i} className="border-b border-[var(--border)]">
                      <td className="p-2.5 text-[var(--text-secondary)] font-mono">{ds.dataset_id || ds.name || 'Unknown'}</td>
                      <td className="p-2.5 text-right text-[var(--text-primary)] font-mono">{ds.rows ?? '\u2014'}</td>
                      <td className="p-2.5 text-right text-[var(--text-tertiary)] font-mono">{ds.columns?.length ?? '\u2014'}</td>
                      <td className="p-2.5 text-[var(--text-tertiary)] font-mono">{ds.provenance ?? '\u2014'}</td>
                      <td className="p-2.5 text-right text-[10px] text-[var(--text-tertiary)] font-mono truncate max-w-[200px]">
                        {ds.fingerprint ?? '\u2014'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Quality Tab */}
      {activeTab === 'quality' && (
        <div className="space-y-6">
          <SectionTitle>
            <ShieldCheck size={16} className="inline mr-2 text-[var(--emerald)]" />
            Data Quality & Sensor Health
          </SectionTitle>
          <p className="text-xs text-[var(--text-tertiary)]">Assess data quality and sensor health for research observations.</p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card hover={false} className="p-4">
              <SectionTitle>Data Quality Assessment</SectionTitle>
              <p className="text-[10px] text-[var(--text-tertiary)] mb-3">Evaluate missing values, duplicates, future timestamps, out-of-order data, flatline, jumps, and staleness.</p>
              <Btn variant="ghost" size="sm" disabled={qualityLoading} loading={qualityLoading} onClick={handleRunDataQuality}>
                <Zap size={12} /> Run Quality Assessment
              </Btn>
            </Card>
            <Card hover={false} className="p-4">
              <SectionTitle>Sensor Health</SectionTitle>
              <p className="text-[10px] text-[var(--text-tertiary)] mb-3">Check data availability, noise CV, calibration age, and communication stability.</p>
              <Btn variant="ghost" size="sm" disabled={qualityLoading} loading={qualityLoading} onClick={handleRunSensorHealth}>
                <Cpu size={12} /> Assess Sensor Health
              </Btn>
            </Card>
          </div>

          {qualityResults.length > 0 && (
            <div className="mt-6">
              <SectionTitle>Quality Results</SectionTitle>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)]">
                      <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Check</th>
                      <th className="p-2.5 text-left text-[var(--text-disabled)] font-medium">Status</th>
                      <th className="p-2.5 text-right text-[var(--text-disabled)] font-medium">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {qualityResults.map((q, i) => (
                      <tr key={i} className="border-b border-[var(--border)]">
                        <td className="p-2.5 text-[var(--text-secondary)]">{q.check || 'Unknown'}</td>
                        <td className="p-2.5">
                          <Pill tone={q.passed ? 'emerald' : 'amber'}>
                            {q.passed ? 'Pass' : 'Fail'}
                          </Pill>
                        </td>
                        <td className="p-2.5 text-right text-[var(--text-tertiary)] font-mono">{q.value ?? '\u2014'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
