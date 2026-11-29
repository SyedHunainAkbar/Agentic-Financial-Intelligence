import sys, pandas as pd, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

c = pd.read_csv(sys.argv[1])
lv = lambda v: "High" if v else "Low"
c["label"] = c.apply(lambda r: f"APR {lv(r.apr_high)} · Simplicity {lv(r.simplicity_high)} · "
                               f"Fee sensitivity {lv(r.fee_high)} · Rewards {lv(r.rewards_high)}", axis=1)
c = c.sort_values(["rate", "cell_id"], ascending=[True, False]).reset_index(drop=True)

SURF, INK, INK2, MUTED, GRID, AXIS, BLUE, CTX = "#fcfcfb", "#0b0b0b", "#52514e", "#898781", "#e1e0d9", "#c3c2b7", "#2a78d6", "#898781"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10})
fig, ax = plt.subplots(figsize=(11, 7.2), dpi=200)
fig.patch.set_facecolor(SURF); ax.set_facecolor(SURF)

for i, r in c.iterrows():
    hi = r.cell_id == 6
    col = BLUE if hi else CTX
    w = r.rate * 100
    if w > 0:
        ax.add_patch(FancyBboxPatch((0, i - 0.32), w, 0.64, boxstyle="round,pad=0,rounding_size=0.6",
                                    mutation_aspect=0.04, fc=col, ec="none", zorder=2))
    ax.plot([r.ci_low * 100, r.ci_high * 100], [i, i], color=INK2 if hi else MUTED, lw=1.4, zorder=3)
    for x in (r.ci_low * 100, r.ci_high * 100):
        ax.plot([x, x], [i - 0.14, i + 0.14], color=INK2 if hi else MUTED, lw=1.4, zorder=3)
    txt = f"{int(r.positives)}/{int(r.runs)}" + (f"  ({w:.0f}%)" if w > 0 else "")
    ax.text(r.ci_high * 100 + 1.2, i, txt, va="center", fontsize=9,
            color=INK if hi else INK2, fontweight="bold" if hi else "normal")

ax.set_yticks(range(len(c)))
ax.set_yticklabels(c["label"], fontsize=8.6, color=INK2)
for t, cid in zip(ax.get_yticklabels(), c["cell_id"]):
    if cid == 6: t.set_color(INK); t.set_fontweight("bold")
ax.set_xlim(0, 105); ax.set_ylim(-0.7, len(c) - 0.3)
ax.set_xticks(range(0, 101, 20)); ax.set_xticklabels([f"{x}%" for x in range(0, 101, 20)], color=MUTED)
ax.xaxis.grid(True, color=GRID, lw=0.8, zorder=0); ax.set_axisbelow(True)
for s in ("top", "right", "left"): ax.spines[s].set_visible(False)
ax.spines["bottom"].set_color(AXIS); ax.tick_params(length=0)
ax.set_xlabel("Share of runs where Quicksilver appears in the AI's top 3 (95% Wilson interval)", color=INK2, fontsize=9.5)

fig.text(0.015, 0.965, "Quicksilver wins one narrow niche in AI recommendations",
         fontsize=15, fontweight="bold", color=INK)
fig.text(0.015, 0.93, "Recommendation rate by consumer priority profile, 2⁴ factorial experiment, 233 runs (v2 prompts), 12 to 15 runs per profile",
         fontsize=9.5, color=INK2)
fig.text(0.015, 0.018, "Recommended in 20 of 233 runs overall; 15 of 20 at rank 3. Effects are causal only with respect to prompt wording for one model at one point in time.",
         fontsize=8.3, color=MUTED)
plt.subplots_adjust(left=0.40, right=0.97, top=0.89, bottom=0.11)
fig.savefig(sys.argv[2], facecolor=SURF)
