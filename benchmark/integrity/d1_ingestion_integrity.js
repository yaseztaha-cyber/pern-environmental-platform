/**
 * Benchmark D1 — Ingestion integrity through the SERVED pipeline.
 *
 * Feeds REAL fetched public-reference data (GHCNh hourly observations,
 * NASA POWER daily analysis, Open-Meteo archived NWP) through the actual
 * normalization layer shipped in pern-backend (services/data-normalizer.js
 * + lib/units.js) and verifies:
 *   1. canonical units preserved (no silent relabeling),
 *   2. declared units honored; unsupported conversions travel with their
 *      original unit instead of being guessed,
 *   3. timestamps preserved as exact instants in ISO-8601,
 *   4. provenance stamped `external_observation` for every external row,
 *   5. missing measurements are DROPPED (absence), never zero-filled.
 *
 * Run: node benchmark/integrity/d1_ingestion_integrity.js
 * Writes: benchmark/integrity-results/d1_ingestion.json
 */
const fs = require('fs');
const path = require('path');

const { toCanonical, convertValue } = require('../../pern-backend/lib/units');
const { normalizeReading, toDBRow } = require('../../pern-backend/services/data-normalizer');

const ROOT = path.resolve(__dirname, '..', '..'); // workspace root (only used for labeling)
const CACHE = path.join(__dirname, '..', 'bench-data', 'cache');
const OUT = path.join(__dirname, '..', 'integrity-results');

const results = {
  track: 'D1-ingestion-integrity',
  backend_src: ['pern-backend/lib/units.js', 'pern-backend/services/data-normalizer.js'],
  data_sources: {
    ghcnh: 'benchmark/bench-data/cache/ghcnh_EGI0000HECP_2026.psv (real fetched rows)',
    power: 'benchmark/bench-data/cache/power_truth_daily.csv (real fetched rows)',
    nwp: 'benchmark/bench-data/cache/nwp_prevruns_daily.csv (real archived ECMWF IFS)',
  },
  checks: [],
};

