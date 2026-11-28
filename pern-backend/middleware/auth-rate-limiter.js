const logger = require('../utils/logger');

const attempts = new Map();

function authRateLimiter(maxAttempts, windowMs) {
  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    
    if (!attempts.has(key)) {
      attempts.set(key, []);
    }
    
    const timestamps = attempts.get(key);
    // Remove expired entries
    while (timestamps.length > 0 && timestamps[0] < now - windowMs) {
      timestamps.shift();
    }
    
    if (timestamps.length >= maxAttempts) {
      const retryAfter = Math.ceil((timestamps[0] + windowMs - now) / 1000);
      res.setHeader('Retry-After', retryAfter);
      return res.status(429).json({
        success: false,
        error: { code: 'RATE_LIMITED', message: `Too many attempts. Try again in ${retryAfter}s.` }
      });
    }
    
    timestamps.push(now);
    next();
  };
}

// Cleanup stale entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, timestamps] of attempts) {
    while (timestamps.length > 0 && timestamps[0] < now - 3600000) timestamps.shift();
    if (timestamps.length === 0) attempts.delete(key);
  }
}, 300000);

module.exports = { authRateLimiter };
