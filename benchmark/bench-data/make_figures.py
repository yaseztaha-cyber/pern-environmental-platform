"""Generate figures for the benchmark report into the canonical run dir.

Figures:
  fig1_mae_by_horizon.png   - pooled MAE by method and horizon (C1-GRID vs C1-STA)
  fig2_coverage.png         - achieved vs nominal coverage (pooled), MISCAL flagged
  fig3_fold_rungs.png       - pern vs pern-no-nwp MAE by fold (NWP+MOS rung effect)
  fig4_skill_cis.png        - pooled skill CIs vs B1 (headline gate scope)
"""
import json
import pathlib

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

root = pathlib.Path(__file__).resolve().parents[1]
run = sorted((root / "benchmark-results").glob("run_*"))[-1]
while not (run / "metrics.json").exists():
    run = run.parent
m = json.loads((run / "metrics.json").read_text())

plt.rcParams.update({"figure.dpi": 140, "font.size": 9})

METHODS = ["pern", "pern-no-nwp", "B1_persistence", "B2_trailing30", "B3_climatology", "B4_nwp_lean"]
LABELS = ["pern (served)", "pern no-nwp", "B1 persistence", "B2 trailing-30",
          "B3 climatology", "B4 archived NWP"]
COLS = ["#2a6db8", "#7fb3de", "#8a8a8a", "#b0b0b0", "#c98a2d", "#4aa85a"]

H = ["h1", "h7", "h30"]
XT = ["h=1", "h=7", "h=30"]

# ── fig1: pooled MAE by horizon, C1-GRID vs C1-STA ─────────────────────────
fig, axes = plt.subplots(1, 2, figsize=(10, 3.6), sharey=False)
for ax, track in zip(axes, ("C1-GRID", "C1-STA")):
    pooled = m["tracks"][track]["pooled"]
    for j, (meth, lab, c) in enumerate(zip(METHODS, LABELS, COLS)):
        ys = [pooled[h]["methods"].get(meth, {}).get("mae") for h in H]
        xs = [j + i * (len(METHODS) + 0.35) for i, v in enumerate(ys) if v is not None]
        vs = [v for v in ys if v is not None]
        ax.bar(xs, vs, width=0.3, color=c, label=lab)
    ax.set_xticks([i * (len(METHODS) + 0.35) + len(METHODS) / 2 - 1.5 + 1.2 for i in range(3)])
    ax.set_xticklabels(XT)
    ax.set_title(f"{track} (pooled across folds)" if track != "C1-STA"
                 else "C1-STA (exploratory; gates not met)")
    ax.set_ylabel("MAE (deg C)")
fig.legend(LABELS, loc="lower center", ncol=6, frameon=False, bbox_to_anchor=(0.5, -0.06))
fig.tight_layout(rect=(0, 0.04, 1, 1))
fig.savefig(run / "fig1_mae_by_horizon.png", bbox_inches="tight")
plt.close(fig)

# ── fig2: achieved vs nominal coverage, pooled pern ────────────────────────
fig, ax = plt.subplots(figsize=(6.4, 3.4))
tracks_used = ["C1-GRID", "C1-STA"]
pos = 0
xt, xs, achi, nomi = [], [], [], []
for track in tracks_used:
    rng = m["tracks"][track]["pooled"]
    name = "pern" if "pern" in rng["h1"]["methods"] else "pern-prod"
    for h in H:
        v = rng[h]["methods"][name]
        achi.append(v["coverage"])
        nomi.append(v["coverage_nominal"])
        xs.append(pos)
        xt.append(f"{track.split('-')[1]}\nh={h[1:]}")
        pos += 1
ax.bar(xs, achi, width=0.42, color="#2a6db8", label="achieved coverage")
ax.bar([x + 0.45 for x in xs], nomi, width=0.42, color="#cccccc", label="nominal (1-alpha)")
for x, a, n in zip(xs, achi, nomi):
    flag = "MISCAL" if abs(a - n) > 0.05 else "ok"
    ax.text(x, max(a, n) + 0.012, flag, ha="center", fontsize=7.5,
            color="#b00020" if flag == "MISCAL" else "#2a7a2a")
