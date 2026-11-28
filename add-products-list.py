p = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5\pern-backend\routes\agriculture.js"
s = open(p).read()

# Add products list endpoint before the helper
anchor = "// Helper: calculate bounding box from GeoJSON polygon"
new = """// List stored satellite products for a field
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

// Helper: calculate bounding box from GeoJSON polygon"""

assert anchor in s
s = s.replace(anchor, new, 1)

open(p, "w").write(s)
print("agriculture.js updated with products list endpoint")
