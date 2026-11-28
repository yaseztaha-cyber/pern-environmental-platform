/**
 * saveEHIHistory recorded_at support via a pool stub.
 * Locks the DB-write contract without touching PostgreSQL:
 * - recorded_at given → 5-param insert binding that exact Date (backfill path);
 * - recorded_at omitted or non-parsable → NOW() insert with 4 params
 *   (live recording path; never a NaN timestamp).
 * - default provenance is 'derived', device key defaults to 'global'.
 */

const sensorModel = require('../models/sensor');
const { pool } = require('../models/connection');

function stubPool(calls) {
  pool.query = async (sql, params) => { calls.push({ sql, params }); return { rowCount: 1 }; };
}

describe('saveEHIHistory recorded_at (pool-stub contract)', () => {
  let calls;
  beforeEach(() => {
    calls = [];
    stubPool(calls);
  });

  it('binds the caller-provided recorded_at on the backfill path', async () => {
    const fixed = new Date('2026-10-03T07:28:38.837Z');
    await sensorModel.saveEHIHistory('dev-a', 71, 'Good', 'derived', fixed);
    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('recorded_at');
    expect(calls[0].params).toHaveLength(5);
    expect(calls[0].params[0]).toBe('dev-a');
    expect(calls[0].params[1]).toBe(71);
    expect(calls[0].params[2]).toBe('Good');
    expect(calls[0].params[3]).toBe('derived');
    expect(calls[0].params[4]).toBeInstanceOf(Date);
    expect(calls[0].params[4].toISOString()).toBe('2026-10-03T07:28:38.837Z');
  });

  it('stamps NOW() when no recorded_at is provided (live recording path)', async () => {
    await sensorModel.saveEHIHistory('dev-b', 55, 'Moderate');
    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('NOW()');
    expect(calls[0].params).toHaveLength(4);
    expect(calls[0].params[0]).toBe('dev-b');
    expect(calls[0].params[3]).toBe('derived');
  });

  it('falls back to NOW() for a non-parsable recorded_at (never NaN)', async () => {
    await sensorModel.saveEHIHistory('dev-c', 40, 'Moderate', 'derived', 'not-a-date');
    expect(calls).toHaveLength(1);
    expect(calls[0].sql).toContain('NOW()');
    expect(calls[0].params).toHaveLength(4);
  });

  it('defaults the device key to global and coerces invalid provenance to derived', async () => {
    await sensorModel.saveEHIHistory(undefined, 60, 'Good', 'real');
    expect(calls).toHaveLength(1);
    expect(calls[0].params[0]).toBe('global');
    expect(calls[0].params[3]).toBe('derived');
  });
});
