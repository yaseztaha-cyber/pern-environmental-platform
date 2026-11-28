/**
 * Timestamp plausibility gate (B2 hardware truth).
 *
 * Firmware without NTP commonly sends uptime `millis()` (e.g. 123456) as the
 * `timestamp` field. Stored as epoch ms, that silently dates a reading to
 * January 1970 and poisons history, trends, and alerts. This module is the
 * single ingest gate: a timestamp must be epoch milliseconds (or an ISO/date
 * string that parses to one) inside [2020-01-01, now + 5 minutes]. Anything
 * else is replaced with the server receive time and flagged `corrected: true`
 * so audits can distinguish stamped times from real acquisition times.
 *
 * An absent timestamp (undefined/null/'') is not a correction — server
 * stamping is the normal path for transports that don't carry one.
 */

const MIN_PLAUSIBLE_TS = Date.UTC(2020, 0, 1);
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

function coerceToEpochMs(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw);
  if (typeof raw === 'string' && raw.length > 0 && raw.length <= 40) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/**
 * @param {number|string|null|undefined} raw supplied timestamp
 * @param {number} [now] injectable clock for tests
 * @returns {{timestamp: number, corrected: boolean}}
 */
function sanitizeTimestamp(raw, now = Date.now()) {
  const absent = raw === undefined || raw === null || raw === '';
  const ms = coerceToEpochMs(raw);

  if (ms !== null && ms >= MIN_PLAUSIBLE_TS && ms <= now + MAX_FUTURE_SKEW_MS) {
    return { timestamp: ms, corrected: false };
  }
  return { timestamp: now, corrected: !absent };
}

module.exports = { sanitizeTimestamp, MIN_PLAUSIBLE_TS, MAX_FUTURE_SKEW_MS };
