const { sanitizeTimestamp, MIN_PLAUSIBLE_TS, MAX_FUTURE_SKEW_MS } = require('../lib/timestamps');
const { saveSensorReading } = require('../models/sensor');
const { pool, memory } = require('../models/connection');

const NOW = Date.UTC(2026, 5, 15, 12, 0, 0);

describe('sanitizeTimestamp (B2 firmware timestamp truth)', () => {
  it('keeps plausible epoch ms untouched', () => {
    const r = sanitizeTimestamp(NOW - 60_000, NOW);
    expect(r).toEqual({ timestamp: NOW - 60_000, corrected: false });
  });

  it('replaces firmware uptime millis with server time and flags it', () => {
    const r = sanitizeTimestamp(123456, NOW);
    expect(r.timestamp).toBe(NOW);
    expect(r.corrected).toBe(true);
  });

  it('flags zero and negative numbers', () => {
    expect(sanitizeTimestamp(0, NOW)).toEqual({ timestamp: NOW, corrected: true });
    expect(sanitizeTimestamp(-1, NOW)).toEqual({ timestamp: NOW, corrected: true });
  });

  it('accepts ISO strings inside the window', () => {
    const iso = new Date(NOW - 3600_000).toISOString();
    expect(sanitizeTimestamp(iso, NOW)).toEqual({ timestamp: NOW - 3600_000, corrected: false });
  });

  it('flags ISO strings before 2020 (wrong device clock)', () => {
    expect(sanitizeTimestamp('2019-12-31T23:59:59Z', NOW)).toEqual({ timestamp: NOW, corrected: true });
  });

  it('accepts small future skew but flags far-future timestamps', () => {
    expect(sanitizeTimestamp(NOW + 60_000, NOW).corrected).toBe(false);
    expect(sanitizeTimestamp(NOW + MAX_FUTURE_SKEW_MS + 1, NOW)).toEqual({ timestamp: NOW, corrected: true });
  });

  it('flags unparseable strings', () => {
    expect(sanitizeTimestamp('not-a-date', NOW)).toEqual({ timestamp: NOW, corrected: true });
  });

  it('treats absent timestamps as server-stamped, not corrected', () => {
    expect(sanitizeTimestamp(undefined, NOW)).toEqual({ timestamp: NOW, corrected: false });
    expect(sanitizeTimestamp(null, NOW)).toEqual({ timestamp: NOW, corrected: false });
    expect(sanitizeTimestamp('', NOW)).toEqual({ timestamp: NOW, corrected: false });
  });

  it('keeps the exact lower boundary', () => {
    expect(sanitizeTimestamp(MIN_PLAUSIBLE_TS, NOW).corrected).toBe(false);
    expect(sanitizeTimestamp(MIN_PLAUSIBLE_TS - 1, NOW).corrected).toBe(true);
  });

  it('does not treat a bare numeric string as epoch ms', () => {
    expect(sanitizeTimestamp('1700000000000', NOW).corrected).toBe(true);
  });
});

describe('saveSensorReading persists the correction flag (memory fallback)', () => {
  const originalQuery = pool.query.bind(pool);

  // Hermetic regardless of a live local Postgres: the memory-fallback push
  // fires only when the pool query throws, so force that path here instead of
  // depending on DATABASE_URL / Docker state.
  beforeEach(() => {
    pool.query = async () => { throw new Error('test-mode: DB forced unavailable'); };
  });
  afterEach(() => {
    pool.query = originalQuery;
    memory.sensorReadings.length = 0;
  });

  it('stores timestamp_corrected so audits can exclude stamped rows', async () => {
    await saveSensorReading({
      device: 'TS-TEST-01',
      timestamp: NOW,
      sensors: { pm25: 12 },
      provenance: 'measured',
      source: 'test',
      timestamp_corrected: true,
    });
    const row = memory.sensorReadings[memory.sensorReadings.length - 1];
    expect(row.device_id).toBe('TS-TEST-01');
    expect(row.timestamp_corrected).toBe(true);
  });

  it('defaults the flag to false when absent', async () => {
    await saveSensorReading({
      device: 'TS-TEST-02',
      timestamp: NOW,
      sensors: { pm25: 12 },
      provenance: 'measured',
      source: 'test',
    });
    const row = memory.sensorReadings[memory.sensorReadings.length - 1];
    expect(row.timestamp_corrected).toBe(false);
  });
});
