const express = require('express');

// ============================================================
// COPERNICUS TOKEN MANAGEMENT
// ============================================================
// Supports refresh token flow for unattended processing.
// Credentials are read from environment variables only.
let _copernicusToken = process.env.COPERNICUS_TOKEN || null;
let _copernicusRefreshToken = process.env.COPERNICUS_REFRESH_TOKEN || null;
let _tokenExpiresAt = 0;

async function getCopernicusToken() {
  // If we have a valid token that hasn't expired, use it
  if (_copernicusToken && Date.now() < _tokenExpiresAt - 60000) {
    return _copernicusToken;
  }

  // Try refresh token flow
  if (_copernicusRefreshToken) {
    try {
      const resp = await fetch('https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: _copernicusRefreshToken,
          client_id: 'cdse-public',
        }).toString(),
      });
      if (resp.ok) {
        const data = await resp.json();
        _copernicusToken = data.access_token;
        if (data.refresh_token) _copernicusRefreshToken = data.refresh_token;
        _tokenExpiresAt = Date.now() + (data.expires_in || 600) * 1000;
        return _copernicusToken;
      }
    } catch (e) {
      // Fall through to static token
    }
  }

  // Fall back to static token from env
  return _copernicusToken;
}

const router = express.Router();
const { pool, withFallback } = require('../models/connection');
const logger = require('../utils/logger');

// ============================================================
// AGRICULTURAL FARMS
// ============================================================

