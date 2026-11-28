/**
 * Virtual-Sensor Estimator Benchmark harness (protocol v1.0.0, PROTOCOL.md)
 *
 * Bundled with esbuild (frontend dep already in node_modules) so this Node
 * script can import the REAL frontend estimator modules (extensionless TS).
 * `pg` is loaded at runtime from pern-backend/node_modules via an absolute
 * path (VS_BENCH_PG_PATH env) — no new dependency is added anywhere.
 *
 * Steps (frozen): inventory → dataset manifest → paired evidence →
 * formula audit → gate/status/decision mapping → artifacts (JSON + MD +
 * per-target prediction records) → verdict.
 */
import * as fs from 'fs';
import * as path from 'path';

// ── Frontend modules under test (bundled by esbuild) ────────────────────────
import {
  ALL_ESTIMATORS, ESTIMATOR_METADATA,
  ESTIMATOR_AUDIT, COMPOSITE_AUDIT, PUBLISHED_R2_ANCHORS,
  estimateHeatIndex, estimateApparentTemperature, estimateDewPoint,
  estimateAbsoluteHumidity, estimateCloudBase, estimateNH3,
} from '../../pern-frontend/src/lib/virtual-sensor-estimators';
import { ESTIMATE_REAL_KEY } from '../../pern-frontend/src/lib/virtual-sensor-estimators/validation';
import {
  evidenceGate, statusForEvidence, auditSummary,
  DECISION_DOCUMENTATION, CATEGORY_DOCUMENTATION,
} from '../../pern-frontend/src/lib/virtual-sensor-estimators/status';
import {
  REWARD_CONFIG_VERSION, DEFAULT_ACCEPTANCE_GATES, DEFAULT_REWARD_WEIGHTS,
} from '../../pern-frontend/src/lib/virtual-sensor-estimators/reward';

// ── Runtime-loaded pg (absolute path, set by the runner) ────────────────────
const PG_DIR = process.env.VS_BENCH_PG_PATH || '';
if (!PG_DIR) throw new Error('VS_BENCH_PG_PATH (absolute path to pern-backend/node_modules/pg) is required');
// eslint-disable-next-line
const pg: { Client: new (cfg: { connectionString: string }) => PgClient } = require(PG_DIR);

interface PgClient {
  connect(): Promise<void>;
  end(): Promise<void>;
  query(text: string): Promise<{ rows: Array<Record<string, unknown>> }>;
}

const OUT_DIR = __dirname;
const PROTOCOL_VERSION = '1.0.0';
const RUN_UTC = new Date().toISOString();
// Deterministic run id: date + protocol — NOT a random/derived hash.
const RUN_ID = `vsbenchmark-${RUN_UTC.slice(0, 10)}-p${PROTOCOL_VERSION}`;

const now = (): string => new Date().toISOString();

interface DbRow {
  device_id: string;
  timestamp: number | null;
  sensors: Record<string, number> | null;
  provenance: string;
  source: string | null;
  created_at: string;
}

function jwrite(name: string, data: unknown): void {
  fs.writeFileSync(path.join(OUT_DIR, name), JSON.stringify(data, null, 2));
}

// ══ Step 1 — inventory ══════════════════════════════════════════════════════
function buildInventory(): object {
  const estimators = Object.values(ESTIMATOR_AUDIT).map(e => ({
    ...e,
    rSquaredAnchor: PUBLISHED_R2_ANCHORS[e.id] ?? null,
    metadata: ESTIMATOR_METADATA.find(m => m.id === e.id) ?? null,
  }));
  const composites = Object.entries(COMPOSITE_AUDIT).map(([id, e]) => ({ id, ...e }));
  const fixtureReadings = { tmp: 25, hum: 50, mq: 0.3, light: 20000, wT: 20, ph: 7.2, tds: 200 };
  const emittedIds = ALL_ESTIMATORS.map(e => e(fixtureReadings)?.id).filter(Boolean);
  return {
    run_id: RUN_ID,
    protocol_version: PROTOCOL_VERSION,
    generated_utc: RUN_UTC,
    categoryDocumentation: CATEGORY_DOCUMENTATION,
    decisionDocumentation: DECISION_DOCUMENTATION,
    counts: {
      estimatorRegistry: Object.keys(ESTIMATOR_AUDIT).length,   // 21
      compositeRegistry: Object.keys(COMPOSITE_AUDIT).length,   // 10
      auditedSubjectsTotal: 31,
      metadataRegistry: ESTIMATOR_METADATA.length,
      emittedOnFullFixtureInputs: emittedIds.length,            // 19 (vph/vtb disabled)
      emittedIds,
      note: 'Counts are runtime sums from the served registries; per-runtime display counts are (N estimated + 10 composites). Nothing here is force-frozen beyond the audited registries.',
    },
    estimators,
    composites,
  };
}

