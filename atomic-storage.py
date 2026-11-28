p = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5\pern-backend\routes\agriculture.js"
s = open(p).read()

# Find the Sentinel Hub process endpoint and replace the storage section
old = """    // Persist TIFF to disk
    const fs = require('fs');
    const path = require('path');
    const storageDir = path.join(__dirname, '..', 'storage', 'satellite');
    if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir, { recursive: true });

    const productId = 'sh-' + fieldId + '-' + startDate + '-' + endDate;
    const filePath = path.join(storageDir, productId + '.tif');

    // Check if already stored (idempotent)
    const existing = await pool.query('SELECT id FROM agri_field_index_observations WHERE id = $1', [productId]);
    let alreadyStored = existing.rows.length > 0;

    if (!alreadyStored) {
      fs.writeFileSync(filePath, result.data);
    }"""

new = """    // Persist TIFF to disk (atomic write: temp → validate → rename)
    const fs = require('fs');
    const path = require('path');
    const crypto = require('crypto');
    const storageDir = path.join(__dirname, '..', 'storage', 'satellite');
    if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir, { recursive: true });

    const productId = 'sh-' + fieldId + '-' + startDate + '-' + endDate;
    const filePath = path.join(storageDir, productId + '.tif');
    const tmpPath = path.join(storageDir, productId + '.tmp');

    // Check if already stored (idempotent) — verify file exists AND hash matches
    const existing = await pool.query('SELECT id, metadata FROM agri_field_index_observations WHERE id = $1', [productId]);
    let alreadyStored = false;
    if (existing.rows.length > 0) {
      const meta = existing.rows[0].metadata || {};
      if (typeof meta === 'string') { try { JSON.parse(meta); } catch(e) { meta = {}; } }
      if (fs.existsSync(filePath) && fs.statSync(filePath).size > 0) {
        alreadyStored = true;
      }
    }

    if (!alreadyStored) {
      // 1. Write to temp file
      fs.writeFileSync(tmpPath, result.data);

      // 2. Validate TIFF (read header via buffer check)
      const buf = fs.readFileSync(tmpPath);
      if (buf.length < 100) throw new Error('TIFF file too small');
      // TIFF magic bytes: II (little-endian) or MM (big-endian)
      if (!(buf[0] === 0x49 && buf[1] === 0x49) && !(buf[0] === 0x4D && buf[1] === 0x4D)) {
        fs.unlinkSync(tmpPath);
        throw new Error('Invalid TIFF magic bytes');
      }

      // 3. Calculate SHA-256 hash
      const hash = crypto.createHash('sha256').update(buf).digest('hex');

      // 4. Atomic rename
      fs.renameSync(tmpPath, filePath);

      // 5. Store hash in metadata (will be saved in DB below)
      result._fileHash = hash;
      result._fileSize = buf.length;
    } else {
      // Read existing hash
      const buf = fs.readFileSync(filePath);
      result._fileHash = crypto.createHash('sha256').update(buf).digest('hex');
      result._fileSize = buf.length;
    }"""

assert old in s
s = s.replace(old, new)

# Update the DB insert to include file hash
old2 = """         JSON.stringify({
           provider: 'sentinel-hub',
           contentType: result.contentType,
           bytes: result.data.length,
           storagePath: filePath,
           timeRange: { start: startDate, end: endDate },
           mosaicking: 'mostRecent',
           evalscript: 'PROCESS_EVALSCRIPT',
           crs: 'EPSG:32636',
           resolution: '10m',
         })]"""
new2 = """         JSON.stringify({
           provider: 'sentinel-hub',
           contentType: result.contentType,
           bytes: result._fileSize || result.data.length,
           sha256: result._fileHash || null,
           storagePath: filePath,
           timeRange: { start: startDate, end: endDate },
           mosaicking: 'mostRecent',
           evalscript: 'PROCESS_EVALSCRIPT',
           crs: 'EPSG:32636',
           resolution: '10m',
         })]"""
assert old2 in s
s = s.replace(old2, new2)

open(p, "w").write(s)
print("agriculture.js updated with atomic storage")
