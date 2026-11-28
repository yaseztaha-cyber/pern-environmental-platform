export type { EstimatorInput, EstimatedSensor } from './virtual-sensor-estimators/types';
export { clamp, round, safe, conf, tierLabel, refs } from './virtual-sensor-estimators/types';

export { estimateDewPoint, estimateHeatIndex, estimateVPD, estimateWBGT, estimateAbsoluteHumidity, estimateApparentTemperature, estimateFrostPoint, estimateCloudBase } from './virtual-sensor-estimators/tier1';
export { estimateNO2, estimateEPD, estimateCO2, estimateAQI, estimatePM25 } from './virtual-sensor-estimators/tier2';
export { estimateUVIndex, estimateSolarRadiation, estimateET, estimatePPFD } from './virtual-sensor-estimators/tier3';
export { estimateDO, estimatepH, estimateNH3, estimateTurbidity } from './virtual-sensor-estimators/tier4';

export { ALL_ESTIMATORS, ESTIMATOR_METADATA, TIER_REQUIREMENTS } from './virtual-sensor-estimators/metadata';
export type { EstimatorMeta } from './virtual-sensor-estimators/metadata';

export { ESTIMATE_REAL_KEY, validateEstimates, hasValidatableEstimators } from './virtual-sensor-estimators/validation';
export type { ValidationSample, ValidationResult } from './virtual-sensor-estimators/validation';

export {
  ESTIMATOR_REFS,
  getUnlockedTiers,
  getEstimatedSensorSummary,
  getAvailableEstimatorIds,
  computeEstimatedSensors,
} from './virtual-sensor-estimators/index';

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
} from './virtual-sensor-estimators/status';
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
} from './virtual-sensor-estimators/status';

export {
  REWARD_CONFIG_VERSION,
  DEFAULT_REWARD_WEIGHTS,
  DEFAULT_ACCEPTANCE_GATES,
  scoreCandidate,
  gateDecision,
  paretoCompare,
} from './virtual-sensor-estimators/reward';
export type {
  RewardWeights,
  CandidateMetrics,
  BaselineMetrics,
  HardRejection,
  RewardComponent,
  RewardScore,
  AcceptanceGateConfig,
  GateOutcome,
} from './virtual-sensor-estimators/reward';
