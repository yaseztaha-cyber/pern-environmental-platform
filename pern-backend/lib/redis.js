const logger = require('../utils/logger');

let redis = null;
let available = false;

function connect() {
  try {
    const IORedis = require('ioredis');
    const url = process.env.REDIS_URL || 'redis://localhost:6379';
    redis = new IORedis(url, {
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        if (times > 3) return null;
        return Math.min(times * 200, 2000);
      },
      lazyConnect: true,
      enableOfflineQueue: false,
    });

    redis.on('connect', () => {
      available = true;
      logger.info('[Redis] Connected');
    });

    redis.on('error', (err) => {
      if (available) {
        logger.warn('[Redis] Connection lost — falling back to in-memory', { error: err.message });
      }
      available = false;
    });

    redis.on('close', () => {
      available = false;
    });

    redis.connect().catch((err) => {
      logger.warn('[Redis] Unavailable — using in-memory fallback', { error: err.message });
      available = false;
    });
  } catch (err) {
    logger.warn('[Redis] Module load failed — using in-memory fallback', { error: err.message });
    available = false;
  }
}

function getRedisClient() {
  return redis;
}

function isRedisAvailable() {
  return available && redis && redis.status === 'ready';
}

connect();

module.exports = { getRedisClient, isRedisAvailable };