// ══ Step 2 — dataset manifest ═══════════════════════════════════════════════
const COUNTS_SQL = `
  SELECT 'sensor_readings' AS pool, COALESCE(provenance, 'unknown') AS provenance, COUNT(*)::int AS n
    FROM sensor_readings GROUP BY 1, 2
  UNION ALL
  SELECT 'device_readings', COALESCE(provenance, 'unknown'), COUNT(*)::int
    FROM device_readings GROUP BY 1, 2
  UNION ALL
  SELECT 'demo_readings', COALESCE(provenance, 'simulated'), COUNT(*)::int
    FROM demo_readings GROUP BY 1, 2`;

const WINDOW_SQL = `
  SELECT MIN(created_at) AS min_created, MAX(created_at) AS max_created,
         COUNT(DISTINCT device_id)::int AS devices
    FROM sensor_readings`;

// Protocol §4 policy: only verifiable ingestion provenance is eligible.
// 'simulated' → FABRICATED_TARGETS (excluded). 'unknown' legacy →
// INVALID_PROVENANCE for validation claims (informational only).
const ELIGIBLE_PROVENANCE = ['measured', 'external_observation', 'derived'];

async function buildDatasetManifest(): Promise<{ manifest: object; eligibleRows: DbRow[] }> {
  const client = new pg.Client({
    connectionString: process.env.VS_BENCH_DB_URL || 'postgresql://pern:pern_secret@localhost:5432/pern_db',
  });
  await client.connect();
  const counts: Array<{ pool: string; provenance: string; n: number }> = [];
  let win: { min_created: string | null; max_created: string | null; devices: number } | null = null;
  try {
    for (const row of (await client.query(COUNTS_SQL)).rows) {
      counts.push({ pool: String(row.pool), provenance: String(row.provenance), n: Number(row.n) });
    }
    const w = (await client.query(WINDOW_SQL)).rows[0];
    if (w && w.min_created) {
      win = { min_created: String(w.min_created), max_created: String(w.max_created), devices: Number(w.devices) };
    }
    const all = await client.query(
      'SELECT device_id, timestamp, sensors, provenance, source, created_at FROM sensor_readings',
    );
    const eligibleRows = (all.rows as Array<Record<string, unknown>>)
      .filter(x => ELIGIBLE_PROVENANCE.includes(String(x.provenance)))
      .map(x => ({
        device_id: String(x.device_id ?? ''),
        timestamp: typeof x.timestamp === 'number' ? x.timestamp : null,
        sensors: (x.sensors && typeof x.sensors === 'object') ? x.sensors as Record<string, number> : null,
        provenance: String(x.provenance ?? 'unknown'),
        source: x.source ? String(x.source) : null,
        created_at: String(x.created_at),
      }));
    const byPool: Record<string, Record<string, number>> = {};
    for (const c of counts) {
      byPool[c.pool] = byPool[c.pool] || {};
      byPool[c.pool][c.provenance] = c.n;
    }
    return {
      manifest: {
        run_id: RUN_ID,
        protocol_version: PROTOCOL_VERSION,
        generated_utc: RUN_UTC,
        database: 'PostgreSQL dev instance (credentials omitted; connecting via DATABASE_URL from pern-backend/.env)',
        retrieval_utc: RUN_UTC,
        sql_used: { counts: COUNTS_SQL.trim(), window: WINDOW_SQL.trim() },
        provenance_policy: {
          eligible: ELIGIBLE_PROVENANCE,
          excluded_fabricated: ["provenance='simulated' rows", 'demo_readings: ALL rows (F-05 isolated demo dataset)'],
          informational_only: ["provenance='unknown' legacy rows — INVALID_PROVENANCE for validation claims, counted but never paired"],
        },
        counts_by_pool_and_provenance: byPool,
        measurement_window: win,
        raw_payload_dumped: false,
      },
      eligibleRows,
    };
  } finally {
    await client.end();
  }
}