function check(name, pass, detail) {
  results.checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${detail}`);
}

// ── 1. Real GHCNh rows through the served normalizer ──────────────────────
const psvPath = path.join(CACHE, 'ghcnh_EGI0000HECP_2026.psv');
const psvLines = fs.readFileSync(psvPath, 'utf8').split(/\r?\n/).filter((l) => l.trim());
const psvRows = psvLines.slice(1)
  .map((l) => l.split('|').map((v) => v.trim())); // DATE=idx2 temp=idx11 quality=idx13 (trim CR ends)
const validRows = psvRows.filter(
  (p) => /T\d\d:00:00$/.test(p[2]) && ['0', '1'].includes(p[13]) && p[11] !== '' && p[11] != null);
check('D1.0 real ghcnh sample rows available (date=idx2, temperature=idx11, quality=idx13)',
  validRows.length >= 4,
  `${validRows.length}/${psvRows.length} valid hourly rows across ${path.basename(psvPath)}; note: hecp publishes ~06-22 UTC only, no UTC-midnight rows exist`);

for (let i = 0; i < Math.min(3, validRows.length); i++) {
  const p = validRows[i];
  const raw = { DATE: p[2], temperature: p[11], temperature_quality_code: p[13] };
  const dLocal = p[2];
  const out = toDBRow(normalizeReading({
    source_type: 'ghcnh',
    source_id: 'EGI0000HECP',
    latitude: 30.0492, longitude: 31.8407,
    timestamp: `${dLocal.slice(0, 16)}Z`,
    parameters: { temperature: { value: Number(p[11]), unit: 'C' } },
    raw_response: raw,
    source_quality: 1.0,
  }), 'virtual-ghcnh-1');
  const t = out.parameters.temperature;
  check(`D1.1 ghcnh declared-unit temperature preserved verbatim (${dLocal})`,
    t.value === Number(p[11]) && t.unit === 'C' && t.unit_source === undefined,
    `raw=${p[11]} -> value=${t.value} unit=${t.unit}`);
  check(`D1.2 ghcnh timestamp preserved as ISO instant (${dLocal})`,
    out.timestamp === new Date(`${dLocal.slice(0, 16)}Z`).toISOString(),
    `in=${dLocal.slice(0, 16)}Z out=${out.timestamp}`);
  check(`D1.3 ghcnh provenance stamped external_observation (${dLocal})`,
    out.provenance === 'external_observation', `provenance=${out.provenance}`);
  check(`D1.4 ghcnh raw_response round-tripped verbatim (${dLocal})`,
    out.rawResponse.DATE === raw.DATE && out.rawResponse.temperature === raw.temperature,
    `raw.DATE=${out.rawResponse.DATE}`);
}

{
  const p = validRows[0];
  const out = toDBRow(normalizeReading({
    source_type: 'ghcnh', source_id: 'EGI0000HECP', latitude: 30.0492, longitude: 31.8407,
    timestamp: `${p[2].slice(0, 16)}Z`,
    parameters: { temperature: { value: Number(p[11]), unit: 'C' } },
    source_quality: 1.0,
  }), 'virtual-ghcnh-1');
  check('D1.5 ghcnh db-row source fields preserved',
    out.sourceType === 'ghcnh' && out.sourceId === 'EGI0000HECP' &&
      out.virtualSensorId === 'virtual-ghcnh-1' && out.dataQuality === 1.0,
    `sourceType=${out.sourceType} sourceId=${out.sourceId}`);
}

// ── 2. Real POWER rows, bare-number (assumed-unit) path ───────────────────
{
  const lines = fs.readFileSync(path.join(CACHE, 'power_truth_daily.csv'), 'utf8').split(/\r?\n/);
  const hdr = lines[0].split(',');
  const rec = Object.fromEntries(hdr.map((h, i) => [h, lines[1].split(',')[i]]));
  const reading = normalizeReading({
    source_type: 'nasa_power',
    source_id: 'POWER_point_30.0_30.5',
    latitude: Number(rec.latitude), longitude: Number(rec.longitude),
    timestamp: `${rec.date}T00:00:00Z`,
    parameters: { temperature: Number(rec.t2m), tmp_max: Number(rec.t2m_max), tmp_min: Number(rec.t2m_min) },
    raw_response: rec,
    source_quality: 0.9,
  });
  const t = reading.parameters.temperature;
  check('D1.6 power bare temperature -> assumed canonical C, value unchanged',
    t.value === Number(rec.t2m) && t.unit === 'C' && t.unit_source === 'assumed',
    `t2m=${rec.t2m} -> value=${t.value} unit=${t.unit} source=${t.unit_source}`);
  check('D1.7 power temperature instant preserved',
    reading.timestamp === `${rec.date}T00:00:00.000Z`, `date=${rec.date} out=${reading.timestamp}`);
}

// Alias contract: parameter KEYS are never renamed (documented in lib/units.js);
// aliases participate in unit resolution only.
{
  const { normalize } = require('../../pern-backend/services/data-normalizer');
  const params = normalize({ tmp: { value: 21.5, unit: 'C' } });
  check('D1.8 alias key tmp kept verbatim (keys are never renamed) with canonical unit C',
    params.tmp && params.tmp.value === 21.5 && params.tmp.unit === 'C',
    JSON.stringify(params));
}
// SKIP_KEYS honored (latitude/longitude never leak into parameters)
{
  const { normalize } = require('../../pern-backend/services/data-normalizer');
  const params = normalize({ latitude: 30, longitude: 31.84, temperature: 25, timestamp: 'x', source_id: 'y' });
  check('D1.9 SKIP-keys (lat/lng/timestamp/source_id) never enter parameters',
    params.latitude === undefined && params.longitude === undefined &&
      params.timestamp === undefined && params.source_id === undefined &&
      params.temperature.value === 25,
    JSON.stringify(params));
}

// ── 3. Unit traps: unsupported conversions must never be guessed ──────────
{
  const f = toCanonical('temperature', 86.0, 'F');
  check('D1.10 declared Fahrenheit travels UNCONVERTED (no silent F->C guess)',
    f.value === 86.0 && f.unit === 'F' && f.source_unit === 'F',
    `value=${f.value} unit=${f.unit} source=${f.unit_source}`);

  const bad = toCanonical('temperature', 30.0, 'furlongs per fortnight');
  check('D1.11 unrecognized unit kept verbatim, never matched to a known unit',
    bad.value === 30.0 && bad.source_unit === 'furlongs per fortnight',
    `unit=${bad.unit}`);

  const kmh = convertValue(10, 'km/h', 'm/s', 'wind');
  const kmhTarget = 10 / 3.6;
  check('D1.12 validated wind conversion exact (10 km/h = m/s)',
    kmh !== null && Math.abs(kmh - kmhTarget) < 1e-12,
    `10 km/h -> ${kmh.toFixed(6)} m/s (target ${kmhTarget.toFixed(6)})`);

  const gas = toCanonical('no2', 100, 'ug/m3');
  const gasExpected = (100 * 24.45) / 46.0055;
  check('D1.13 validated gas conversion at 25C molar volume',
    gas.unit === 'ppb' && Math.abs(gas.value - gasExpected) < 1e-9,
    `100 ug/m3 no2 -> ${gas.value.toFixed(4)} ppb (target ${gasExpected.toFixed(4)})`);
}

// ── 4. Real archived NWP rows: gaps are DROPPED (absence), not zero-filled ─
{
  const lines = fs.readFileSync(path.join(CACHE, 'nwp_prevruns_daily.csv'), 'utf8').split(/\r?\n/);
  const gapRow = lines[1].split(','); // 2024-02-03 grid day precedes d1/d7 archive start
  const reading = normalizeReading({
    source_type: 'openmeteo_prevruns',
    source_id: gapRow[2],
    latitude: Number(gapRow[0]), longitude: Number(gapRow[1]),
    timestamp: `${gapRow[3]}T00:00:00Z`,
    parameters: {
      temperature: Number(gapRow[4]),
      nwp_h1: gapRow[5] === '' ? null : Number(gapRow[5]),
      nwp_h7: gapRow[6] === '' ? null : Number(gapRow[6]),
    },
    raw_response: gapRow,
    source_quality: 0.8,
  });
  const absent = !('nwp_h1' in reading.parameters) && !('nwp_h7' in reading.parameters);
  const h1o = reading.parameters.nwp_h1;
  const h7o = reading.parameters.nwp_h7;
  const temperature = reading.parameters.temperature;
  const expected2dp = Math.round(Number(gapRow[4]) * 100) / 100; // normalizer rounds to 2dp by design
  check('D1.14 archived-NWP gap day drops missing horizons (absence, never zero-fill)',
    absent && temperature.value === expected2dp && temperature.unit === 'C',
    `date=${gapRow[3]} t=${temperature.value} (2dp of ${gapRow[4]}) nwp_h1=${undefined} nwp_h7=${undefined}`);
  check('D1.15 absent horizons do not fabricate keys',
    h1o === undefined && h7o === undefined,
    `keys=${Object.keys(reading.parameters).join(',')}`);
}

fs.mkdirSync(OUT, { recursive: true });
results.passed = results.checks.every((c) => c.pass);
fs.writeFileSync(path.join(OUT, 'd1_ingestion.json'), JSON.stringify(results, null, 2));
console.log(`\nD1 result: ${results.passed ? 'ALL PASS' : 'FAILURES PRESENT'} (${results.checks.length} checks)`);
process.exit(results.passed ? 0 : 1);
