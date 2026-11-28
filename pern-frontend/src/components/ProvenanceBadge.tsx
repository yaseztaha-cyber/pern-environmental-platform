/**
 * ProvenanceBadge — honest data-origin label (F-05 remediation).
 * Every environmental reading carries a provenance; this badge makes it
 * visible wherever readings render so simulated/derived/unknown values can
 * never pass as live measurements at a glance.
 */
import { Pill } from './ui';
import { useI18n } from '../lib/i18n';

const TONES: Record<string, 'emerald' | 'cyan' | 'amber' | 'violet' | 'blue' | 'slate'> = {
  measured: 'emerald',
  external_observation: 'cyan',
  simulated: 'amber',
  derived: 'violet',
  forecast: 'blue',
  unknown: 'slate',
};

export function normalizeProvenance(value: unknown): string {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return (TONES as Record<string, string>)[v] ? v : 'unknown';
}

export default function ProvenanceBadge({ value, source }: { value?: unknown; source?: unknown }) {
  const { t } = useI18n();
  const provenance = normalizeProvenance(value);
  const label = t(`provenance.${provenance}`, provenance.charAt(0).toUpperCase() + provenance.slice(1).replace(/_/g, ' '));
  const sourceText = typeof source === 'string' && source ? ` · ${source}` : '';
  return (
    <Pill tone={TONES[provenance]}>
      <span title={typeof source === 'string' ? source : undefined}>
        {label}{sourceText}
      </span>
    </Pill>
  );
}
