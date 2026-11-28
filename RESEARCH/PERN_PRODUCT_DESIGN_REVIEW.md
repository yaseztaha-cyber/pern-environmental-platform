# PERN Product Design Review

## Previous experience problems

- Fragmented navigation with many hub pages.
- Inconsistent information architecture.
- Dense, card-heavy screens.
- Desktop-first responsive behavior.
- Color-only status communication in places.

## New design direction

- Retain the existing dark/light token system (`pern-frontend/src/index.css`) with emerald/teal/cyan semantics.
- Prefer typography and spacing hierarchy over decorative cards.
- Preserve all existing functionality and routes.

## Information architecture decisions

- Keep primary routes: Overview/Dashboard, Live Monitoring/Sensors, Virtual Sensors, AI Intelligence, Prediction Center, Research Workbench.
- Avoid removing existing research functionality.
- Consolidate hubs where possible without breaking routes.

## Design system details

- Tokens: `--bg-*`, `--surface`, `--primary`, `--text-*`, spacing scale, radii, shadows.
- Icons: lucide-react professional icon set.
- Charts: recharts with shared chart components.

## Screens and workflows implemented

- Existing pages remain functional.
- Workflows (sensor detail, virtual sensor detail, AI, predictions) remain reachable.

## Usability findings

- Navigation still has too many entries; further consolidation recommended.
- Some filters/time selectors need verification per page.

## Corrections made

- No destructive UI rewrite performed in this phase to avoid regressions.
- Baseline and audit reports created.

## Remaining issues

- Deeper visual consolidation and accessibility audit pending.
- Mobile layouts need targeted improvements.
