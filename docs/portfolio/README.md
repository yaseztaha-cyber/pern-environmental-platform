# PERN Documentation Index

## Overview

This directory contains the complete documentation package for **PERN — Pollution & Environmental Risk Navigator**, a full-stack IoT Environmental Intelligence Platform.

The documentation is organized into three categories:

1. **Portfolio** (`docs/portfolio/`) — Public-facing documentation explaining PERN's capabilities, architecture, technology, and demonstrated results. Suitable for technical reviewers, researchers, engineering judges, and prospective collaborators.

2. **Audit** (`docs/audit/`) — Internal engineering audit exposing the true implementation status, weaknesses, placeholders, and missing evidence. Candid and detailed for maintainers.

3. **Roadmap** (`docs/roadmap/`) — Evidence-based engineering roadmap prioritizing remediation and completion.

---

## Public Portfolio Documents

| File | Description |
|------|-------------|
| [PROJECT_OVERVIEW.md](portfolio/PROJECT_OVERVIEW.md) | Primary portfolio document — executive summary, problem statement, capabilities, engineering strengths, maturity, roadmap preview |
| [FEATURE_CATALOG.md](portfolio/FEATURE_CATALOG.md) | Exhaustive feature catalogue organized by functional area with status and evidence |
| [ARCHITECTURE.md](portfolio/ARCHITECTURE.md) | System architecture with Mermaid diagrams — components, data flows, deployment |
| [TECH_STACK.md](portfolio/TECH_STACK.md) | Technology stack explanation with engineering rationale |
| [DATA_AND_PREDICTION.md](portfolio/DATA_AND_PREDICTION.md) | Scientific data layer — provenance, units, validation, virtual sensors, forecasting, trust scoring |
| [BENCHMARK_RESULTS.md](portfolio/BENCHMARK_RESULTS.md) | Evidence-driven benchmark results — C1-GRID, C1-STA, C2, EXPL-SERVED tracks |

## Internal Audit Documents

| File | Description |
|------|-------------|
| [PLACEHOLDERS_AND_INCOMPLETE_FEATURES.md](audit/PLACEHOLDERS_AND_INCOMPLETE_FEATURES.md) | Complete inventory of placeholders, stubs, mocks, simulated data, and incomplete features |
| [FEATURE_VERIFICATION_MATRIX.md](audit/FEATURE_VERIFICATION_MATRIX.md) | Feature-to-evidence matrix with verdicts |
| [KNOWN_DEFECTS_AND_RISKS.md](audit/KNOWN_DEFECTS_AND_RISKS.md) | Consolidated risk register grouped by category |
| [feature_inventory.json](audit/feature_inventory.json) | Machine-readable feature and finding inventory (JSON) |

## Roadmap

| File | Description |
|------|-------------|
| [REMEDIATION_ROADMAP.md](roadmap/REMEDIATION_ROADMAP.md) | Prioritized engineering roadmap with acceptance criteria |

---

## Reading Guide

**For a technical reviewer or collaborator:** Start with `PROJECT_OVERVIEW.md`, then `ARCHITECTURE.md`, `FEATURE_CATALOG.md`, and `BENCHMARK_RESULTS.md`.

**For a maintainer or developer:** Start with `KNOWN_DEFECTS_AND_RISKS.md`, then `PLACEHOLDERS_AND_INCOMPLETE_FEATURES.md`, `FEATURE_VERIFICATION_MATRIX.md`, and `REMEDIATION_ROADMAP.md`.

**For automated tooling:** Use `feature_inventory.json` for machine-readable feature and finding data.

---

## Source of Truth

All documents in this package are derived from a read-only inspection of the repository at commit `99c4f7f` (master branch, dirty tree). No application code was modified during documentation generation.

Key source documents that inform this package:
- `README.md` — Platform overview
- `AUDIT_REPORT.md` — Forensic audit (F-01 to F-23)
- `REMEDIATION_REPORT.md` — Remediation execution summary
- `REMEDIATION_PROGRESS.md` — Phase-by-phase tracker
- `DATA_PROVENANCE_AND_UNITS.md` — Provenance/unit/trust contracts
- `PREDICTION_METHODS.md` — Calibrated forecast vs heuristic outlook
- `REGRESSION_TEST_MATRIX.md` — Test inventory and coverage gaps
- `benchmark/EXECUTIVE_SUMMARY.md` — Benchmark verdict
- `benchmark/PROTOCOL.md` — Frozen benchmark protocol v1.0.0
- `PERN-v3.0-Global-Architecture-Plan.md` — v3.0 plan
- `PERN-v4.0-AI-Engine-Plan.md` — v4.0 plan
- `PERN-v4.0-AI-Engine-Accuracy-Plan.md` — Accuracy plan
- `PERN-v4.0-AI-Engine-Evaluation.md` — Evaluation report
- `CHANGELOG.md` — Version history

---

*Generated: 2026-10-22 | No files edited during scan*
