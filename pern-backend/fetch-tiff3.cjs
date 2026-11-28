require('dotenv').config({ path: './.env' });
const sh = require('./services/sentinelhub-client');
const fs = require('fs');
(async () => {
  const field = { type: 'Polygon', coordinates: [[[31.0,30.0],[31.1,30.0],[31.1,30.1],[31.0,30.1],[31.0,30.0]]] };
  try {
    const result = await sh.processNDVI(field, '2024-12-01', '2024-12-31', 0, 0);
    fs.writeFileSync('C:/Users/DELL/AppData/Local/Temp/opencode/ndvi_final.tif', result.data);
    console.log('SAVED: bytes=' + result.data.length + ' type=' + result.contentType);
  } catch (e) {
    console.log('FAIL:', e.message.slice(0, 300));
  }
  process.exit(0);
})();