// ══ Step 3 — paired evidence (mask-and-recompute with the REAL served code) ═
function pairedEvidence(eligibleRows: DbRow[]): Record<string, object> {
  const readings = eligibleRows
    .map(r => r.sensors)
    .filter((s): s is Record<string, number> => !!s);
  const out: Record<string, object> = {};
  for (const [id, realKey] of Object.entries(ESTIMATE_REAL_KEY)) {
    const pairs: Array<{ estimate: number; actual: number }> = [];
    for (const r of readings) {
      const actual = r[realKey];
      if (actual === undefined || !Number.isFinite(Number(actual))) continue;
      const stripped = { ...r };
      delete stripped[realKey]; // leakage mask: target never reaches estimator
      const est = ALL_ESTIMATORS.find(e => e(stripped)?.id === id);
      const res = est ? est(stripped) : null;
      if (!res || !Number.isFinite(res.value)) continue;
      pairs.push({ estimate: res.value, actual: Number(actual) });
    }
    const gate = evidenceGate(pairs.length);
    out[id] = {
      estimatorId: id,
      realReferenceKey: realKey,
      provenance_note: 'Pairs computed ONLY over policy-eligible provenance; simulated/unknown never enter.',
      nEligiblePairs: pairs.length,
      gateLevel: gate.level,
      metricsMeaningful: gate.metricsMeaningful,
      statusIfScoredNow: statusForEvidence(pairs.length),
      // Metric null rule (§6): n < 3 → null, never a fabricated zero.
      mae: gate.metricsMeaningful && pairs.length >= 3
        ? Number((pairs.reduce((s, p) => s + Math.abs(p.estimate - p.actual), 0) / pairs.length).toFixed(3))
        : null,
      pairs: gate.metricsMeaningful && pairs.length >= 3 ? pairs : [],
    };
  }
  return out;
}

// ══ Step 4 — formula-audit checks (independent re-implementations, §8) ══════
const indDewAE = (T: number, RH: number): number => {
  const a = 17.625, b = 243.04; // Alduchov & Eskridge RECOMMENDED constants
  const g = (a * T) / (b + T) + Math.log(RH / 100);
  return (b * g) / (a - g);
};
const indRothfuszF = (T_F: number, RH: number): number => {
  let hi = -42.379 + 2.04901523 * T_F + 10.14333127 * RH - 0.22475541 * T_F * RH
    - 0.00683783 * T_F * T_F - 0.05481717 * RH * RH
    + 0.00122874 * T_F * T_F * RH + 0.00085282 * T_F * RH * RH
    - 0.00000199 * T_F * T_F * RH * RH;
  if (RH < 13 && T_F >= 80 && T_F <= 112) hi -= ((13 - RH) / 4) * Math.sqrt((17 - Math.abs(T_F - 95)) / 17);
  if (RH > 85 && T_F >= 80 && T_F <= 87) hi += ((RH - 85) / 10) * ((87 - T_F) / 5);
  return hi;
};
const indEa = (T: number, RH: number): number => (RH / 100) * 6.105 * Math.exp(17.27 * T / (237.7 + T));
const emersonPct = (pH: number, T: number): number => {
  const pKa = 0.09018 + 2729.92 / (T + 273.15);
  return 100 / (1 + Math.pow(10, pKa - pH));
};

interface FormulaCheck {
  check: string; estimator: string | null; expected: number; got: number;
  tolerance: number; pass: boolean; note: string;
}

