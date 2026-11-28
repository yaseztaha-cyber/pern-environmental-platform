/**
 * PERN v3 — Trust & Calibration Algorithm
 * Spatial cross-validation engine that computes confidence scores
 * for every data source based on freshness, spatial consistency,
 * historical accuracy, and calibration status.
 *
 * PERN v4.0 — historical accuracy can be supplied by the pern-ai learned
 * confidence model via computeConfidenceWithAI(); the sync computeConfidence()
 * keeps the original heuristic so downstream callers stay unchanged.
 */
const logger = require('../utils/logger');
const db = require('../db');
const aiClient = require('./ai-confidence-client');

const TRUST_HIERARCHY = {
  physical: { baseTrust: 0.95, decayRate: 'slow', crossValidate: ['sentinel_5p', 'waqi'] },
  sentinel_5p: { baseTrust: 0.90, decayRate: 'medium', crossValidate: ['waqi', 'openaq'] },
  waqi: { baseTrust: 0.85, decayRate: 'slow', crossValidate: ['sentinel_5p', 'openaq'] },
  openaq: { baseTrust: 0.80, decayRate: 'slow', crossValidate: ['waqi', 'sentinel_5p'] },
  nasa_firms: { baseTrust: 0.80, decayRate: 'medium', crossValidate: [] },
  sensor_community: { baseTrust: 0.50, decayRate: 'fast', crossValidate: ['waqi', 'openaq'] },
  virtual: { baseTrust: 0.60, decayRate: 'none', crossValidate: [] },
};

// Freshness time constants (hours) per hierarchy decayRate.
// 'none' means the source is not time-bound (e.g. derived/virtual data), so
// freshness carries no information and is excluded from scoring entirely.
const DECAY_HOURS = { slow: 48, medium: 24, fast: 6, none: null };
const DEFAULT_DECAY_HOURS = 24;

// Spatial cross-validation: only co-located neighbors within this radius may
// disagree — a parameter difference beyond it describes geography, not
// instrument error. A single comparable pair is also too thin to claim
// agreement, so fewer means UNKNOWN consistency.
const SPATIAL_RADIUS_KM = 50;
const MIN_SPATIAL_EVIDENCE = 2;

class TrustEngine {
  constructor() {
    this.scores = new Map();
    this.anomalies = [];
  }

  computeConfidence(sourceType, reading, nearbyReadings) {
    return this._score(sourceType, reading, nearbyReadings);
  }

  /**
   * PERN v4.0 — blend the learned confidence score (0-100) into the trust
   * equation as the historical-accuracy factor. When the AI service is
   * unreachable there is NO fabricated fallback — historical accuracy is
   * simply unknown and excluded from the score.
   */
  async computeConfidenceWithAI(sourceType, reading, nearbyReadings, options = {}) {
    let ai = null;
    if (options.aiOverride !== undefined) {
      ai = options.aiOverride;
    } else {
      try {
        ai = await aiClient.getConfidence(sourceType, reading);
      } catch (err) {
        logger.warn('[TrustEngine] AI confidence unavailable, using heuristic', {
          sourceType, error: err.message,
        });
      }
    }
    const hasAiScore = ai && Number.isFinite(ai.score);
    const historicalAccuracy = hasAiScore ? ai.score / 100 : null;
    const result = this._score(sourceType, reading, nearbyReadings, {
      historicalAccuracy,
      historicalAccuracySource: hasAiScore ? 'ai' : 'unavailable',
      ai: hasAiScore ? ai : null,
    });
    return result;
  }

