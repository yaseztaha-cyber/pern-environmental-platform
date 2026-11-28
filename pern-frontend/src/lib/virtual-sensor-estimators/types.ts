import { getReference, type SourceReference } from '../ai-references';

export interface EstimatorInput {
  key: string;
  value: number;
  weight: number;
}

export interface EstimatedSensor {
  id: string;
  name: string;
  unit: string;
  value: number;
  inputs: EstimatorInput[];
  formula: string;
  confidence: number;
  citation: string;
  references?: SourceReference[];
  category: 'excellent' | 'good' | 'moderate' | 'poor' | 'critical';
  tier: 1 | 2 | 3 | 4;
  tierLabel: string;
  realSensor: string;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function round(v: number, d: number): number {
  return parseFloat(v.toFixed(d));
}

export function safe(val: number | undefined, fallback: number): number {
  return val !== undefined ? val : fallback;
}

/**
 * conf() — UNGRADED internal score, NOT a calibrated probability. It blends
 * input coverage (pct), a per-estimator base heading, and the illustrative
 * literature anchor (r2). It must never be displayed as "the estimate is
 * X % likely correct" and must never substitute for empirical validation
 * (see status.ts / validation.ts for the honest evidence path).
 */
export function conf(pct: number, base: number, r2: number): number {
  return Math.min(96, Math.max(20, Math.round(pct * 50 + (base / 100) * 25 + r2 * 20 + 5)));
}

export function tierLabel(t: 1 | 2 | 3 | 4): string {
  if (t === 1) return 'Temp + Humidity only';
  if (t === 2) return 'Add MQ-135 gas sensor';
  if (t === 3) return 'Add Light sensor';
  return 'Add water sensors';
}

export function refs(ids: string[]): SourceReference[] {
  return ids.map(id => getReference(id)).filter((r): r is SourceReference => Boolean(r));
}