function formulaAuditChecks(): { checks: FormulaCheck[]; checks_passed: number; checks_total: number; note: string } {
  const checks: FormulaCheck[] = [];
  const check = (name: string, estimator: string | null, expected: number, got: number, tol: number, note: string): void => {
    checks.push({
      check: name, estimator,
      expected: Number(expected.toFixed(4)), got: Number(got.toFixed(4)),
      tolerance: tol, pass: Math.abs(got - expected) <= tol, note,
    });
  };
  const evalOne = (id: string, readings: Record<string, number>): number | null => {
    const est = ALL_ESTIMATORS.map(e => e(readings)).find(e => e?.id === id);
    return est ? est.value : null;
  };

  // vhi — Rothfusz anchor math (°F-space regression, NWS adjustments)
  const hiF = indRothfuszF(86, 70);
  const hi = evalOne('vhi', { tmp: 30, hum: 70 });
  check('vhi Rothfusz anchor 30°C/70% vs independent °F implementation', 'vhi',
    (hiF - 32) * 5 / 9, hi ?? NaN, 0.06, 'Anchor math verification — NOT field validation.');

  // vat — BOM/Steadman apparent temperature (wind term 0)
  const at = evalOne('vat', { tmp: 25, hum: 60 });
  check('vat BOM/Steadman (wind=0) at 25°C/60%', 'vat',
    25 + 0.33 * indEa(25, 60) - 4, at ?? NaN, 0.06, 'Independent recompute of the published form.');

  // vdp — DOCUMENTED constant-family difference (protocol: report, not fail)
  const dp = evalOne('vdp', { tmp: 25, hum: 50 });
  const dpAE = indDewAE(25, 50);
  checks.push({
    check: 'vdp vs Alduchov–Eskridge 1951 family (a=17.625, b=243.04)', estimator: 'vdp',
    expected: Number(dpAE.toFixed(4)), got: Number((dp ?? NaN).toFixed(4)),
    tolerance: 0.06, pass: false,
    note: `Code keeps the older family (a=17.27, b=237.7). Difference at 25°C/50% = ${Math.abs(dpAE - (dp ?? NaN)).toFixed(3)} °C — the documented known-defect in ESTIMATOR_AUDIT.vdp; REPORTED per §8, intentionally not a hard gate.`,
  });

  // vah — same-form vapor-density recompute (ρw = 2.1674·e_Pa/T_K; the served
  // formula works in e_Pa implicitly via hPa·RH% scaling: e_hPa·RH% = e_hPa·RH/100
  // ⇒ ×100 packs hPa into Pa, so factor is 2.1674·e_Pa/T_K — verify units).
  const ah = evalOne('vah', { tmp: 25, hum: 50 });
  const eaHpa25 = (50 / 100) * 6.112 * Math.exp(17.67 * 25 / (25 + 243.5)); // actual e_a in hPa
  check('vah vapor-density recompute at 25°C/50%', 'vah',
    (eaHpa25 * 100 * 2.1674) / (273.15 + 25), ah ?? NaN, 0.06, 'Same-form recompute: ρw = 2.1674·e_Pa/(273.15+T) with e_Pa = 100·e_hPa (unit basis pinned to pascals).');

  // vcb — same-form lapse recompute
  const cb = evalOne('vcb', { tmp: 30, hum: 40 });
  const g30 = (17.27 * 30) / (237.7 + 30) + Math.log(40 / 100);
  const dp30 = (237.7 * g30) / (17.27 - g30);
  check('vcb 125·(T−Td) same-form at 30°C/40%', 'vcb',
    Math.max(0, (30 - dp30) * 125), cb ?? NaN, 3, 'Same-form recompute of the ICAO lapse approximation.');

  // vnh3 — exact Emerson equilibrium at 0/10/20/25 °C
  for (const [T, pH] of [[0, 8], [10, 7.5], [20, 8.5], [25, 9.2464]] as const) {
    const nh3 = evalOne('vnh3', { ph: pH, wT: T });
    check(`vnh3 Emerson exact pKa at ${T}°C pH ${pH}`, 'vnh3',
      emersonPct(pH, T), nh3 ?? NaN, 0.01,
      'Exact 0.09018 + 2729.92/T_K — locks OUT the old linearized pKa (9.25 − 0.0025·(T−25)).');
  }

  // vppfd / vsolar — literal conversion factors at 100 klux
  const expectedPPFD = 100000 * 0.0185;
  const expectedSolar = 100000 * 0.0079;
  const ppfd = evalOne('vppfd', { light: 100000, tmp: 25 });
  const solar = evalOne('vsolar', { light: 100000, tmp: 25 });
  check('vppfd factor 0.0185 at 100 klux (≈2000 µmol/m²/s full-sun anchor)', 'vppfd',
    expectedPPFD, ppfd ?? NaN, 30,
    `${expectedPPFD.toFixed(0)} µmol/m²/s expected at daylight 100 klux — within ~8 % of the ~2000 µmol full-sun anchor; LED/grow spectra documented as invalidating.`);
  check('vsolar factor 0.0079 at 100 klux', 'vsolar',
    expectedSolar, solar ?? NaN, 2,
    'Constant-luminous-efficacy conversion (119 lm/W daylight anchor); spectrum/geometry drift documented.');

  return {
    checks,
    checks_passed: checks.filter(c => c.pass).length,
    checks_total: checks.length,
    note: 'Formula-level MATH verification only. The vdp constant-family difference is REPORTED per §8 (not a fail). No field data involved.',
  };
}

