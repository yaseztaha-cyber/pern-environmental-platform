require('dotenv').config({ path: './.env' });
const sh = require('./services/sentinelhub-client');
(async () => {
  const field = { type: 'Polygon', coordinates: [[[31.0,30.0],[31.1,30.0],[31.1,30.1],[31.0,30.1],[31.0,30.0]]] };
  try {
    const stats = await sh.statisticalNDVI(field, '2024-12-01', '2024-12-31');
    const data = stats.data || [];
    console.log('intervals:', data.length);
    for (const d of data.slice(0, 3)) {
      const s = d.outputs?.ndvi?.bands?.B0?.stats;
      console.log(d.interval.from, '->', d.interval.to, 'mean:', s?.mean, 'sampleCount:', s?.sampleCount, 'noData:', s?.noDataCount);
    }
  } catch (e) {
    console.log('FAIL:', e.message.slice(0, 400));
  }
  process.exit(0);
})();
