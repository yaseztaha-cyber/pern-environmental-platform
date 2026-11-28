require('dotenv').config({ path: './.env' });
const sh = require('./services/sentinelhub-client');
(async () => {
  const field = { type: 'Polygon', coordinates: [[[31.0,30.0],[31.1,30.0],[31.1,30.1],[31.0,30.1],[31.0,30.0]]] };
  try {
    const stats = await sh.statisticalNDVI(field, '2024-12-01', '2024-12-31');
    console.log('STATS_OK:', JSON.stringify(stats).slice(0, 800));
  } catch (e) {
    console.log('STATS_FAIL:', e.message.slice(0, 400));
  }
  process.exit(0);
})();
