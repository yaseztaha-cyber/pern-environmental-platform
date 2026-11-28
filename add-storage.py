p = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5\pern-backend\routes\agriculture.js"
s = open(p).read()

# Replace the process endpoint to save TIFF to disk and persist file path
old = """    const result = await sh.processNDVI(fieldResult.rows[0].boundary_geojson, startDate, endDate, 0, 0);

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
    });"""

new = """    const result = await sh.processNDVI(fieldResult.rows[0].boundary_geojson, startDate, endDate, 0, 0);

    // Persist the TIFF to disk (idempotent: skip if already stored)
    const fs = require('fs');
    const path = require('path');
    const crypto = require('crypto');
    const storageDir = path.join(__dirname, '..', 'storage', 'satellite');
    if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir, { recursive: true });

    const productId = `sat-${fieldId}-${acquisitionId}`;
    const filePath = path.join(storageDir, productId + '.tif');

    // Check if already stored (idempotent)
    const existing = await pool.query('SELECT id, storage_path FROM agri_field_index_observations WHERE id = $1', [productId]);
    let alreadyStored = existing.rows.length > 0 && existing.rows[0].storage_path;

    if (!alreadyStored && result.status === 'COMPLETED') {
      fs.writeFileSync(filePath, result.data);
    }

    // Store field index observation with storage reference
    if (result.status === 'COMPLETED' && result.stats) {
      const stats = result.stats;
      try {
        await pool.query(
          `INSERT INTO agri_field_index_observations (id, field_id, acquisition_id, index_type, mean_value, median_value, min_value, max_value, std_value, valid_pixel_pct, cloud_pixel_pct, calculation_method, spatial_resolution_m, observed_at, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           ON CONFLICT (field_id, acquisition_id, index_type) DO UPDATE SET
             mean_value = EXCLUDED.mean_value, median_value = EXCLUDED.median_value, min_value = EXCLUDED.min_value,
             max_value = EXCLUDED.max_value, std_value = EXCLUDED.std_value, valid_pixel_pct = EXCLUDED.valid_pixel_pct,
             cloud_pixel_pct = EXCLUDED.cloud_pixel_pct, calculation_method = EXCLUDED.calculation_method,
             metadata = EXCLUDED.metadata`,
          [productId, fieldId, acquisitionId, 'NDVI', stats.mean, stats.median, stats.min, stats.max, stats.std,
           stats.valid_fraction * 100, stats.cloud_excluded_fraction * 100,
           'Sentinel-2 L2A B04/B08, SCL-masked, UTM 32636 10m', 10, new Date(),
           JSON.stringify({ storage_path: filePath, stats_vegetation: stats, stats_clear_land: result.stats_clear_land, categories: result.categories, coverage: result.coverage, processing: result.processing, radiometry: result.radiometry, scl_policy: result.scl_policy })]
        );
      } catch (e) { logger.warn('[Agri] Failed to store NDVI observation', { error: e.message }); }
    }

    // Return result without raw TIFF data (use retrieval endpoint)
    const { data, ...resultWithoutData } = result;
    res.json({
      field: fieldResult.rows[0].name,
      fieldId,
      acquisitionId,
      productId,
      storagePath: alreadyStored ? 'existing' : 'stored',
      ...resultWithoutData,
    });"""

assert old in s
s = s.replace(old, new)

# Add TIFF retrieval endpoint
anchor = "// Helper: calculate bounding box from GeoJSON polygon"
retrieval = """// Retrieve stored satellite product TIFF
router.get('/satellite/products/:productId', async (req, res) => {
  const fs = require('fs');
  const path = require('path');
  const productId = req.params.productId;
  const filePath = path.join(__dirname, '..', 'storage', 'satellite', productId + '.tif');
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Product not found' });
  }
  res.set('Content-Type', 'image/tiff');
  res.sendFile(filePath);
});

// Helper: calculate bounding box from GeoJSON polygon"""

assert anchor in s
s = s.replace(anchor, retrieval, 1)

open(p, "w").write(s)
print("agriculture.js updated with persistent storage")
