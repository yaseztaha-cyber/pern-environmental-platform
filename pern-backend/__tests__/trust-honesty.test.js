const trustEngine = require('../services/trust-engine');
const db = require('../db');

/**
 * Honesty regressions for the trust engine's observation-time and evidence
 * handling (F-05 / B4 follow-ups): implausible or substituted timestamps,
 * insufficient-evidence gating, and geographic spatial cross-validation.
 */

describe('trust honesty — observation timestamps', () => {
  beforeEach(() => {
    vi.spyOn(db, 'upsertSensorConfidence').mockResolvedValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a FUTURE timestamp is implausible → freshness null (unknown, not perfectly fresh)', () => {
    const future = trustEngine.computeConfidence('waqi', { source_id: 'f1', timestamp: Date.now() + 10 * 60 * 1000, parameters: {} }, []);
    expect(future.factors.freshness).toBeNull();
  });

  it('a future stamp also scores lower than a current observation (freshness excluded)', () => {
    const cal = { calibration_status: 'verified' }; // gives the current one a comparable baseline
    const now = trustEngine.computeConfidence('waqi', { source_id: 'f2', timestamp: Date.now(), ...cal, parameters: {} }, []);
    const future = trustEngine.computeConfidence('waqi', { source_id: 'f3', timestamp: Date.now() + 10 * 60 * 1000, ...cal, parameters: {} }, []);
    expect(now.factors.freshness).not.toBeNull();
    expect(future.factors.freshness).toBeNull();
    expect(future.overall).toBeLessThan(now.overall);
  });

  it('a fetch-time substitute (timestamp_backfilled) has unknown observation time → null', () => {
    const { factors } = trustEngine.computeConfidence('waqi', {
      source_id: 'f4',
      timestamp: Date.now(),
      timestamp_backfilled: true,
      parameters: {},
    }, []);
    expect(factors.freshness).toBeNull();
  });

  it('epoch-seconds timestamps stay finite via the seconds→ms heuristic (raw=1e9)', () => {
    const { factors } = trustEngine.computeConfidence('waqi', { source_id: 'f5', timestamp: 1e9, parameters: {} }, []);
    expect(factors.freshness).not.toBeNull();
    expect(Number.isFinite(factors.freshness)).toBe(true);
    expect(factors.freshness).toBeGreaterThanOrEqual(0);
    expect(factors.freshness).toBeLessThan(0.01); // 2001 epoch → very stale, but real
  });

  it('an unparseable timestamp string → null freshness and no score', () => {
    const { overall, factors } = trustEngine.computeConfidence('waqi', { source_id: 'f6', timestamp: 'not-a-date', parameters: {} }, []);
    expect(factors.freshness).toBeNull();
    expect(overall).toBeNull();
    expect(factors.reason).toBe('insufficient_evidence');
  });
});

describe('trust honesty — insufficient-evidence gate', () => {
  beforeEach(() => {
    vi.spyOn(db, 'upsertSensorConfidence').mockResolvedValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('a fresh source with no timestamp, no neighbors and no AI → overall null + labeled reason', () => {
    const { overall, factors } = trustEngine.computeConfidence('waqi', { source_id: 'g1', parameters: {} }, []);
    expect(overall).toBeNull();
    expect(factors.reason).toBe('insufficient_evidence');
    expect(factors.baseTrust).toBe(0.85); // known, but never passed off as a score
    expect(db.upsertSensorConfidence).not.toHaveBeenCalled();
  });

  it('with one measurable evidence factor the score is computed again', () => {
    const { overall, factors } = trustEngine.computeConfidence(
      'waqi',
      { source_id: 'g2', timestamp: Date.now(), parameters: {} },
      []
    );
    expect(factors.reason).toBeUndefined();
    expect(Number.isFinite(overall)).toBe(true);
    expect(overall).toBeGreaterThanOrEqual(0.1);
    expect(overall).toBeLessThanOrEqual(0.98);
  });
});

describe('trust honesty — geographic spatial cross-validation', () => {
  beforeEach(() => {
    vi.spyOn(db, 'upsertSensorConfidence').mockResolvedValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const reading = {
    source_id: 'sp1',
    latitude: 30,
    longitude: 31,
    parameters: { pm25: { value: 40 } },
  };

  it('agreeing co-located neighbors (within 50 km) produce a consistency value', () => {
    const nearby = [
      { latitude: 29.9, longitude: 31, parameters: { pm25: { value: 40 } } },
      { latitude: 30.05, longitude: 31.05, parameters: { pm25: { value: 39 } } },
    ];
    const { overall, factors } = trustEngine.computeConfidence('waqi', { ...reading, timestamp: Date.now() }, nearby);
    expect(factors.spatialConsistency).not.toBeNull();
    expect(factors.spatialConsistency).toBeGreaterThan(0.9);
    expect(Number.isFinite(overall)).toBe(true);
  });

  it('neighbors ~5000 km away are ignored → consistency is null, not agreement', () => {
    const distant = [
      { latitude: -15, longitude: 31, parameters: { pm25: { value: 40 } } },
      { latitude: -15.5, longitude: 31, parameters: { pm25: { value: 40 } } },
    ];
    const result = trustEngine._spatialConsistency(reading, distant);
    expect(result).toBeNull();
  });

  it('a single comparable parameter pair is too thin → null (MIN_SPATIAL_EVIDENCE = 2)', () => {
    const oneNeighbor = [{ latitude: 29.95, longitude: 31, parameters: { pm25: { value: 40 } } }];
    expect(trustEngine._spatialConsistency(reading, oneNeighbor)).toBeNull();
  });

  it('neighbors without usable coordinates are skipped (missing/infinite)', () => {
    const unusable = [
      { parameters: { pm25: { value: 40 } } },
      { latitude: Infinity, longitude: 31, parameters: { pm25: { value: 40 } } },
    ];
    expect(trustEngine._spatialConsistency(reading, unusable)).toBeNull();
  });

  it('negative parameter values are legal and count as comparable pairs', () => {
    const cold = {
      source_id: 'sp2',
      latitude: 30,
      longitude: 31,
      parameters: { wT: { value: -4 } },
    };
    const neighbors = [
      { latitude: 29.95, longitude: 31, parameters: { wT: { value: -5 } } },
      { latitude: 29.95, longitude: 31, parameters: { wT: { value: -4 } } },
    ];
    // deviation 1/5 and 0 → 1 - 0.1 ≈ 0.9
    const value = trustEngine._spatialConsistency(cold, neighbors);
    expect(value).not.toBeNull();
    expect(value).toBeCloseTo(0.9, 5);
  });
});
