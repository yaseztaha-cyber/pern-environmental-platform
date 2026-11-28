const trustEngine = require('../services/trust-engine');
const db = require('../db');

describe('Trust engine B4 — measured factors only', () => {
  beforeEach(() => {
    vi.spyOn(db, 'upsertSensorConfidence').mockResolvedValue(null);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('emits no fabricated score for unknown source types', () => {
    const { overall, factors } = trustEngine.computeConfidence('mystery_source', { parameters: {} }, []);
    expect(overall).toBeNull();
    expect(factors.method).toBe('unknown');
    expect(factors.reason).toMatch(/unknown source_type/);
  });

  it('computes freshness from the reading timestamp (waqi slow = 48h decay)', () => {
    const ts = Date.now() - 2 * 3600 * 1000;
    const { factors } = trustEngine.computeConfidence('waqi', { source_id: 's1', timestamp: ts, parameters: {} }, []);
    expect(factors.freshness).toBeGreaterThan(0.9);
    expect(factors.freshness).toBeLessThan(1);
  });

  it('a stale reading scores lower than a fresh one', () => {
    const fresh = trustEngine.computeConfidence('waqi', { source_id: 's1', timestamp: Date.now(), parameters: {} }, []);
    const stale = trustEngine.computeConfidence('waqi', { source_id: 's1', timestamp: Date.now() - 96 * 3600 * 1000, parameters: {} }, []);
    expect(stale.factors.freshness).toBeLessThan(0.2);
    expect(stale.overall).toBeLessThan(fresh.overall);
  });

  it('treats missing timestamps as unknown freshness (null), not as fresh', () => {
    const { factors } = trustEngine.computeConfidence('waqi', { source_id: 's1', parameters: {} }, []);
    expect(factors.freshness).toBeNull();
  });

  it('non-time-bound sources (virtual) never report freshness', () => {
    const { factors } = trustEngine.computeConfidence('virtual', { source_id: 'v1', timestamp: Date.now(), parameters: {} }, []);
    expect(factors.freshness).toBeNull();
  });

  it('does not fabricate calibration credit for an absent declaration (unknown, excluded)', () => {
    // Honesty change: an absent calibration declaration is UNKNOWN — the old
    // default silently credited 0.5, which inflated scores with unmeasured
    // calibration evidence.
    const { overall, factors } = trustEngine.computeConfidence('waqi', { source_id: 's1', parameters: {} }, []);
    expect(factors.calibrationStatus).toBeNull();
    expect(factors.calibrationSource).toBe('unknown');
  });

  it('declared uncalibrated still participates and pulls the score down', () => {
    const unknown = trustEngine.computeConfidence('waqi', { source_id: 's1', parameters: {} }, []);
    const uncal = trustEngine.computeConfidence('waqi', { source_id: 's1', parameters: {}, calibration_status: 'uncalibrated' }, []);
    expect(unknown.overall).toBeNull(); // only baseTrust known
    expect(uncal.overall).toBe(0.64); // (0.30*0.85 + 0.10*0) / 0.40
  });

  it('honors declared calibration status', () => {
    const verified = trustEngine.computeConfidence('waqi', { source_id: 's1', parameters: {}, calibration_status: 'verified' }, []);
    expect(verified.factors.calibrationStatus).toBe(1);
    expect(verified.factors.calibrationSource).toBe('declared');

    const uncal = trustEngine.computeConfidence('waqi', { source_id: 's1', parameters: {}, calibration_status: 'uncalibrated' }, []);
    expect(uncal.factors.calibrationStatus).toBe(0);
    expect(uncal.overall).toBeLessThan(verified.overall);
  });

  it('persists verified only for declared calibration; absent declaration persists unknown', () => {
    trustEngine.computeConfidence('waqi', { source_id: 'verify_me', parameters: {}, calibration_status: 'verified' }, []);
    expect(db.upsertSensorConfidence).toHaveBeenLastCalledWith(expect.objectContaining({ calibrationStatus: 'verified' }));

    trustEngine.computeConfidence('waqi', { source_id: 'no_cal', parameters: {}, calibration_status: 'uncalibrated' }, []);
    expect(db.upsertSensorConfidence).toHaveBeenLastCalledWith(expect.objectContaining({ calibrationStatus: 'uncalibrated' }));

    // Timestamp gives this reading one evidence factor so the persist path runs.
    trustEngine.computeConfidence('waqi', { source_id: 'no_cal_declared', timestamp: Date.now(), parameters: {} }, []);
    expect(db.upsertSensorConfidence).toHaveBeenLastCalledWith(expect.objectContaining({ calibrationStatus: 'unknown' }));
  });

  it('treats no nearby readings as unknown consistency (null), not perfect agreement', () => {
    const { factors } = trustEngine.computeConfidence('waqi', { source_id: 's1', parameters: { pm25: { value: 40 } } }, []);
    expect(factors.spatialConsistency).toBeNull();
  });

  it('still penalizes agreeing-within-radius disagreeing neighbors relative to unknown', () => {
    // Spatial comparison now requires co-located neighbors: both sides carry
    // coordinates within the 50 km radius and two comparable pairs.
    const ts = Date.now();
    const unknown = trustEngine.computeConfidence('sensor_community', {
      source_id: 's2', timestamp: ts,
      latitude: 30, longitude: 31,
      parameters: { pm25: { value: 10 }, no2: { value: 30 } },
    }, []);
    const disagreeing = trustEngine.computeConfidence('sensor_community', {
      source_id: 's3', timestamp: ts,
      latitude: 30, longitude: 31,
      parameters: { pm25: { value: 10 }, no2: { value: 30 } },
    }, [{
      latitude: 30.05, longitude: 31, // ~5.5 km — within the 50 km radius
      parameters: { pm25: { value: 200 }, no2: { value: 30 } },
    }]);
    expect(disagreeing.factors.spatialConsistency).toBeLessThan(0.9);
    expect(disagreeing.overall).toBeLessThan(unknown.overall);
  });

  it('sync path reports historical accuracy as unavailable, AI path as measured', async () => {
    // Honesty change: the sync heuristic no longer fabricates a 0.85
    // historical-accuracy value; without an AI result the factor is unknown
    // and excluded from the aggregate.
    const sync = trustEngine.computeConfidence('waqi', { source_id: 's1', parameters: {} }, []);
    expect(sync.factors.historicalAccuracy).toBeNull();
    expect(sync.factors.historicalAccuracySource).toBe('unavailable');
    // With no timestamp/neighbors/calibration either, no evidence remains.
    expect(sync.overall).toBeNull();
    expect(sync.factors.reason).toBe('insufficient_evidence');

    const withAi = await trustEngine.computeConfidenceWithAI('waqi', { source_id: 's1', parameters: {} }, [], { aiOverride: { score: 95 } });
    expect(withAi.factors.historicalAccuracySource).toBe('ai');
    expect(withAi.factors.historicalAccuracy).toBe(0.95);
  });

  it('never persists or reports a score for unknown sources', () => {
    trustEngine.computeConfidence('mystery_source', { parameters: {} }, []);
    expect(db.upsertSensorConfidence).not.toHaveBeenCalled();
  });
});