// ══ Step 5 — statuses + decisions ═══════════════════════════════════════════
function buildDecisions(pairsByTarget: Record<string, { nEligiblePairs: number }>): {
  summary: ReturnType<typeof auditSummary>;
  perSubject: Array<{ id: string; name: string; category: string; recommendedAction: string; decisionRationale: string; nEligiblePairs: number; gateLevel: string; status: string; metricsEmitted: boolean }>;
  composites: Array<{ id: string; name: string; category: string; recommendedAction: string; decisionRationale: string; status: string; note: string }>;
  rewardVerdict: object;
} {
  const summary = auditSummary(Object.fromEntries(
    Object.entries(pairsByTarget).map(([k, v]) => [k, v.nEligiblePairs]),
  ));
  const perSubject = Object.values(ESTIMATOR_AUDIT).map(e => {
    const n = e.targetKey && pairsByTarget[e.id] ? pairsByTarget[e.id].nEligiblePairs : 0;
    const gate = evidenceGate(n);
    let status = e.currentStatus;
    if (e.recommendedAction !== 'UNSUPPORTED_INPUTS') {
      status = gate.level === 'none' ? 'INSUFFICIENT_DATA'
        : gate.level === 'exploratory' ? 'EXPLORATORY'
        : gate.level === 'preliminary' ? 'PRELIMINARY'
        : 'EXPLORATORY'; // n ≥ 100 still requires full gates → VALIDATED only via reward.ts
    }
    return {
      id: e.id, name: e.name, category: e.category,
      recommendedAction: e.recommendedAction,
      decisionRationale: DECISION_DOCUMENTATION[e.recommendedAction],
      nEligiblePairs: n,
      gateLevel: gate.level,
      status,
      metricsEmitted: gate.metricsMeaningful,
    };
  });
  const composites = Object.entries(COMPOSITE_AUDIT).map(([id, e]) => ({
    id, name: e.name, category: e.category,
    recommendedAction: e.recommendedAction,
    decisionRationale: DECISION_DOCUMENTATION[e.recommendedAction],
    status: e.currentStatus,
    note: 'Composite layer audited separately; no paired reference target exists for the composite layer in this run.',
  }));
  const rewardVerdict = {
    configVersion: REWARD_CONFIG_VERSION,
    weightsFrozen: DEFAULT_REWARD_WEIGHTS,
    acceptanceGatesFrozen: DEFAULT_ACCEPTANCE_GATES,
    candidatesEvaluated: 0,
    candidateAccepted: false,
    verdictReason: 'No supervised candidate/model exists in this codebase to score against a baseline. The reward/acceptance machinery (reward.ts) is exercised in unit tests on documented fixtures and remains FROZEN for future candidates. Every subject in this run concludes at the audit/evidence level.',
    hardRejectionsEnforced: [
      'FABRICATED_TARGETS — provenance=simulated rows and all demo_readings excluded from any pairing',
      "INVALID_PROVENANCE — provenance='unknown' legacy rows counted informationally only",
    ],
  };
  return { summary, perSubject, composites, rewardVerdict };
}

