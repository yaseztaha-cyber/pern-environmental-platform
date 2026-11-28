/**
 * PERN Backend Logger
 * Simple structured logging with levels
 */

const LOG_LEVELS = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3
};

const currentLevel = process.env.LOG_LEVEL || 'info';

const SAMPLE_THRESHOLD = 10;
const SAMPLE_EVERY = 100;
const MAX_SAMPLE_KEYS = 500;
const errorCounts = new Map();

function shouldLog(level) {
  return LOG_LEVELS[level] >= LOG_LEVELS[currentLevel];
}

function formatLog(level, message, meta = {}) {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...meta
  });
}

const logger = {
  debug: (message, meta = {}) => {
    if (shouldLog('debug')) {
      console.log(formatLog('debug', message, meta));
    }
  },
  
  info: (message, meta = {}) => {
    if (shouldLog('info')) {
      console.log(formatLog('info', message, meta));
    }
  },
  
  warn: (message, meta = {}) => {
    if (shouldLog('warn')) {
      console.warn(formatLog('warn', message, meta));
    }
  },
  
  error: (message, meta = {}) => {
    if (shouldLog('error')) {
      console.error(formatLog('error', message, meta));
    }
  },

  /**
   * Sampled error logging (F-22): during outages the same failure repeats for
   * every request. Log the first SAMPLE_THRESHOLD occurrences, then every
   * SAMPLE_EVERY-th, so log volume stays bounded while the incident is still
   * observable (occurrence counts included on every emitted line).
   */
  sampleError: (key, message, meta = {}) => {
    if (!shouldLog('error')) return;
    const count = (errorCounts.get(key) || 0) + 1;
    if (errorCounts.size >= MAX_SAMPLE_KEYS && !errorCounts.has(key)) {
      errorCounts.delete(errorCounts.keys().next().value);
    }
    errorCounts.set(key, count);
    if (count <= SAMPLE_THRESHOLD || count % SAMPLE_EVERY === 0) {
      console.error(formatLog('error', message, {
        ...meta,
        occurrence: count,
        suppressed: count > SAMPLE_THRESHOLD
          ? (count - 1) - SAMPLE_THRESHOLD - Math.floor((count - 1 - SAMPLE_THRESHOLD) / SAMPLE_EVERY)
          : 0,
      }));
    }
  },

  _resetLogSampling: () => {
    errorCounts.clear();
  }
};

module.exports = logger;