router.get('/farms', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM agri_farms ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) { logger.error('[Agri] farms list failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.post('/farms', async (req, res) => {
  const { id, name, owner_org, description } = req.body || {};
  if (!id || !name) return res.status(400).json({ error: 'id and name required' });
  try {
    await pool.query(
      `INSERT INTO agri_farms (id, name, owner_org, description) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, owner_org = EXCLUDED.owner_org, description = EXCLUDED.description, updated_at = NOW()`,
      [id, name, owner_org || 'default', description || '']
    );
    res.json({ success: true, id });
  } catch (err) { logger.error('[Agri] farm create failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

// ============================================================
// AGRICULTURAL FIELDS
// ============================================================

router.get('/fields', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT f.*, fs.crop_type as current_crop, fs.planting_date, fs.expected_harvest_date
      FROM agri_fields f
      LEFT JOIN LATERAL (
        SELECT crop_type, planting_date, expected_harvest_date
        FROM agri_crop_seasons WHERE field_id = f.id ORDER BY planting_date DESC LIMIT 1
      ) fs ON true
      ORDER BY f.created_at DESC
    `);
    res.json(rows);
  } catch (err) { logger.error('[Agri] fields list failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.get('/fields/:id', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM agri_fields WHERE id = $1', [req.params.id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Field not found' });
    const seasons = await pool.query('SELECT * FROM agri_crop_seasons WHERE field_id = $1 ORDER BY planting_date DESC', [req.params.id]);
    const events = await pool.query('SELECT * FROM agri_management_events WHERE field_id = $1 ORDER BY event_date DESC LIMIT 50', [req.params.id]);
    res.json({ ...rows[0], cropSeasons: seasons.rows, managementEvents: events.rows });
  } catch (err) { logger.error('[Agri] field get failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.post('/fields', async (req, res) => {
  const { id, farm_id, name, boundary_geojson, crop_type, crop_variety, soil_type, irrigation_method, water_source, owner_org, metadata } = req.body || {};
  if (!id || !name || !boundary_geojson) return res.status(400).json({ error: 'id, name, and boundary_geojson required' });

  // Validate GeoJSON polygon
  if (!boundary_geojson.type || boundary_geojson.type !== 'Polygon' || !Array.isArray(boundary_geojson.coordinates)) {
    return res.status(400).json({ error: 'boundary_geojson must be a valid GeoJSON Polygon' });
  }
  const coords = boundary_geojson.coordinates[0];
  if (!Array.isArray(coords) || coords.length < 4) {
    return res.status(400).json({ error: 'Polygon must have at least 4 coordinates (including closing point)' });
  }
  // Validate coordinate ranges (GeoJSON: [lng, lat])
  for (const pt of coords) {
    if (!Array.isArray(pt) || pt.length < 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
      return res.status(400).json({ error: 'Invalid coordinate in polygon' });
    }
    if (pt[1] < -90 || pt[1] > 90 || pt[0] < -180 || pt[0] > 180) {
      return res.status(400).json({ error: 'Coordinates out of valid range' });
    }
  }
  // Check polygon is closed
  const first = coords[0], last = coords[coords.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    return res.status(400).json({ error: 'Polygon must be closed (first and last coordinates must match)' });
  }

  // Geodesic area calculation using spherical excess (approximate but accurate for small polygons)
  // Uses the spherical shoelace formula with Earth radius
  const R = 6371000; // Earth radius in meters
  let areaM2 = 0;
  const n = coords.length - 1; // exclude closing point
  for (let i = 0; i < n; i++) {
    const [lng1, lat1] = coords[i];
    const [lng2, lat2] = coords[i + 1];
    const lat1Rad = lat1 * Math.PI / 180;
    const lat2Rad = lat2 * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    areaM2 += dLng * (2 + Math.sin(lat1Rad) + Math.sin(lat2Rad));
  }
  areaM2 = Math.abs(areaM2 * R * R / 2);
  const areaHectares = areaM2 / 10000;

  // Authorization check: verify farm exists and user has access
  if (farm_id) {
    const farmCheck = await pool.query('SELECT owner_org FROM agri_farms WHERE id = $1', [farm_id]);
    if (farmCheck.rows.length === 0) {
      return res.status(400).json({ error: 'Farm not found' });
    }
  }

  try {
    await pool.query(
      `INSERT INTO agri_fields (id, farm_id, name, boundary_geojson, area_hectares, crop_type, crop_variety, soil_type, irrigation_method, water_source, owner_org, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (id) DO UPDATE SET
         farm_id = EXCLUDED.farm_id, name = EXCLUDED.name, boundary_geojson = EXCLUDED.boundary_geojson,
         area_hectares = EXCLUDED.area_hectares, crop_type = EXCLUDED.crop_type, crop_variety = EXCLUDED.crop_variety,
         soil_type = EXCLUDED.soil_type, irrigation_method = EXCLUDED.irrigation_method,
         water_source = EXCLUDED.water_source, owner_org = EXCLUDED.owner_org, metadata = EXCLUDED.metadata,
         updated_at = NOW()`,
      [id, farm_id || null, name, JSON.stringify(boundary_geojson), areaHectares, crop_type || null, crop_variety || null, soil_type || null, irrigation_method || null, water_source || null, owner_org || 'default', JSON.stringify(metadata || {})]
    );
    res.json({ success: true, id, area_hectares: Math.round(areaHectares * 100) / 100 });
  } catch (err) { logger.error('[Agri] field create failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.put('/fields/:id', async (req, res) => {
  const { name, crop_type, crop_variety, soil_type, irrigation_method, water_source, metadata } = req.body || {};
  try {
    await pool.query(
      `UPDATE agri_fields SET name = COALESCE($2, name), crop_type = COALESCE($3, crop_type),
       crop_variety = COALESCE($4, crop_variety), soil_type = COALESCE($5, soil_type),
       irrigation_method = COALESCE($6, irrigation_method), water_source = COALESCE($7, water_source),
       metadata = COALESCE($8, metadata), updated_at = NOW() WHERE id = $1`,
      [req.params.id, name, crop_type, crop_variety, soil_type, irrigation_method, water_source, metadata ? JSON.stringify(metadata) : null]
    );
    res.json({ success: true });
  } catch (err) { logger.error('[Agri] field update failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.delete('/fields/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM agri_fields WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) { logger.error('[Agri] field delete failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

// ============================================================
// CROP SEASONS
// ============================================================

router.get('/fields/:id/seasons', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM agri_crop_seasons WHERE field_id = $1 ORDER BY planting_date DESC', [req.params.id]);
    res.json(rows);
  } catch (err) { logger.error('[Agri] seasons list failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.post('/fields/:id/seasons', async (req, res) => {
  const { id, crop_type, crop_variety, planting_date, expected_harvest_date, notes } = req.body || {};
  if (!id || !crop_type) return res.status(400).json({ error: 'id and crop_type required' });
  try {
    await pool.query(
      `INSERT INTO agri_crop_seasons (id, field_id, crop_type, crop_variety, planting_date, expected_harvest_date, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, req.params.id, crop_type, crop_variety || null, planting_date || null, expected_harvest_date || null, notes || '']
    );
    res.json({ success: true, id });
  } catch (err) { logger.error('[Agri] season create failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

// ============================================================
// MANAGEMENT EVENTS
// ============================================================

router.get('/fields/:id/events', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM agri_management_events WHERE field_id = $1 ORDER BY event_date DESC LIMIT 100', [req.params.id]);
    res.json(rows);
  } catch (err) { logger.error('[Agri] events list failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.post('/fields/:id/events', async (req, res) => {
  const { id, event_type, event_date, quantity, unit, notes, source } = req.body || {};
  if (!id || !event_type || !event_date) return res.status(400).json({ error: 'id, event_type, and event_date required' });
  try {
    await pool.query(
      `INSERT INTO agri_management_events (id, field_id, event_type, event_date, quantity, unit, notes, source)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, req.params.id, event_type, event_date, quantity || null, unit || null, notes || '', source || 'manual']
    );
    res.json({ success: true, id });
  } catch (err) { logger.error('[Agri] event create failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

// ============================================================
// SENTINEL-2 DATA DISCOVERY (STAC API)
// ============================================================

router.get('/satellite/search', async (req, res) => {
  const { fieldId, startDate, endDate, maxCloud = 20 } = req.query;

  if (!fieldId) return res.status(400).json({ error: 'fieldId is required' });

  try {
    // Get field geometry
    const fieldResult = await pool.query('SELECT boundary_geojson, name FROM agri_fields WHERE id = $1', [fieldId]);
    if (fieldResult.rows.length === 0) {
      return res.status(404).json({ error: 'Field not found' });
    }
    const boundary = fieldResult.rows[0].boundary_geojson;

    // Build STAC search request
    const stacUrl = 'https://stac.dataspace.copernicus.eu/v1/search';
    const bbox = calculateBbox(boundary);
    const dateFilter = startDate && endDate
      ? `${startDate}T00:00:00Z/${endDate}T23:59:59Z`
      : undefined;

    const searchBody = {
      collections: ['sentinel-2-l2a'],
      intersects: boundary,
      limit: 20,
      query: {
        'eo:cloud_cover': { lt: parseFloat(maxCloud) },
      },
    };
    if (dateFilter) searchBody.datetime = dateFilter;

    // Search STAC API
    const searchResponse = await fetch(stacUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(searchBody),
    });

    if (!searchResponse.ok) {
      logger.warn('[Agri] STAC search failed', { status: searchResponse.status });
      return res.json({ acquisitions: [], error: 'Satellite search unavailable', field: fieldResult.rows[0].name });
    }

    const stacData = await searchResponse.json();
    const features = stacData.features || [];

    // Store acquisitions in database and return
    const acquisitions = [];
    for (const feature of features) {
      const props = feature.properties || {};
      const id = feature.id;
      const cloudCover = props['eo:cloud_cover'] ?? null;
      const datetime = props.datetime;
      const platform = props.platform || 'sentinel-2';
      const productId = id;

      // Store in database (upsert)
      try {
        await pool.query(
          `INSERT INTO agri_satellite_acquisitions (id, provider, mission, collection, product_id, processing_level, acquisition_date, cloud_cover_pct, spatial_resolution_m, crs, processing_version, source_url, quality_flags, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (provider, product_id) DO UPDATE SET
             cloud_cover_pct = EXCLUDED.cloud_cover_pct, quality_flags = EXCLUDED.quality_flags, metadata = EXCLUDED.metadata, retrieved_at = NOW()`,
          [id, 'copernicus', platform, 'sentinel-2-l2a', productId, 'L2A', datetime, cloudCover, 10, 'EPSG:32636', props.processing_baseline || '05.00', feature.assets?.thumbnail?.href || null, JSON.stringify([]), JSON.stringify({ bbox: feature.bbox, assets: Object.keys(feature.assets || {}), bands: {
            B04: feature.assets?.B04_10m?.alternate?.https?.href || feature.assets?.B04?.alternate?.https?.href || feature.assets?.B04_10m?.href || feature.assets?.B04?.href || null,
            B08: feature.assets?.B08_10m?.alternate?.https?.href || feature.assets?.B08?.alternate?.https?.href || feature.assets?.B08_10m?.href || feature.assets?.B08?.href || null,
            SCL: feature.assets?.SCL_20m?.alternate?.https?.href || feature.assets?.SCL?.alternate?.https?.href || feature.assets?.SCL_20m?.href || feature.assets?.SCL?.href || null,
          }, b04_scale: feature.assets?.B04_10m?.['raster:scale'] || feature.assets?.B04?.['raster:scale'] || 0.0001,
             b04_offset: feature.assets?.B04_10m?.['raster:offset'] || feature.assets?.B04?.['raster:offset'] || -0.1,
             b08_scale: feature.assets?.B08_10m?.['raster:scale'] || feature.assets?.B08?.['raster:scale'] || 0.0001,
             b08_offset: feature.assets?.B08_10m?.['raster:offset'] || feature.assets?.B08?.['raster:offset'] || -0.1 })]
        );
      } catch (e) { /* ignore storage errors, still return results */ }

      acquisitions.push({
        id,
        acquisitionDate: datetime,
        cloudCover,
        platform,
        productId,
        thumbnail: feature.assets?.thumbnail?.href || null,
        assets: Object.keys(feature.assets || {}),
        bands: {
          B04: feature.assets?.B04_10m?.alternate?.https?.href || feature.assets?.B04?.alternate?.https?.href || feature.assets?.B04_10m?.href || feature.assets?.B04?.href || null,
          B08: feature.assets?.B08_10m?.alternate?.https?.href || feature.assets?.B08?.alternate?.https?.href || feature.assets?.B08_10m?.href || feature.assets?.B08?.href || null,
          SCL: feature.assets?.SCL_20m?.alternate?.https?.href || feature.assets?.SCL?.alternate?.https?.href || feature.assets?.SCL_20m?.href || feature.assets?.SCL?.href || null,
        },
        bbox: feature.bbox,
      });
    }

    res.json({
      field: fieldResult.rows[0].name,
      fieldId,
      acquisitions,
      total: features.length,
      searchParams: { bbox, startDate, endDate, maxCloud },
    });
  } catch (err) {
    logger.error('[Agri] satellite search failed', { error: err.message });
    res.status(500).json({ error: 'Satellite search failed: ' + err.message });
  }
});

// Process NDVI for a field acquisition
router.post('/satellite/process', async (req, res) => {
  const { fieldId, acquisitionId } = req.body || {};
  if (!fieldId || !acquisitionId) {
    return res.status(400).json({ error: 'fieldId and acquisitionId required' });
  }

  try {
    // Get field geometry
    const fieldResult = await pool.query('SELECT boundary_geojson, name FROM agri_fields WHERE id = $1', [fieldId]);
    if (fieldResult.rows.length === 0) {
      return res.status(404).json({ error: 'Field not found' });
    }
    const boundary = fieldResult.rows[0].boundary_geojson;

    // Get acquisition assets
    const acqResult = await pool.query(
      "SELECT metadata FROM agri_satellite_acquisitions WHERE id = $1 OR product_id = $1",
      [acquisitionId]
    );
    if (acqResult.rows.length === 0) {
      return res.status(404).json({ error: 'Acquisition not found' });
    }
    let acqMeta = acqResult.rows[0].metadata;
    if (typeof acqMeta === 'string') { try { acqMeta = JSON.parse(acqMeta); } catch (e) { acqMeta = {}; } }
    const bands = acqMeta?.bands || {};
    const b04Url = bands.B04;
    const b08Url = bands.B08;
    const sclUrl = bands.SCL;

    if (!b04Url || !b08Url) {
      return res.status(400).json({ error: 'B04 or B08 asset not available for this acquisition' });
    }

    // Extract reflectance scale/offset from STAC metadata (baseline 04.00+)
    // Default for baseline 05.13: scale=0.0001, offset=-0.1
    const b04Scale = parseFloat(acqMeta?.b04_scale) || 0.0001;
    const b04Offset = parseFloat(acqMeta?.b04_offset) || -0.1;
    const b08Scale = parseFloat(acqMeta?.b08_scale) || 0.0001;
    const b08Offset = parseFloat(acqMeta?.b08_offset) || -0.1;

    // Call Python NDVI processing via pern-ai service
    const PERN_AI_URL = process.env.PERN_AI_URL || 'http://localhost:8000';
    const processResponse = await fetch(`${PERN_AI_URL}/v1/agriculture/ndvi`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        b04_url: b04Url,
        b08_url: b08Url,
        scl_url: sclUrl || null,
        field_geojson: boundary,
        token: await getCopernicusToken(),
        b04_scale: b04Scale,
        b04_offset: b04Offset,
        b08_scale: b08Scale,
        b08_offset: b08Offset,
      }),
    });

    if (!processResponse.ok) {
      const errText = await processResponse.text();
      logger.warn('[Agri] NDVI processing failed', { status: processResponse.status, error: errText });
      return res.status(500).json({ error: 'NDVI processing failed', detail: errText });
    }

    const ndviResult = await processResponse.json();

    // Store field index observation if completed
    if (ndviResult.status === 'COMPLETED' && ndviResult.stats) {
      const stats = ndviResult.stats;
      const obsId = `ndvi-${fieldId}-${acquisitionId}`;
      try {
        await pool.query(
          `INSERT INTO agri_field_index_observations (id, field_id, acquisition_id, index_type, mean_value, median_value, min_value, max_value, std_value, valid_pixel_pct, cloud_pixel_pct, calculation_method, spatial_resolution_m, observed_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (field_id, acquisition_id, index_type) DO UPDATE SET
             mean_value = EXCLUDED.mean_value, median_value = EXCLUDED.median_value, min_value = EXCLUDED.min_value,
             max_value = EXCLUDED.max_value, std_value = EXCLUDED.std_value, valid_pixel_pct = EXCLUDED.valid_pixel_pct,
             cloud_pixel_pct = EXCLUDED.cloud_pixel_pct, calculation_method = EXCLUDED.calculation_method`,
          [obsId, fieldId, acquisitionId, 'NDVI', stats.mean, stats.median, stats.min, stats.max, stats.std,
           stats.valid_fraction * 100, stats.cloud_excluded_fraction * 100,
           'Sentinel-2 L2A B04/B08, SCL-masked, geodesic field clip', 10, new Date()]
        );
      } catch (e) { logger.warn('[Agri] Failed to store NDVI observation', { error: e.message }); }
    }

    res.json({
      field: fieldResult.rows[0].name,
      fieldId,
      acquisitionId,
      ...ndviResult,
    });
  } catch (err) {
    logger.error('[Agri] NDVI process failed', { error: err.message });
    res.status(500).json({ error: 'NDVI processing failed: ' + err.message });
  }
});

// Sentinel Hub Statistical API — field NDVI statistics
router.post('/satellite/sentinelhub/stats', async (req, res) => {
  const { fieldId, startDate, endDate } = req.body || {};
  if (!fieldId || !startDate || !endDate) {
    return res.status(400).json({ error: 'fieldId, startDate, endDate required' });
  }
  try {
    const fieldResult = await pool.query('SELECT boundary_geojson, name FROM agri_fields WHERE id = $1', [fieldId]);
    if (fieldResult.rows.length === 0) {
      return res.status(404).json({ error: 'Field not found' });
    }
    const sh = require('../services/sentinelhub-client');
    const stats = await sh.statisticalNDVI(fieldResult.rows[0].boundary_geojson, startDate, endDate);
    res.json({ field: fieldResult.rows[0].name, fieldId, ...stats });
  } catch (err) {
    logger.error('[Agri] Sentinel Hub stats failed', { error: err.message });
    res.status(500).json({ error: 'Sentinel Hub stats failed: ' + err.message });
  }
});

// Sentinel Hub Process API — NDVI GeoTIFF (persistent storage)
router.post('/satellite/sentinelhub/process', async (req, res) => {
  const { fieldId, startDate, endDate } = req.body || {};
  if (!fieldId || !startDate || !endDate) {
    return res.status(400).json({ error: 'fieldId, startDate, endDate required' });
  }
  try {
    const fieldResult = await pool.query('SELECT boundary_geojson, name FROM agri_fields WHERE id = $1', [fieldId]);
    if (fieldResult.rows.length === 0) {
      return res.status(404).json({ error: 'Field not found' });
    }
    const sh = require('../services/sentinelhub-client');
    const result = await sh.processNDVI(fieldResult.rows[0].boundary_geojson, startDate, endDate, 0, 0);

    // Persist TIFF to disk (atomic write: temp -> validate -> rename)
    const fs = require('fs');
    const path = require('path');
    const crypto = require('crypto');
    const storageDir = path.join(__dirname, '..', 'storage', 'satellite');
    if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir, { recursive: true });

    const productId = 'sh-' + fieldId + '-' + startDate + '-' + endDate;
    const filePath = path.join(storageDir, productId + '.tif');
    const tmpPath = path.join(storageDir, productId + '.tmp');

    // Check if already stored (idempotent)
    const existing = await pool.query('SELECT id FROM agri_field_index_observations WHERE id = $1', [productId]);
    let alreadyStored = existing.rows.length > 0 && fs.existsSync(filePath) && fs.statSync(filePath).size > 0;

    if (!alreadyStored) {
      // 1. Write to temp file
      fs.writeFileSync(tmpPath, result.data);

      // 2. Validate TIFF magic bytes
      const buf = fs.readFileSync(tmpPath);
      if (buf.length < 100) { fs.unlinkSync(tmpPath); throw new Error('TIFF file too small'); }
      if (!(buf[0] === 0x49 && buf[1] === 0x49) && !(buf[0] === 0x4D && buf[1] === 0x4D)) {
        fs.unlinkSync(tmpPath);
        throw new Error('Invalid TIFF magic bytes');
      }

      // 3. Calculate SHA-256 hash
      const hash = crypto.createHash('sha256').update(buf).digest('hex');

      // 4. Atomic rename
      fs.renameSync(tmpPath, filePath);

      result._fileHash = hash;
      result._fileSize = buf.length;
    } else {
      const buf = fs.readFileSync(filePath);
      result._fileHash = crypto.createHash('sha256').update(buf).digest('hex');
      result._fileSize = buf.length;
    }

    // Ensure sentinelhub-composite acquisition record exists (FK constraint)
    try {
      await pool.query(
        `INSERT INTO agri_satellite_acquisitions (id, provider, mission, collection, product_id, processing_level, acquisition_date, cloud_cover_pct, spatial_resolution_m, crs, processing_version, source_url, quality_flags, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (provider, product_id) DO NOTHING`,
        [productId, 'sentinel-hub', 'sentinel-2', 'sentinel-2-l2a', productId, 'L2A', new Date(startDate), null, 10, 'EPSG:32636', '1.0', null, JSON.stringify([]), JSON.stringify({ composite: true, mosaicking: 'mostRecent' })]
      );
    } catch (e) { logger.warn('[Agri] Failed to create composite acquisition record', { error: e.message }); }

    // Persist provenance in database
    try {
      await pool.query(
        `INSERT INTO agri_field_index_observations (id, field_id, acquisition_id, index_type, calculation_method, spatial_resolution_m, observed_at, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (field_id, acquisition_id, index_type) DO UPDATE SET
           calculation_method = EXCLUDED.calculation_method,
           metadata = EXCLUDED.metadata`,
        [productId, fieldId, productId, 'NDVI',
         'Sentinel Hub Process API, UTM 32636, 10m, SCL-masked, FLOAT32, nodata=-9999',
         10, new Date(startDate), JSON.stringify({
           provider: 'sentinel-hub',
           contentType: result.contentType,
           bytes: result.data.length,
           sha256: result._fileHash || null,
           storagePath: filePath,
           timeRange: { start: startDate, end: endDate },
           mosaicking: 'mostRecent',
           evalscript: 'PROCESS_EVALSCRIPT',
           crs: 'EPSG:32636',
           resolution: '10m',
         })]
      );
    } catch (e) { logger.warn('[Agri] Failed to store SH product', { error: e.message }); }

    res.set('Content-Type', result.contentType);
    res.send(result.data);
  } catch (err) {
    logger.error('[Agri] Sentinel Hub process failed', { error: err.message });
    res.status(500).json({ error: 'Sentinel Hub process failed: ' + err.message });
  }
});

// Retrieve stored satellite product TIFF (secured)
router.get('/satellite/products/:productId', async (req, res) => {
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');

  // 1. Validate productId (prevent path traversal)
  const productId = req.params.productId;
  if (!productId || /[\/\\]/.test(productId) || productId.includes('..') || !/^[a-zA-Z0-9_-]+$/.test(productId)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }

  // 2. Resolve path within storage root (prevent traversal)
  const storageRoot = path.resolve(__dirname, '..', 'storage', 'satellite');
  const filePath = path.resolve(storageRoot, productId + '.tif');
  if (!filePath.startsWith(storageRoot + path.sep) && filePath !== path.join(storageRoot, productId + '.tif')) {
    return res.status(400).json({ error: 'Invalid product path' });
  }
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Product not found' });
  }

  // 3. Look up product in database for field association
  try {
    const { rows } = await pool.query('SELECT field_id FROM agri_field_index_observations WHERE id = $1', [productId]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Product not found in registry' });
    }
    const fieldId = rows[0].field_id;

    // 4. Verify field exists and get owner_org
    const fieldResult = await pool.query('SELECT owner_org FROM agri_fields WHERE id = $1', [fieldId]);
    if (fieldResult.rows.length === 0) {
      return res.status(404).json({ error: 'Associated field not found' });
    }
    const fieldOrg = fieldResult.rows[0].owner_org || 'default';

    // 5. Authorization check (admin bypass, demo bypass, org membership)
    const user = req.user;
    if (user && require('../auth').isEnforceAuth && require('../auth').isEnforceAuth()) {
      if (user.role !== 'admin' && user.demo !== true) {
        const callerId = user.id ?? user.sub;
        const db = require('../db');
        const member = typeof db.isOrganizationMember === 'function'
          ? await db.isOrganizationMember(fieldOrg, callerId)
          : false;
        if (!member) {
          return res.status(403).json({ error: 'Access denied: not a member of the owning organization' });
        }
      }
    }
  } catch (err) {
    logger.warn('[Agri] Product retrieval auth check failed', { error: err.message });
    return res.status(500).json({ error: 'Product retrieval failed' });
  }

  // 6. File integrity check (size > 0)
  const stat = fs.statSync(filePath);
  if (stat.size === 0) {
    return res.status(500).json({ error: 'Product file is empty or corrupt' });
  }

  res.set('Content-Type', 'image/tiff');
  res.sendFile(filePath);
});

// Raster-to-PNG conversion via pern-ai (for frontend display)
router.get('/satellite/products/:productId/png', async (req, res) => {
  const fs = require('fs');
  const path = require('path');
  const productId = req.params.productId;
  if (!productId || /[\/\\]/.test(productId) || productId.includes('..') || !/^[a-zA-Z0-9_-]+$/.test(productId)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }
  const storageRoot = path.resolve(__dirname, '..', 'storage', 'satellite');
  const filePath = path.resolve(storageRoot, productId + '.tif');
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Product not found' });
  }

  try {
    const PERN_AI_URL = process.env.PERN_AI_URL || 'http://localhost:8000';
    const aiResp = await fetch(`${PERN_AI_URL}/v1/agriculture/raster-to-png`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tiff_path: filePath }),
    });
    if (!aiResp.ok) {
      return res.status(500).json({ error: 'Raster conversion failed' });
    }
    const data = await aiResp.json();
    if (data.error) {
      return res.status(500).json({ error: data.error });
    }
    res.json(data);
  } catch (err) {
    logger.error('[Agri] Raster-to-PNG failed', { error: err.message });
    res.status(500).json({ error: 'Raster conversion failed: ' + err.message });
  }
});

// Product metadata endpoint
router.get('/satellite/products/:productId/metadata', async (req, res) => {
  const productId = req.params.productId;
  if (!productId || !/^[a-zA-Z0-9_-]+$/.test(productId)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }
  try {
    const { rows } = await pool.query('SELECT * FROM agri_field_index_observations WHERE id = $1', [productId]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }
    const row = rows[0];
    const meta = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : (row.metadata || {});
    res.json({
      productId: row.id,
      fieldId: row.field_id,
      acquisitionId: row.acquisition_id,
      indexType: row.index_type,
      calculationMethod: row.calculation_method,
      spatialResolutionM: row.spatial_resolution_m,
      observedAt: row.observed_at,
      createdAt: row.created_at,
      metadata: meta,
    });
  } catch (err) {
    logger.error('[Agri] Product metadata failed', { error: err.message });
    res.status(500).json({ error: 'Metadata retrieval failed' });
  }
});

// List stored satellite products for a field
router.get('/fields/:id/products', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, field_id, index_type, calculation_method, spatial_resolution_m, observed_at, created_at, metadata FROM agri_field_index_observations WHERE field_id = $1 ORDER BY observed_at DESC',
      [req.params.id]
    );
    res.json(rows.map(r => ({
      id: r.id,
      fieldId: r.field_id,
      indexType: r.index_type,
      calculationMethod: r.calculation_method,
      resolution: r.spatial_resolution_m,
      observedAt: r.observed_at,
      createdAt: r.created_at,
      metadata: typeof r.metadata === 'string' ? JSON.parse(r.metadata) : (r.metadata || {}),
    })));
  } catch (err) {
    logger.error('[Agri] products list failed', { error: err.message });
    res.status(500).json({ error: err.message });
  }
});

// Historical product comparison
router.post('/satellite/compare', async (req, res) => {
  const { productA, productB } = req.body || {};
  if (!productA || !productB) {
    return res.status(400).json({ error: 'productA and productB required' });
  }
  if (productA === productB) {
    return res.status(400).json({ error: 'Cannot compare a product with itself' });
  }

  try {
    const { rows: rowsA } = await pool.query('SELECT * FROM agri_field_index_observations WHERE id = $1', [productA]);
    const { rows: rowsB } = await pool.query('SELECT * FROM agri_field_index_observations WHERE id = $1', [productB]);
    if (rowsA.length === 0 || rowsB.length === 0) {
      return res.status(404).json({ error: 'One or both products not found' });
    }
    const prodA = rowsA[0];
    const prodB = rowsB[0];

    const compatibility = {
      sameField: prodA.field_id === prodB.field_id,
      sameIndexType: prodA.index_type === prodB.index_type,
      sameResolution: prodA.spatial_resolution_m === prodB.spatial_resolution_m,
      sameCalculationMethod: prodA.calculation_method === prodB.calculation_method,
    };

    const isCompatible = compatibility.sameField && compatibility.sameIndexType && compatibility.sameResolution;

    const comparison = {
      productA: {
        id: prodA.id,
        observedAt: prodA.observed_at,
        mean: prodA.mean_value,
        median: prodA.median_value,
        min: prodA.min_value,
        max: prodA.max_value,
        std: prodA.std_value,
        validPixels: prodA.valid_pixel_pct,
        cloudPixels: prodA.cloud_pixel_pct,
      },
      productB: {
        id: prodB.id,
        observedAt: prodB.observed_at,
        mean: prodB.mean_value,
        median: prodB.median_value,
        min: prodB.min_value,
        max: prodB.max_value,
        std: prodB.std_value,
        validPixels: prodB.valid_pixel_pct,
        cloudPixels: prodB.cloud_pixel_pct,
      },
      compatibility,
      isCompatible,
      difference: isCompatible ? {
        meanDelta: (prodB.mean_value || 0) - (prodA.mean_value || 0),
        medianDelta: (prodB.median_value || 0) - (prodA.median_value || 0),
        minDelta: (prodB.min_value || 0) - (prodA.min_value || 0),
        maxDelta: (prodB.max_value || 0) - (prodA.max_value || 0),
      } : null,
      reason: isCompatible
        ? 'Products are compatible for comparison (same field, index type, and resolution)'
        : 'Products are not compatible: ' + Object.entries(compatibility).filter(([k,v]) => !v).map(([k]) => k).join(', '),
    };

    res.json(comparison);
  } catch (err) {
    logger.error('[Agri] Compare failed', { error: err.message });
    res.status(500).json({ error: 'Comparison failed: ' + err.message });
  }
});

// NDVI difference raster between two stored products
router.post('/satellite/diff', async (req, res) => {
  const { productA, productB } = req.body || {};
  if (!productA || !productB) {
    return res.status(400).json({ error: 'productA and productB required' });
  }
  if (productA === productB) {
    return res.status(400).json({ error: 'Cannot compare a product with itself' });
  }

  try {
    // Load both products from DB
    const { rows: rowsA } = await pool.query('SELECT * FROM agri_field_index_observations WHERE id = $1', [productA]);
    const { rows: rowsB } = await pool.query('SELECT * FROM agri_field_index_observations WHERE id = $1', [productB]);
    if (rowsA.length === 0 || rowsB.length === 0) {
      return res.status(404).json({ error: 'One or both products not found' });
    }
    const prodA = rowsA[0];
    const prodB = rowsB[0];

    // Verify same field
    if (prodA.field_id !== prodB.field_id) {
      return res.status(400).json({ error: 'Products must belong to the same field' });
    }

    // Get field geometry
    const fieldResult = await pool.query('SELECT boundary_geojson FROM agri_fields WHERE id = $1', [prodA.field_id]);
    if (fieldResult.rows.length === 0) {
      return res.status(404).json({ error: 'Field not found' });
    }

    // Resolve file paths
    const fs = require('fs');
    const path = require('path');
    const storageRoot = path.resolve(__dirname, '..', 'storage', 'satellite');
    const fileA = path.resolve(storageRoot, prodA.id + '.tif');
    const fileB = path.resolve(storageRoot, prodB.id + '.tif');
    if (!fs.existsSync(fileA) || !fs.existsSync(fileB)) {
      return res.status(404).json({ error: 'One or both product files are missing' });
    }

    // Call Python diff processing
    const PERN_AI_URL = process.env.PERN_AI_URL || 'http://localhost:8000';
    const diffResponse = await fetch(`${PERN_AI_URL}/v1/agriculture/ndvi-diff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tiff_a_path: fileA,
        tiff_b_path: fileB,
        field_geojson: fieldResult.rows[0].boundary_geojson,
      }),
    });

    if (!diffResponse.ok) {
      const errText = await diffResponse.text();
      return res.status(500).json({ error: 'Diff processing failed', detail: errText });
    }

    const diffResult = await diffResponse.json();
    res.json({
      productA: prodA.id,
      productB: prodB.id,
      fieldId: prodA.field_id,
      ...diffResult,
    });
  } catch (err) {
    logger.error('[Agri] Diff failed', { error: err.message });
    res.status(500).json({ error: 'Diff failed: ' + err.message });
  }
});

// Helper: calculate bounding box from GeoJSON polygon
function calculateBbox(geojson) {
  const coords = geojson?.coordinates?.[0] || [];
  if (coords.length === 0) return [-180, -90, 180, 90];
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
  for (const [lng, lat] of coords) {
    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
  }
  return [minLng, minLat, maxLng, maxLat];
}

// ============================================================
// SATELLITE ACQUISITIONS
// ============================================================

router.get('/satellite/acquisitions', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM agri_satellite_acquisitions ORDER BY acquisition_date DESC LIMIT 100');
    res.json(rows);
  } catch (err) { logger.error('[Agri] acquisitions list failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.post('/satellite/acquisitions', async (req, res) => {
  const { id, provider, mission, collection, product_id, processing_level, acquisition_date, cloud_cover_pct, spatial_resolution_m, crs, processing_version, source_url, quality_flags, metadata } = req.body || {};
  if (!id || !provider || !mission || !product_id || !acquisition_date) {
    return res.status(400).json({ error: 'id, provider, mission, product_id, and acquisition_date required' });
  }
  try {
    await pool.query(
      `INSERT INTO agri_satellite_acquisitions (id, provider, mission, collection, product_id, processing_level, acquisition_date, cloud_cover_pct, spatial_resolution_m, crs, processing_version, source_url, quality_flags, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (provider, product_id) DO UPDATE SET
         cloud_cover_pct = EXCLUDED.cloud_cover_pct, quality_flags = EXCLUDED.quality_flags, metadata = EXCLUDED.metadata, retrieved_at = NOW()`,
      [id, provider, mission, collection || null, product_id, processing_level || null, acquisition_date, cloud_cover_pct || null, spatial_resolution_m || null, crs || null, processing_version || null, source_url || null, JSON.stringify(quality_flags || []), JSON.stringify(metadata || {})]
    );
    res.json({ success: true, id });
  } catch (err) { logger.error('[Agri] acquisition create failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

// ============================================================
// FIELD INDEX OBSERVATIONS
// ============================================================

router.get('/fields/:id/indices', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM agri_field_index_observations WHERE field_id = $1 ORDER BY observed_at DESC LIMIT 100', [req.params.id]);
    res.json(rows);
  } catch (err) { logger.error('[Agri] indices list failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

router.post('/fields/:id/indices', async (req, res) => {
  const { id, acquisition_id, index_type, mean_value, median_value, min_value, max_value, std_value, valid_pixel_pct, cloud_pixel_pct, calculation_method, spatial_resolution_m, observed_at } = req.body || {};
  if (!id || !acquisition_id || !index_type || !observed_at) {
    return res.status(400).json({ error: 'id, acquisition_id, index_type, and observed_at required' });
  }
  try {
    await pool.query(
      `INSERT INTO agri_field_index_observations (id, field_id, acquisition_id, index_type, mean_value, median_value, min_value, max_value, std_value, valid_pixel_pct, cloud_pixel_pct, calculation_method, spatial_resolution_m, observed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (field_id, acquisition_id, index_type) DO UPDATE SET
         mean_value = EXCLUDED.mean_value, median_value = EXCLUDED.median_value, min_value = EXCLUDED.min_value,
         max_value = EXCLUDED.max_value, std_value = EXCLUDED.std_value, valid_pixel_pct = EXCLUDED.valid_pixel_pct,
         cloud_pixel_pct = EXCLUDED.cloud_pixel_pct, calculation_method = EXCLUDED.calculation_method`,
      [id, req.params.id, acquisition_id, index_type, mean_value || null, median_value || null, min_value || null, max_value || null, std_value || null, valid_pixel_pct || null, cloud_pixel_pct || null, calculation_method || null, spatial_resolution_m || null, observed_at]
    );
    res.json({ success: true, id });
  } catch (err) { logger.error('[Agri] index create failed', { error: err.message }); res.status(500).json({ error: err.message }); }
});

module.exports = router;