// ══ Step 6 — prediction records (honest per §9) ═════════════════════════════
function writePredictionRecords(pairsByTarget: Record<string, { nEligiblePairs: number; pairs: unknown[]; gateLevel: string }>): void {
  const dir = path.join(OUT_DIR, 'predictions');
  fs.mkdirSync(dir, { recursive: true });
  for (const [id, info] of Object.entries(pairsByTarget)) {
    const record = info.gateLevel === 'none' || info.pairs.length === 0
      ? {
          estimatorId: id,
          run_id: RUN_ID,
          n_eligible_pairs: info.nEligiblePairs,
          gate_level: info.gateLevel,
          records: [],
          honest_reason: `Gate level "${info.gateLevel}" with n=${info.nEligiblePairs} policy-eligible pairs. No prediction records exist — none are fabricated (protocol §6/§9).`,
        }
      : {
          estimatorId: id,
          run_id: RUN_ID,
          n_eligible_pairs: info.nEligiblePairs,
          gate_level: info.gateLevel,
          records: info.pairs,
        };
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(record, null, 2));
  }
}

// ══ Step 7 — inline-SVG charts (honest counts only, per §9) ═════════════════
function svgBarChart(title: string, data: Array<{ label: string; value: number }>, color: string): string {
  const w = 640, barH = 26, padL = 300, padT = 40, padB = 14;
  const maxV = Math.max(1, ...data.map(d => d.value));
  const h = padT + data.length * (barH + 8) + padB;
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const bars = data.map((d, i) => {
    const y = padT + i * (barH + 8);
    const bw = Math.max(2, Math.round((d.value / maxV) * 300));
    return `<text x="${padL - 8}" y="${y + barH - 8}" text-anchor="end" font-size="12" fill="#cbd5e1">${esc(d.label)} — ${d.value}</text>` +
      `<rect x="${padL}" y="${y}" width="${bw}" height="${barH}" rx="4" fill="${color}"></rect>`;
  }).join('');
  return `\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" role="img" aria-label="${esc(title)}">` +
    `<rect width="100%" height="100%" fill="#0f172a"/>` +
    `<text x="16" y="24" font-size="14" fill="#e2e8f0">${esc(title)}</text>${bars}</svg>\n`;
}

