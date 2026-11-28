import { useState } from 'react';
import { Brain, Loader2, CheckCircle, AlertTriangle, Globe, BookOpen } from 'lucide-react';
import { Card, SectionTitle, Pill, Gauge as HealthGauge } from '../ui';
import { type HealthBriefing } from '../../lib/ai-service';
import { type SourceReference, toChipLabel } from '../../lib/ai-references';

type TFunc = (key: string, fallback?: string, params?: Record<string, string>) => string;

const PRIORITY_TONES: Record<string, 'rose' | 'amber' | 'emerald'> = { high: 'rose', medium: 'amber', low: 'emerald' };
const BRIEFING_STATUS_TONES: Record<string, 'emerald' | 'amber' | 'rose' | 'slate'> = { good: 'emerald', fair: 'amber', poor: 'rose', critical: 'rose' };

function SourceChips({ sources, tr }: { sources?: SourceReference[]; tr?: TFunc }) {
  const [open, setOpen] = useState(false);
  if (!sources || sources.length === 0) return null;
  const shown = open ? sources : sources.slice(0, 2);
  const T = tr ?? ((_k: string, fb?: string) => fb || '');
  return (
    <div className="mt-2.5 pt-2 border-t border-[var(--border)]/60">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] uppercase tracking-wider text-[var(--text-disabled)] flex items-center gap-1 shrink-0">
          <BookOpen size={10} /> {T('ai.references', 'References')}
        </span>
        {shown.map(s => (
          <span key={s.id} className="px-2 py-0.5 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[10px] text-[var(--text-tertiary)]" title={`${s.authors} — ${s.publisher}`}>
            {toChipLabel(s)}
          </span>
        ))}
        {sources.length > 2 && (
          <button onClick={() => setOpen(o => !o)} className="text-[10px] text-[var(--emerald)] hover:underline font-medium">
            {open ? T('ai.showLess', 'Show less') : T('ai.more', `+${sources.length - 2} more`)}
          </button>
        )}
      </div>
    </div>
  );
}

export default function AIHealthBriefingSection({ briefing, briefingLoading, aiStatus, t }: {
  briefing: HealthBriefing | null;
  briefingLoading: boolean;
  aiStatus: string;
  t: TFunc;
}) {
  return (
    <Card hover={false}>
      <SectionTitle>
        <span className="flex items-center gap-2">
          <Brain size={18} className="text-[var(--indigo)]" />
          {t('ai.briefing.title', 'AI Health Briefing')}
          {briefing && (
            <span className="flex items-center gap-2 ms-auto">
              <Pill tone={BRIEFING_STATUS_TONES[briefing.status]}>{briefing.status.toUpperCase()}</Pill>
              <Pill tone={PRIORITY_TONES[briefing.riskLevel]}>{briefing.riskLevel.toUpperCase()} {t('ai.briefing.risk', 'RISK')}</Pill>
            </span>
          )}
        </span>
      </SectionTitle>
      {briefingLoading && !briefing ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-[var(--text-secondary)]">
          <Loader2 size={14} className="animate-spin" /> {t('ai.briefing.compiling', 'Compiling health briefing…')}
        </div>
      ) : !briefing ? (
        <div className="py-6 text-center">
          <p className="text-sm text-[var(--text-secondary)]">
            {aiStatus === 'online'
              ? t('ai.briefing.unavailable', 'Health briefing unavailable.')
              : t('ai.briefing.offline', 'Backend AI is offline — health briefing requires the backend.')}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-4 items-center">
            <div className="flex flex-col items-center">
              {briefing.healthScore != null && (
                <HealthGauge value={briefing.healthScore} size={140} label={t('ai.briefing.health', 'Health')} unit="/ 100" />
              )}
              <div className="mt-1 text-[10px] text-[var(--text-tertiary)]">
                {t('ai.briefing.confidence', 'Confidence')} {(briefing.confidence?.overall ?? 0) * 100}% · {briefing.dataQuality?.readings ?? 0} {t('ai.briefing.readings', 'readings')}
                {briefing.cached && ` · ${t('ai.briefing.cached', 'cached')}`}
              </div>
            </div>
            <div>
              <div className="font-medium text-sm text-[var(--text-primary)]">{briefing.headline}</div>
              <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-relaxed">{briefing.summary}</p>
              {briefing.highlights && briefing.highlights.length > 0 && (
                <div className="mt-2.5 space-y-1">
                  {briefing.highlights.map((h, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[11px] text-[var(--emerald)]">
                      <CheckCircle size={12} className="shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </div>
                  ))}
                </div>
              )}
              {briefing.concerns && briefing.concerns.length > 0 && (
                <div className="mt-2.5 space-y-1">
                  {briefing.concerns.map((c, i) => (
                    <div key={i} className="flex items-start gap-1.5 text-[11px] text-[var(--amber)]">
                      <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                      <span>{c}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {briefing.recommendedActions && briefing.recommendedActions.length > 0 && (
            <div className="space-y-2">
              {briefing.recommendedActions.map((a, i) => (
                <div key={i} className="p-3 bg-[var(--bg-tertiary)] rounded-lg border border-[var(--border)]">
                  <div className="flex items-center gap-2 mb-1">
                    <Pill tone={PRIORITY_TONES[a.priority] || 'amber'}>{String(a.priority || 'medium').toUpperCase()}</Pill>
                    <span className="text-xs font-medium text-[var(--text-primary)]">{a.title}</span>
                  </div>
                  {a.description && <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{a.description}</p>}
                </div>
              ))}
            </div>
          )}

          {briefing.compliance && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-tertiary)]">
              <Globe size={12} />
              <span>
                {briefing.compliance.compliant
                  ? t('ai.briefing.compliant', 'No regulatory exceedances under {framework} ({authority}).', { framework: briefing.compliance.framework, authority: briefing.compliance.authority })
                  : t('ai.briefing.exceedances', '{count} regulatory exceedance(s) under {framework} ({authority}).', { count: String(briefing.compliance.exceedances.length), framework: briefing.compliance.framework, authority: briefing.compliance.authority })}
              </span>
            </div>
          )}

          {briefing.references && briefing.references.length > 0 && (
            <SourceChips sources={briefing.references as SourceReference[]} tr={t} />
          )}
        </div>
      )}
    </Card>
  );
}