  _score(sourceType, reading, nearbyReadings, { historicalAccuracy = null, historicalAccuracySource = 'unavailable', ai = null } = {}) {
    const hierarchy = TRUST_HIERARCHY[sourceType];
    if (!hierarchy) {
      logger.warn('[TrustEngine] Unknown source type — no score emitted', { sourceType });
      return { overall: null, factors: { method: 'unknown', reason: `unknown source_type "${sourceType}"` } };
    }

    const baseTrust = hierarchy.baseTrust;
    const freshness = this._freshness(reading, hierarchy.decayRate);
    const spatialConsistency = this._spatialConsistency(reading, nearbyReadings);
    const calibration = this._calibration(reading);

    // B4: only factors we actually measured participate. Unknown factors
    // (null) are excluded and the remaining weights renormalized — an
    // unmeasured factor must NOT be silently scored as a perfect 1.0
    // (that was the old `hoursSinceLast = 0` / `calibrationStatus = 1.0` bug
    // which pushed every source toward inflated confidence).
    const parts = [
      { weight: 0.30, value: baseTrust },
      { weight: 0.20, value: freshness },
      { weight: 0.25, value: spatialConsistency },
      { weight: 0.15, value: historicalAccuracy },
      { weight: 0.10, value: calibration.value },
    ].filter(p => p.value !== null && Number.isFinite(p.value));

    // Gate: if NO evidence factor (freshness, spatial consistency,
    // historical accuracy, calibration) was measurable, only baseTrust is
    // known — refuse to emit a number and label the result unscoreable.
    if (parts.length <= 1) {
      const factors = {
        baseTrust,
        freshness,
        spatialConsistency,
        historicalAccuracy,
        historicalAccuracySource,
        calibrationStatus: calibration.value,
        calibrationSource: calibration.source,
        method: 'heuristic',
        reason: 'insufficient_evidence',
      };
      return { overall: null, factors };
    }

    const weightSum = parts.reduce((s, p) => s + p.weight, 0);
    const score = parts.reduce((s, p) => s + p.weight * p.value, 0) / weightSum;
    const overall = Math.round(Math.min(0.98, Math.max(0.1, score)) * 100) / 100;

    const factors = {
      baseTrust,
      freshness,
      spatialConsistency,
      historicalAccuracy,
      historicalAccuracySource,
      calibrationStatus: calibration.value,
      calibrationSource: calibration.source,
    };
    if (ai) {
      factors.aiScore = ai.score;
      factors.aiInterval = ai.interval;
      factors.aiCoverage = ai.coverage;
      factors.method = 'ai';
    } else {
      factors.method = 'heuristic';
    }
    this.scores.set(sourceType, { overall, factors, evaluated_at: new Date().toISOString() });
    if (overall !== null) {
      db.upsertSensorConfidence({
        sensorId: reading.source_id || `${sourceType}_${Date.now()}`,
        sourceType,
        overallScore: overall,
        freshnessScore: freshness === null ? undefined : Math.round(freshness * 100) / 100,
        spatialConsistency: spatialConsistency === null ? undefined : Math.round(spatialConsistency * 100) / 100,
        calibrationStatus: calibration.source !== 'declared'
          ? 'unknown'
          : calibration.value >= 1 ? 'verified' : 'uncalibrated',
      });
    }
    return { overall, factors };
  }

  /**
   * Freshness from the reading's own observation timestamp. Returns null
   * when no usable timestamp exists (scored as "unknown", excluded), for
   * non-time-bound sources (decayRate 'none'), for timestamps that lie in
   * the future (an implausible observation time — unknown, not perfectly
   * fresh), and for fetch-time substitutes the ingestion scheduler appended
   * (timestamp_backfilled: the true observation time is unknown).
   */
  _freshness(reading, decayRate) {
    const decay = Object.prototype.hasOwnProperty.call(DECAY_HOURS, decayRate) ? DECAY_HOURS[decayRate] : DEFAULT_DECAY_HOURS;
    if (decay === null) return null;
    // Backfilled timestamp is a fetch-time substitute, not an observation time.
    if (reading && reading.timestamp_backfilled === true) return null;
    const raw = reading ? (reading.timestamp ?? reading.observed_at ?? reading.observedAt) : undefined;
    if (raw === undefined || raw === null || raw === '') return null;
    const ms = typeof raw === 'number' ? (raw < 1e12 ? raw * 1000 : raw) : Date.parse(raw);
    if (!Number.isFinite(ms)) return null;
    // A reading stamped after now+5min was mis-stamped (clock skew or
    // fabrication) — its observation time is implausible, so unknown.
    if (ms > Date.now() + 5 * 60 * 1000) return null;
    const hours = Math.max(0, (Date.now() - ms) / 3600000);
    return Math.exp(-hours / decay);
  }