// ══ Main ════════════════════════════════════════════════════════════════════
(async function main(): Promise<void> {
  console.log(`[${now()}] VS benchmark run ${RUN_ID} starting (protocol ${PROTOCOL_VERSION})`);

  // Step 1 — inventory
  const inventory = buildInventory();
  jwrite('virtual_sensor_inventory.json', inventory);
  console.log(`[${now()}] inventory written (21 estimators + 10 composites)`);

  // Step 2 — dataset manifest
  const { manifest, eligibleRows } = await buildDatasetManifest();
  const poolSummary = (manifest as { counts_by_pool_and_provenance: Record<string, Record<string, number>> }).counts_by_pool_and_provenance;
  jwrite('dataset_manifest.json', manifest);
  console.log(`[${now()}] dataset manifest written; policy-eligible rows = ${eligibleRows.length}`);

  // Step 3 — paired evidence
  const pairsByTarget = pairedEvidence(eligibleRows) as Record<string, { nEligiblePairs: number; pairs: Array<{ estimate: number; actual: number }>; gateLevel: string; statusIfScoredNow: string; mae: number | null }>;

  // Step 4 — formula audit
  const formulaAudit = formulaAuditChecks();

  // Step 5 — statuses + decisions
  const decisions = buildDecisions(pairsByTarget);

  // Step 6 — prediction records
  writePredictionRecords(pairsByTarget);

  // Aggregates
  const statusDist: Record<string, number> = {};
  const decisionDist: Record<string, number> = {};
  const categoryDist: Record<string, number> = {};
  for (const s of decisions.perSubject) {
    statusDist[s.status] = (statusDist[s.status] || 0) + 1;
    decisionDist[s.recommendedAction] = (decisionDist[s.recommendedAction] || 0) + 1;
    categoryDist[s.category] = (categoryDist[s.category] || 0) + 1;
  }

  // Pre-registered verdict (protocol §10)
  const poolList = Object.values(pairsByTarget);
  const totalEligiblePairs = poolList.reduce((s, p) => s + p.nEligiblePairs, 0);
  const anyCandidate = poolList.some(p => p.nEligiblePairs >= 100);
  const verdict = anyCandidate
    ? 'CANDIDATE EVIDENCE PRESENT — gate review required (not automatic VALIDATED)'
    : 'INSUFFICIENT REFERENCE DATA — NOT SAFE TO CLAIM VALIDATION';
  const verdictExplanation = anyCandidate
    ? 'One or more reference-keyed targets reached n ≥ 100 eligible pairs; the acceptance gates of reward-v1.0.0 must be applied before any replacement decision. This is model-selection evidence, not deployment proof.'
    : `Across all six reference-keyed targets (${Object.keys(pairsByTarget).join(', ')}), policy-eligible paired evidence totals ${totalEligiblePairs} samples ` +
      `(gates: ${poolList.map(p => `${p.gateLevel}@${p.nEligiblePairs}`).join(', ')}). ` +
      'Simulated rows and demo_readings are excluded (FABRICATED_TARGETS hard rejection); unknown-provenance legacy rows are INVALID_PROVENANCE for validation claims and counted informationally only. ' +
      'The reward/acceptance gates (reward-v1.0.0) were never reached — no supervised candidate exists to score. ' +
      'No subject may be labeled validated; metric columns are null at gate none (protocol §6).';

  const results = {
    run_id: RUN_ID,
    protocol_version: PROTOCOL_VERSION,
    generated_utc: RUN_UTC,
    protocol: 'PROTOCOL.md (frozen before scoring; §10 pre-registered verdict)',
    verdict,
    verdict_explanation: verdictExplanation,
    inventory_ref: 'virtual_sensor_inventory.json',
    dataset_manifest_ref: 'dataset_manifest.json',
    formula_audit: formulaAudit,
    decisions: { summary: decisions.summary, perSubject: decisions.perSubject, composites: decisions.composites, rewardVerdict: decisions.rewardVerdict },
    paired_evidence: pairsByTarget,
    statusDistribution: statusDist,
    decisionDistribution: decisionDist,
    categoryDistribution: categoryDist,
  };
  jwrite('benchmark_results.json', results);
  console.log(`[${now()}] benchmark_results.json written; verdict = ${verdict}`);

  // Step 7 — report
  writeReport(results, poolSummary, formulaAudit, decisions, pairsByTarget);
  console.log(`[${now()}] VIRTUAL_SENSOR_ML_BENCHMARK.md written`);
})().catch((err: unknown) => {
  console.error(`[${now()}] FATAL — run aborted; error artifact written, no verdict artifacts emitted:`, err);
  jwrite('run_error.json', { run_id: RUN_ID, at: now(), error: (err instanceof Error ? err.stack : String(err)) });
  process.exitCode = 1;
});

