/**
 * Copernicus Sentinel Hub client (OAuth2 client_credentials).
 *
 * Provides:
 *  - getAccessToken(): cached access token, auto-refresh on expiry.
 *  - statisticalNDVI(): Statistical API request with an NDVI evalscript that
 *    applies the SCL quality policy (clouds/shadows/water/unclassified excluded).
 *  - processNDVI(): Process API request returning an actual NDVI GeoTIFF.
 *
 * Credentials are read from environment variables only:
 *   COPERNICUS_SH_CLIENT_ID
 *   COPERNICUS_SH_CLIENT_SECRET
 *
 * Tokens are never logged or returned to clients.
 */

const TOKEN_URL = 'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token';
const STATISTICS_URL = 'https://sh.dataspace.copernicus.eu/statistics/v1';
const PROCESS_URL = 'https://sh.dataspace.copernicus.eu/process/v1';

let _token = null;
let _tokenExpiresAt = 0;

/**
 * Acquire (or reuse) an OAuth access token via client_credentials.
 * Returns the token string. Throws if credentials are missing or the
 * token endpoint rejects the request.
 */
async function getAccessToken() {
  if (_token && Date.now() < _tokenExpiresAt - 60000) {
    return _token;
  }

  const clientId = process.env.COPERNICUS_SH_CLIENT_ID;
  const clientSecret = process.env.COPERNICUS_SH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('COPERNICUS_SH_CLIENT_ID / COPERNICUS_SH_CLIENT_SECRET not configured');
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  });

  const resp = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!resp.ok) {
    // Do not log the response body — it may contain sensitive detail.
    throw new Error(`Token endpoint returned ${resp.status}`);
  }

  const data = await resp.json();
  _token = data.access_token;
  _tokenExpiresAt = Date.now() + (data.expires_in || 3600) * 1000;
  return _token;
}

/**
 * NDVI evalscript with SCL quality policy.
 * Uses DN units + harmonization so Sentinel Hub applies the L2A radiometric
 * correction (baseline 04.00+: offset -0.1, scale 0.0001).
 *
 * SCL exclusions: 0 no-data, 1 defective, 2 cast shadow, 3 cloud shadow,
 * 8/9 clouds, 10 cirrus, 11 snow. Water (6) and unclassified (7) are also
 * excluded from vegetation NDVI.
 */
