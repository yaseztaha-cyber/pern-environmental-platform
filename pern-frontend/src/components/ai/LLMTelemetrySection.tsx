import { Globe, Database } from 'lucide-react';
import { Card, SectionTitle, Pill } from '../ui';

type TFunc = (key: string, fallback?: string, params?: Record<string, string>) => string;

interface AITelemetry {
  tools: string[];
  model: string;
  status: string;
  configured: boolean;
  usage: { calls: number; errors: number; promptTokens: number; completionTokens: number; avgLatencyMs: number; lastError?: string; model?: string };
  cache: { size: number; max: number; hits: number; misses: number; hitRate: number };
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone: string }) {
  const color = tone === 'rose' ? 'var(--rose)' : tone === 'amber' ? 'var(--amber)' : tone === 'cyan' ? 'var(--cyan)' : 'var(--indigo)';
  return (
    <div className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border)]">
      <div className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)]">{label}</div>
      <div className="text-sm font-medium mt-0.5" style={{ color }}>{value}</div>
    </div>
  );
}

export default function LLMTelemetrySection({ telemetry, t }: { telemetry: AITelemetry | null; t: TFunc }) {
  return (
    <Card hover={false}>
      <SectionTitle>
        <span className="flex items-center gap-2">
          <Database size={18} className="text-[var(--violet)]" />
          {t('ai.telemetry.title', 'LLM Telemetry')}
        </span>
      </SectionTitle>
      {!telemetry ? (
        <div className="py-6 text-center text-sm text-[var(--text-secondary)]">{t('ai.telemetry.unavailable', 'Telemetry unavailable.')}</div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-tertiary)]">
            <Globe size={12} />
            <span className="font-mono">{telemetry.model}</span>
            <Pill tone={telemetry.configured ? 'emerald' : 'amber'}>
              {telemetry.configured ? t('ai.telemetry.configured', 'configured') : t('ai.telemetry.unconfigured', 'no API key')}
            </Pill>
            <Pill tone="slate">{telemetry.status}</Pill>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
            <MiniStat label={t('ai.telemetry.calls', 'Calls')} value={String(telemetry.usage.calls)} tone="indigo" />
            <MiniStat label={t('ai.telemetry.errors', 'Errors')} value={String(telemetry.usage.errors)} tone={telemetry.usage.errors > 0 ? 'rose' : 'emerald'} />
            <MiniStat label={t('ai.telemetry.latency', 'Avg latency')} value={`${telemetry.usage.avgLatencyMs}ms`} tone="cyan" />
            <MiniStat label={t('ai.telemetry.tokens', 'Tokens')} value={String((telemetry.usage.promptTokens || 0) + (telemetry.usage.completionTokens || 0))} tone="violet" />
            <MiniStat label={t('ai.telemetry.cache', 'Cache hit rate')} value={`${telemetry.cache?.hitRate ?? 0}%`} tone="amber" />
          </div>
          {telemetry.cache && (
            <div className="flex flex-wrap gap-3 text-[10px] text-[var(--text-tertiary)]">
              <span>{t('ai.telemetry.cacheSize', 'Cache size')}: {telemetry.cache.size}/{telemetry.cache.max}</span>
              <span>{t('ai.telemetry.cacheHits', 'hits')}: {telemetry.cache.hits}</span>
              <span>{t('ai.telemetry.cacheMisses', 'misses')}: {telemetry.cache.misses}</span>
              {telemetry.usage.lastError && <span className="text-[var(--rose)]">{t('ai.telemetry.lastError', 'last error')}: {telemetry.usage.lastError}</span>}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