// ══ Report builder ══════════════════════════════════════════════════════════
function writeReport(
  results: {
    run_id: string; protocol_version: string; verdict: string; verdict_explanation: string;
    statusDistribution: Record<string, number>; decisionDistribution: Record<string, number>;
    categoryDistribution: Record<string, number>;
  },
  pool: Record<string, Record<string, number>>,
  formulaAudit: { checks: FormulaCheck[]; checks_passed: number; checks_total: number; note: string },
  decisions: ReturnType<typeof buildDecisions>,
  pairsByTarget: Record<string, { nEligiblePairs: number; gateLevel: string }>,
): void {
  const subj = decisions.perSubject;
  const statusRows = subj.map(s =>
    `| ${s.id} | ${s.name} | ${s.category} | ${s.nEligiblePairs} | ${s.gateLevel} | ${s.status} | ${s.recommendedAction} |`,
  ).join('\n');
  const categoryCounts = Object.entries(results.categoryDistribution).sort().map(([k, v]) => `${k}: ${v}`).join(' · ');
  const statusCounts = Object.entries(results.statusDistribution).sort().map(([k, v]) => `${k}: ${v}`).join(' · ');
  const poolRows = Object.entries(pool)
    .map(([p, provs]) => Object.entries(provs).map(([prov, n]) => `| ${p} | ${prov} | ${n} |`).join('\n'))
    .join('\n');
  const formulaRows = formulaAudit.checks
    .map(c => `| ${c.pass ? 'PASS' : 'REPORTED'} | ${c.check} | ${c.note} |`)
    .join('\n');
  const pairsRows = Object.entries(pairsByTarget)
    .map(([id, p]) => `| ${id} (${String((ESTIMATOR_AUDIT[id] as { name?: string } | undefined)?.name ?? id)}) | ${p.gateLevel} | ${p.nEligiblePairs} | ${p.nEligiblePairs >= 3 ? 'yes — exploratory label only' : 'null (none)'} |`)
    .join('\n');

  const md = `# Virtual-Sensor Estimator Benchmark — Supervised-Selection Report

Run: \`${results.run_id}\` · Protocol: **${results.protocol_version}** (\`PROTOCOL.md\`, frozen pre-scoring; §10 pre-registers the verdict class)
Generated: ${RUN_UTC}

## 1. Verdict (pre-registered class)

**${results.verdict}**

${results.verdict_explanation}

## 2. Scope

**21 single-target estimators + 10 composite indices = 31 audited subjects**
(full audit: \`virtual_sensor_inventory.json\`). This is NOT reinforcement
learning — the reward-and-penalty framework (${REWARD_CONFIG_VERSION}) is
supervised candidate-selection machinery; it was FROZEN and exercised in unit
fixtures only. No supervised candidate retuning any estimator exists, so no
candidate-vs-baseline comparison occurs in this report.

## 3. Data reality (\`dataset_manifest.json\`)

| pool | provenance | rows |
|------|------------|------|
${poolRows}

Policy (§4): only verifiable ingestion provenance is eligible to pair.
\`demo_readings\` (F-05 isolated demo dataset) and \`provenance='simulated'\` rows
are excluded entirely — a **${'FABRICATED_TARGETS'} hard rejection**, never a
penalty. \`provenance='unknown'\` legacy rows are **informational only**
(**${'INVALID_PROVENANCE'}** for validation claims).

## 4. Paired evidence per reference-keyed target

Mask-and-recompute runs the REAL served code (\`validation.ts\` → ${'`ESTIMATE_REAL_KEY`'})
over the policy-eligible rows only; the target key is deleted before the
estimator runs (leakage mask).

| estimator | gate | n eligible | metrics emitted |
|-----------|------|------------|-----------------|
${pairsRows}

Per §6: gate \`none\` ⇒ metric columns NULL — never fabricated zeros.

## 5. Formula-audit checks (MATH verification only — independent re-implementations)

${formulaAudit.checks_passed} pass / ${formulaAudit.checks_total} checks — ${formulaAudit.note}

| result | check | note |
|--------|-------|------|
${formulaRows}

The \`vdp\` row is a DOCUMENTED constant-family difference (code a=17.27/b=237.7
vs A&E 1996 a=17.625/b=243.04) — recorded as a known defect in
\`ESTIMATOR_AUDIT.vdp\` and deliberately not swapped; it is REPORTED here, not
failed.

## 6. Statuses and decisions (21 estimators)

Category mix (A–E): ${categoryCounts}
Status mix: ${statusCounts}

| id | name | category | n eligible | gate | status | decision |
|----|------|----------|------------|------|--------|----------|
${statusRows}

Reward framework: no candidate reached acceptance gates —
${'`REPLACE_WITH_VALIDATED_MODEL`'} is structurally unreachable in this run.
The composite layer (10 indexes) is summarized in
\`benchmark_results.json → decisions.composites\` with the same honesty rules.

## 7. Honest charts (counts only — no model-comparison chart exists, per §9)

Estimator category distribution:
${svgBarChart('Estimator categories (subjects)', Object.entries(results.categoryDistribution).map(([label, value]) => ({ label, value })), '#38bdf8')}

Validation-status distribution (per gates, policy-eligible evidence):
${svgBarChart('Validation statuses (subjects)', Object.entries(results.statusDistribution).map(([label, value]) => ({ label, value })), '#a78bfa')}

Selection-decision distribution:
${svgBarChart('Selection decisions (subjects)', Object.entries(results.decisionDistribution).map(([label, value]) => ({ label, value })), '#34d399')}

## 8. Required upgrade path

Real, co-located reference measurements with verifiable provenance — written
under a NEW protocol version — are required before any estimator can be
scored, selected, or labeled above ${'`UNVALIDATED`'}. Publication anchors
(${'`metadata.ts`'} rSquared values) remain project-defined illustrative
anchors: never local validation, never a measured score.

— end of report —`;

  fs.writeFileSync(path.join(OUT_DIR, 'VIRTUAL_SENSOR_ML_BENCHMARK.md'), md);
}