const NDVI_EVALSCRIPT = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B08", "SCL"], units: "DN" }],
    output: [
      { id: "ndvi", bands: 1, sampleType: "FLOAT32", nodataValue: -9999 },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(sample) {
  const scl = sample.SCL;
  if ([0,1,2,3,6,7,8,9,10,11].includes(scl)) {
    return { ndvi: [-9999], dataMask: [0] };
  }
  const red = sample.B04;
  const nir = sample.B08;
  const denom = nir + red;
  if (denom === 0) return { ndvi: [-9999], dataMask: [0] };
  return { ndvi: [(nir - red) / denom], dataMask: [1] };
}`;

// Process API requires evaluatePixel to return an ARRAY (one value per output band).
const PROCESS_EVALSCRIPT = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B08", "SCL"], units: "DN" }],
    output: [{ id: "ndvi", bands: 1, sampleType: "FLOAT32", nodataValue: -9999 }]
  };
}
function evaluatePixel(sample) {
  const scl = sample.SCL;
  if ([0,1,2,3,6,7,8,9,10,11].includes(scl)) {
    return [-9999];
  }
  const red = sample.B04;
  const nir = sample.B08;
  const denom = nir + red;
  if (denom === 0) return [-9999];
  return [(nir - red) / denom];
}`;

/**
 * Statistical API request for field-level NDVI statistics.
 *
 * @param {object} fieldGeojson  GeoJSON Polygon (WGS84)
 * @param {string} startDate     ISO date (YYYY-MM-DD)
 * @param {string} endDate       ISO date (YYYY-MM-DD)
 * @returns {Promise<object>}    Sentinel Hub statistics response
 */
async function statisticalNDVI(fieldGeojson, startDate, endDate) {
  const token = await getAccessToken();
  const timeRange = { from: `${startDate}T00:00:00Z`, to: `${endDate}T23:59:59Z` };

  // Transform field to UTM 32636 for meter-based resolution
  const utmGeojson = transformPolygonToUtm36N(fieldGeojson);

  const body = {
    input: {
      bounds: {
        geometry: utmGeojson,
        properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/32636' },
      },
      data: [
        {
          type: 'sentinel-2-l2a',
          dataFilter: { timeRange, mosaickingOrder: 'mostRecent', harmonizeValues: true },
        },
      ],
    },
    aggregation: {
      timeRange,
      aggregationInterval: { of: 'P1D' },
      evalscript: NDVI_EVALSCRIPT,
      resx: 10,
      resy: 10,
    },
  };

  const resp = await fetch(STATISTICS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Statistics API returned ${resp.status}: ${text.slice(0, 300)}`);
  }
  return resp.json();
}

/**
 * Process API request returning an actual NDVI GeoTIFF (base64 PNG/TIFF).
 *
 * @param {object} fieldGeojson  GeoJSON Polygon (WGS84)
 * @param {string} startDate     ISO date
 * @param {string} endDate       ISO date
 * @param {number} width         output width px
 * @param {number} height        output height px
 * @returns {Promise<{contentType:string, data:Buffer}>}
 */

// WGS84 to UTM Zone 36N (Nile Delta / Gharbia region)
function wgs84ToUtm36N(lat, lon) {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const k0 = 0.9996;
  const lon0 = 33 * Math.PI / 180;
  const E0 = 500000;
  const N0 = 0;
  const latRad = lat * Math.PI / 180;
  const lonRad = lon * Math.PI / 180;
  const e = Math.sqrt(2 * f - f * f);
  const e2 = e * e;
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  const N = a / Math.sqrt(1 - e2 * Math.sin(latRad) ** 2);
  const T = Math.tan(latRad) ** 2;
  const C = (e2 / (1 - e2)) * Math.cos(latRad) ** 2;
  const A = Math.cos(latRad) * (lonRad - lon0);
  const M = a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * latRad
    - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * latRad)
    + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * latRad)
    - (35 * e6 / 3072) * Math.sin(6 * latRad));
  const easting = E0 + k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * e2) * A ** 5 / 120);
  const northing = N0 + k0 * (M + N * Math.tan(latRad) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * e2) * A ** 6 / 720));
  return [easting, northing];
}

function transformPolygonToUtm36N(geojson) {
  const coords = geojson.coordinates[0];
  return {
    type: 'Polygon',
    coordinates: [coords.map(([lng, lat]) => {
      const [e, n] = wgs84ToUtm36N(lat, lng);
      return [e, n];
    })],
  };
}

async function processNDVI(fieldGeojson, startDate, endDate, width = 0, height = 0) {
  const token = await getAccessToken();
  const timeRange = { from: `${startDate}T00:00:00Z`, to: `${endDate}T23:59:59Z` };

  // Transform field polygon to UTM 32636 for 10m resolution
  const utmGeojson = transformPolygonToUtm36N(fieldGeojson);
  const utmCoords = utmGeojson.coordinates[0];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of utmCoords) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  // Calculate dimensions at 10m resolution
  const calcWidth = width > 0 ? width : Math.ceil((maxX - minX) / 10);
  const calcHeight = height > 0 ? height : Math.ceil((maxY - minY) / 10);
  // Ensure minimum 1 pixel and reasonable max
  const finalWidth = Math.max(1, Math.min(calcWidth, 2048));
  const finalHeight = Math.max(1, Math.min(calcHeight, 2048));

  const body = {
    input: {
      bounds: {
        geometry: utmGeojson,
        properties: { crs: 'http://www.opengis.net/def/crs/EPSG/0/32636' },
      },
      data: [
        {
          type: 'sentinel-2-l2a',
          dataFilter: { timeRange, mosaickingOrder: 'mostRecent', harmonizeValues: true },
        },
      ],
    },
    output: {
      width: finalWidth,
      height: finalHeight,
      responses: [{ identifier: 'ndvi', format: { type: 'image/tiff' } }],
    },
    evalscript: PROCESS_EVALSCRIPT,
  };

  const resp = await fetch(PROCESS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      Accept: 'image/tiff',
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Process API returned ${resp.status}: ${text.slice(0, 300)}`);
  }

  const contentType = resp.headers.get('content-type') || 'image/tiff';
  const buf = Buffer.from(await resp.arrayBuffer());
  return { contentType, data: buf };
}

module.exports = {
  getAccessToken,
  statisticalNDVI,
  processNDVI,
  NDVI_EVALSCRIPT,
};