import { useState, useEffect } from 'react';
import { apiClient } from '../lib/api-client';
import { Card, SectionTitle, Pill, LoadingState } from '../components/ui';

interface DerivedSensor {
  id: string;
  name: string;
  unit: string;
  inputs: string[];
  category: string;
  limitations: string[];
  outputRange: number[];
}

interface DerivedPrediction {
  timestamp: string;
  value: number;
  unit: string;
  inputs: Record<string, number>;
}

interface DerivedForecastResult {
  eligible: boolean;
  sensorId: string;
  name: string;
  unit: string;
  forecastOrigin: string;
  horizon: number;
  formulaVersion: string;
  provenance: {
    formulaId: string;
    inputs: string[];
    dependencyGraph: Array<{ input: string; type: string }>;
  };
  predictions: DerivedPrediction[];
  limitations: string[];
  reason?: string;
  message?: string;
}

export function DerivedVirtualForecastPanel() {
  const [sensors, setSensors] = useState<DerivedSensor[]>([]);
  const [selectedSensor, setSelectedSensor] = useState<string>('');
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<DerivedForecastResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Guard: some environments (tests) provide a partial api client mock.
    const fetchSensors = apiClient.getDerivedForecastSensors;
    if (typeof fetchSensors !== 'function') {
      setSensors([]);
      return;
    }
    fetchSensors.call(apiClient)
      .then((data: any) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : (data?.sensors || []);
        setSensors(list);
        if (list.length > 0 && !selectedSensor) {
          setSelectedSensor(list[0].id);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load derived forecast sensors');
      });
    return () => { cancelled = true; };
  }, []);

  const handleGenerate = async () => {
    if (!selectedSensor) return;
    setGenerating(true);
    setError(null);
    setResult(null);
    try {
      const ts = new Date(Date.now() + 86400000).toISOString();
      const inputForecasts = {
        tmp: { [ts]: 28 },
        hum: { [ts]: 55 },
        wind: { [ts]: 3 },
        solar: { [ts]: 600 },
      };
      const data = await apiClient.generateDerivedForecast({
        sensorId: selectedSensor,
        horizon: 1,
        inputForecasts,
      });
      setResult(data);
    } catch (err: any) {
      setError(err?.message || 'Failed to generate derived forecast');
    } finally {
      setGenerating(false);
    }
  };

  const selectedSensorInfo = sensors.find(s => s.id === selectedSensor);

  return (
    <Card hover={false} className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <SectionTitle>Derived Virtual Sensor Forecast</SectionTitle>
        <Pill tone="blue">Formula-Derived</Pill>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
          {error}
        </div>
      )}

      <div className="mb-4">
        <label className="block text-xs text-[var(--text-tertiary)] mb-1">Select Virtual Sensor</label>
        <select
          value={selectedSensor}
          onChange={(e) => { setSelectedSensor(e.target.value); setResult(null); setError(null); }}
          className="w-full sm:w-auto px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-sm"
        >
          {sensors.map(s => (
            <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>
          ))}
        </select>
      </div>

      {selectedSensorInfo && (
        <div className="mb-4 p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)]">
          <div className="text-xs text-[var(--text-tertiary)] mb-1">Dependencies</div>
          <div className="flex flex-wrap gap-2">
            {selectedSensorInfo.inputs.map(inp => (
              <Pill key={inp} tone="slate">{inp}</Pill>
            ))}
          </div>
          <div className="text-xs text-[var(--text-tertiary)] mt-2">
            Limitations: {selectedSensorInfo.limitations.join('; ')}
          </div>
        </div>
      )}

      <button
        onClick={handleGenerate}
        disabled={generating || !selectedSensor}
        className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90 transition-opacity"
      >
        {generating ? 'Generating...' : 'Generate Derived Forecast'}
      </button>

      {result && (
        <div className="mt-4 space-y-3">
          {!result.eligible ? (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-sm">
              {result.reason || result.message || 'Forecast not available'}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Pill tone="emerald">{result.name}</Pill>
                <span className="text-xs text-[var(--text-tertiary)]">
                  Formula v{result.formulaVersion} - Origin: {new Date(result.forecastOrigin).toLocaleString()}
                </span>
              </div>

              {result.predictions.map((pred, i) => (
                <div key={i} className="p-3 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)]">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium">{pred.timestamp}</span>
                    <span className="text-lg font-bold tabular-nums">
                      {pred.value.toFixed(2)} {pred.unit}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-tertiary)] mt-1">
                    Inputs: {Object.entries(pred.inputs).map(([k, v]) => k + '=' + v).join(', ')}
                  </div>
                </div>
              ))}

              <div className="text-xs text-[var(--text-tertiary)]">
                Provenance: {result.provenance.formulaId} - Inputs: {result.provenance.inputs.join(', ')}
              </div>

              {result.limitations.length > 0 && (
                <div className="text-xs text-[var(--text-tertiary)]">
                  Limitations: {result.limitations.join('; ')}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