  /**
   * Calibration credit: 1.0 when the reading explicitly declares a verified
   * calibration; declared 'uncalibrated'/'unverified'/'none' earn 0.0 (that
   * IS evidence and still participates, pushing the score down); declared
   * numerics are honored. An ABSENT declaration is unknown — no implicit
   * half-credit is fabricated for it.
   */
  _calibration(reading) {
    const declared = reading ? (reading.calibration_status ?? reading.calibrationStatus) : undefined;
    if (declared === 'verified') return { value: 1.0, source: 'declared' };
    if (declared === 'uncalibrated' || declared === 'unverified' || declared === 'none') {
      return { value: 0.0, source: 'declared' };
    }
    if (typeof declared === 'number' && Number.isFinite(declared)) {
      return { value: Math.min(1, Math.max(0, declared)), source: 'declared' };
    }
    return { value: null, source: 'unknown' };
  }

  /**
   * Great-circle distance in km between two lat/lng points (degrees).
   */
  _haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLng = (lng2 - lng1) * toRad;
    const a = Math.sin(dLat / 2) ** 2
      + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371 * Math.sqrt(a);
  }

  _spatialConsistency(reading, nearbyReadings) {
    // No comparable readings is UNKNOWN consistency, not perfect agreement.
    if (!nearbyReadings || nearbyReadings.length === 0) return null;
    const rLat = reading ? (reading.latitude ?? reading.lat) : undefined;
    const rLng = reading ? (reading.longitude ?? reading.lng) : undefined;
    // Without the reading's own coordinates no neighbor can be verified as
    // co-located, so spatial consistency is unknown.
    if (!Number.isFinite(rLat) || !Number.isFinite(rLng)) return null;
    let totalDeviation = 0;
    let count = 0;
    const mainParams = Object.keys((reading && reading.parameters) || {});
    for (const nr of nearbyReadings) {
      const nLat = nr.latitude ?? nr.lat;
      const nLng = nr.longitude ?? nr.lng;
      // Neighbors without usable coordinates cannot be compared co-located —
      // skipping them keeps distant geography out of instrument agreement.
      if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) continue;
      if (this._haversineKm(rLat, rLng, nLat, nLng) > SPATIAL_RADIUS_KM) continue;
      for (const param of mainParams) {
        const rVal = reading.parameters[param]?.value;
        const nVal = nr.parameters?.[param]?.value;
        // Negative values are legal (e.g. cold water temperature), so guard
        // on finiteness and magnitude instead of the sign-only nVal > 0.
        if (Number.isFinite(rVal) && Number.isFinite(nVal) && Math.abs(nVal) >= 1e-12) {
          totalDeviation += Math.min(1, Math.abs(rVal - nVal) / Math.abs(nVal));
          count++;
        }
      }
    }
    // Below the minimum comparable pairs, consistency is unknown.
    if (count < MIN_SPATIAL_EVIDENCE) return null;
    return Math.max(0, 1 - totalDeviation / count);
  }

  flagAnomaly(reading, reason, severity) {
    const anomaly = {
      id: `anom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      source_type: reading.source_type,
      source_id: reading.source_id,
      latitude: reading.latitude,
      longitude: reading.longitude,
      parameter: reading.parameters ? Object.keys(reading.parameters)[0] : 'unknown',
      reason: reason || 'Deviation exceeds threshold',
      severity: severity || 'warning',
      detected_at: new Date().toISOString(),
    };
    this.anomalies.push(anomaly);
    if (this.anomalies.length > 500) this.anomalies.splice(0, this.anomalies.length - 500);
    return anomaly;
  }

  getScore(sourceType) {
    return this.scores.get(sourceType) || null;
  }

  getAllScores() {
    const result = {};
    for (const [key, val] of this.scores) result[key] = val;
    return result;
  }

  getAnomalies(limit) {
    return this.anomalies.slice(-(limit || 50));
  }

  recalibrate(readings) {
    logger.info(`[Trust] Recalibrating with ${readings.length} readings`);
    const groups = {};
    for (const r of readings) {
      if (!groups[r.source_type]) groups[r.source_type] = [];
      groups[r.source_type].push(r);
    }
    for (const [sourceType, group] of Object.entries(groups)) {
      this.computeConfidence(sourceType, group[0], group.slice(1, 5));
    }
    return { sources_calibrated: Object.keys(groups).length, timestamp: new Date().toISOString() };
  }
}

module.exports = new TrustEngine();