ax.set_xticks([x + 0.22 for x in xs]); ax.set_xticklabels(xt, fontsize=8)
ax.set_ylim(0.55, 1.05); ax.set_ylabel("prediction-interval coverage")
ax.axhline(0.95, color="#888", lw=0.8, ls=":")
ax.legend(frameon=False, loc="lower right")
ax.set_title("Coverage honesty (pooled; flag when |achieved-nominal|>0.05)")
fig.tight_layout(); fig.savefig(run / "fig2_coverage.png"); plt.close(fig)

# ── fig3: NWP+MOS rung effect per fold (C1-GRID) ───────────────────────────
fig, axes = plt.subplots(1, 3, figsize=(10, 3.2), sharey=True)
for ax, h in zip(axes, H):
    fold_blocks = m["tracks"]["C1-GRID"]["horizons"]
    ys, xs2, cs, ls = [], [], [], []
    pos = 0
    for fold in ("A", "B", "C"):
        blk = fold_blocks[f"{fold}|{h}"]["methods"]
        for k, lab, c in (("pern", "pern (with NWP)", "#2a6db8"),
                          ("pern-no-nwp", "pern without NWP", "#d8792a")):
            v = blk[k]["mae"]
            ys.append(v); xs2.append(pos); cs.append(c); ls.append(f"{fold}|{lab}")
            pos += 1
    for x, y, c in zip(xs2, ys, cs):
        ax.bar(x, y, width=0.5, color=c)
        ax.text(x, y + 0.03, f"{y:.2f}", ha="center", fontsize=7)
    ax.set_xticks(xs2); ax.set_xticklabels(["A w/", "A w/o", "B w/", "B w/o", "C w/", "C w/o"], fontsize=7.5)
    ax.set_title(f"{h}")
axes[0].set_ylabel("MAE (deg C)")
fig.suptitle("C1-GRID: served rung per fold (with vs without archived NWP)", y=1.02)
fig.tight_layout(); fig.savefig(run / "fig3_fold_rungs.png", bbox_inches="tight"); plt.close(fig)

# ── fig4: pooled skill CIs of pern vs B1 per track/horizon ─────────────────
fig, ax = plt.subplots(figsize=(7.2, 3.4))
pos = 0
yt, xsts, el = [], [], []
colors = {"SUPPORTED BY THIS BENCHMARK": "#2a7a2a", "NO DEMONSTRATED ADVANTAGE": "#b00020"}
for track in ("C1-GRID", "C1-STA", "EXPL-SERVED"):
    rng = m["tracks"][track]["pooled"]
    pern = next(mm for mm in ("pern", "pern-prod")
                if f"skill_{mm}_vs_B1_persistence" in rng["h1"] or
                f"skill_{mm}_vs_B1_persistence" in rng.get("h7", {}))
    for h in H:
        key = f"skill_{pern}_vs_B1_persistence"
        v = rng[h].get(key, {})
        if "skill_point" not in v:
            continue
        import random
        ci = rng[h].get(key)
        el.append((ci["skill_point"], ci["ci_low"], ci["ci_high"]))
        yt.append(f"{track} h={h[1:]}"); xsts.append(pos)
        pos += 1
for (pt, lo, hi), x, lab in zip(el, xsts, yt):
    verdict = m["tracks"][lab.split(" h=")[0]]["pooled"]["h1" if lab.endswith("1") else ("h7" if lab.endswith("7") else "h30")]["verdict"]
    c = colors.get(verdict, "#888888")
    ax.plot([lo, hi], [x, x], color=c, lw=2.4, solid_capstyle="butt")
    ax.plot(pt, x, "o", color=c, ms=5)
ax.axvline(0, color="#666", lw=0.9)
ax.set_yticks(xsts); ax.set_yticklabels(yt, fontsize=8)
ax.set_xlabel("MAE skill vs B1 (persistence)  [positive = better, CI excludes 0 => supported vs B1]")
ax.set_title("Pooled skill vs persistence (CIs, block bootstrap; dark=CI crosses 0)")
fig.tight_layout(); fig.savefig(run / "fig4_skill_cis.png"); plt.close(fig)

print("figures written to", run)
