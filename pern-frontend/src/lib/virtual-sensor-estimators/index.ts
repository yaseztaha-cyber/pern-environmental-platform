export type { EstimatorInput, EstimatedSensor } from './types';
export { clamp, round, safe, conf, tierLabel, refs } from './types';

export { estimateDewPoint, estimateHeatIndex, estimateVPD, estimateWBGT, estimateAbsoluteHumidity, estimateApparentTemperature, estimateFrostPoint, estimateCloudBase } from './tier1';
export { estimateNO2, estimateEPD, estimateCO2, estimateAQI, estimatePM25 } from './tier2';
export { estimateUVIndex, estimateSolarRadiation, estimateET, estimatePPFD } from './tier3';
export { estimateDO, estimatepH, estimateNH3, estimateTurbidity } from './tier4';

export { ALL_ESTIMATORS, ESTIMATOR_METADATA, TIER_REQUIREMENTS } from './metadata';
export type { EstimatorMeta } from './metadata';

export { ESTIMATE_REAL_KEY, validateEstimates, hasValidatableEstimators } from './validation';
export type { ValidationSample, ValidationResult } from './validation';

export {
  STATUS_DOCUMENTATION,
  DECISION_DOCUMENTATION,
  HARD_REJECTION_REASONS,
  CATEGORY_DOCUMENTATION,
  ESTIMATOR_AUDIT,
  COMPOSITE_AUDIT,
  PUBLISHED_R2_ANCHORS,
  auditFor,
  auditSummary,
  evidenceGate,
  statusForEvidence,
} from './status';
export type {
  ValidationStatus,
  SelectionDecision,
  EstimatorCategory,
  EvidenceLevel,
  EvidenceGate,
  StatusDocumentation,
  EstimatorAuditEntry,
  CompositeAuditEntry,
  PublishedR2Anchor,
} from './status';

export {
  REWARD_CONFIG_VERSION,
  DEFAULT_REWARD_WEIGHTS,
  DEFAULT_ACCEPTANCE_GATES,
  scoreCandidate,
  gateDecision,
  paretoCompare,
} from './reward';
export type {
  RewardWeights,
  CandidateMetrics,
  BaselineMetrics,
  HardRejection,
  RewardComponent,
  RewardScore,
  AcceptanceGateConfig,
  GateOutcome,
} from './reward';

import { ALL_ESTIMATORS, ESTIMATOR_METADATA, TIER_REQUIREMENTS } from './metadata';
import { refs } from './types';
import type { EstimatedSensor } from './types';

export const ESTIMATOR_REFS: Record<string, string[]> = {
  vdp: ['alduchov1996', 'vaisala2019'],
  vhi: ['rothfusz1990', 'nws2024'],
  vvpd: ['fao561998'],
  vwbgt: ['stull2011', 'iso7243'],
  vah: ['vaisala2019', 'ashrae2021'],
  vat: ['steadman1994', 'bom2024'],
  vfp: ['alduchov1996'],
  vcb: ['icao7488', 'alduchov1996'],
  vno2: ['mq135datasheet', 'epaaqs2024'],
  vepd: ['esp32ref2024'],
  vco2: ['mq135co2correlation', 'ashrae621'],
  vaqi: ['mq135pm', 'epaaqi2024'],
  vpm25: ['mq135pm', 'epaaqs2024'],
  vuv: ['cie0872005', 'whouv2024'],
  vsolar: ['cie0851989'],
  vet: ['hargreaves1985', 'fao561998'],
  vppfd: ['cie0851989', 'inada1976'],
  vdo: ['apha4500o', 'standardmethods24'],
  vph: ['stumm1996'],
  vnh3: ['emerson1975'],
  vtb: ['usgstwri9', 'epa1801'],
};

export function getUnlockedTiers(physicalKeys: string[]): number[] {
  const unlocked: number[] = [];
  if (physicalKeys.includes('tmp') && physicalKeys.includes('hum')) unlocked.push(1);
  if (physicalKeys.includes('mq')) unlocked.push(2);
  if (physicalKeys.includes('light')) unlocked.push(3);
  if (['ph', 'tds', 'wT', 'dO'].some(k => physicalKeys.includes(k))) unlocked.push(4);
  return unlocked;
}

export function getEstimatedSensorSummary(estimated: EstimatedSensor[]): {
  total: number; avgConfidence: number; highConf: number;
  byCategory: Record<string, number>; byTier: Record<number, number>;
} {
  const total = estimated.length;
  const avgConfidence = total > 0
    ? Math.round(estimated.reduce((s, e) => s + e.confidence, 0) / total)
    : 0;
  const highConf = estimated.filter(e => e.confidence >= 70).length;
  const byCategory: Record<string, number> = {};
  const byTier: Record<number, number> = {};
  for (const e of estimated) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    byTier[e.tier] = (byTier[e.tier] || 0) + 1;
  }
  return { total, avgConfidence, highConf, byCategory, byTier };
}

export function getAvailableEstimatorIds(readings: Record<string, number>): string[] {
  const ids: string[] = [];
  for (const est of ALL_ESTIMATORS) {
    const r = est(readings);
    if (r) ids.push(r.id);
  }
  return ids;
}

export function computeEstimatedSensors(readings: Record<string, number>): {
  byTier: Record<number, EstimatedSensor[]>;
  all: EstimatedSensor[];
  summary: { tier1: number; tier2: number; tier3: number; tier4: number; total: number };
} {
  const all: EstimatedSensor[] = [];
  for (const est of ALL_ESTIMATORS) {
    const r = est(readings);
    if (r) all.push({ ...r, references: refs(ESTIMATOR_REFS[r.id] || []) });
  }

  const byTier: Record<number, EstimatedSensor[]> = { 1: [], 2: [], 3: [], 4: [] };
  for (const s of all) byTier[s.tier].push(s);

  return {
    byTier,
    all,
    summary: {
      tier1: byTier[1].length,
      tier2: byTier[2].length,
      tier3: byTier[3].length,
      tier4: byTier[4].length,
      total: all.length,
    },
  };
}
