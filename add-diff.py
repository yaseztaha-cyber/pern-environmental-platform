p = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5\pern-backend\routes\agriculture.js"
s = open(p).read()

anchor = "// Helper: calculate bounding box from GeoJSON polygon"

new_endpoint = """// NDVI difference raster between two stored products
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

// Helper: calculate bounding box from GeoJSON polygon"""

assert anchor in s
s = s.replace(anchor, new_endpoint, 1)

open(p, "w").write(s)
print("agriculture.js updated with diff endpoint")
