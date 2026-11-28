const { defineConfig } = require('vitest/config');

module.exports = defineConfig({
  test: {
    globals: true,
    include: ['__tests__/**/*.test.js'],
    environment: 'node',
    setupFiles: ['__tests__/setup.js'],
    // Some route modules attempt PostgreSQL/Redis connections at import time
    // (measured ~12.6s in test env when those services are absent). The default
    // 10s hook budget is too small for that one-time import; assertions keep
    // their normal 5s test timeout.
    hookTimeout: 30000,
  },
});