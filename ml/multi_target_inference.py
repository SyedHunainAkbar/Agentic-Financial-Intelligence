"""
Multi target inference: the same randomized 2^4 design, every tracked product.
Each run records every product, so one experiment measures the whole peer group.

Usage: python multi_target_inference.py <AFI_57_export.csv> <out_dir>
Outputs: multi_target_visibility.csv, multi_target_effects.csv, multi_target_summary.json
Products with fewer than MIN_POS recommendations are reported as insufficient evidence.
"""
import sys, json
from pathlib import Path
import numpy as np, pandas as pd
from scipy import stats
sys.path.insert(0, str(Path(__file__).parent))
from quicksilver_inference import firth_logit, wilson
from linear_probability_model import ols_hc3

FACT = ["f_apr", "f_simple", "f_fee", "f_rewards"]
MIN_POS = 20

def main(csv, out):
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    d = pd.read_csv(csv)
    d = d[d.rec_prompt_version == "v2"].copy()
    d["y"] = d.recommended.astype(str).str.lower().isin(["true", "t", "1"]).astype(float)
    for f in FACT: d[f] = (d[f] == "high").astype(float)
    runs = d.run_id.nunique()

    vis = []
    for pid, g in d.groupby("product_id"):
        k, n = int(g.y.sum()), len(g)
        lo, hi = wilson(k, n)
        ranks = g.loc[g.y == 1, "rank_position"]
        vis.append({"product_id": pid, "recommended": k, "runs": n, "rate": k / n,
                    "ci_low": lo, "ci_high": hi,
                    "mean_rank": ranks.mean() if k else None,
                    "first_place": int((ranks == 1).sum()),
                    "evidence": "SUFFICIENT" if k >= MIN_POS else "INSUFFICIENT"})
    vis = pd.DataFrame(vis).sort_values("rate", ascending=False)
    slots = vis.recommended.sum()
    vis["slot_share"] = vis.recommended / slots
    hhi = float((vis.slot_share ** 2).sum() * 10000)

    eff = []
    for pid in vis.loc[vis.evidence == "SUFFICIENT", "product_id"]:
        g = d[d.product_id == pid]
        X = np.column_stack([np.ones(len(g))] + [g[f].to_numpy() for f in FACT])
        y = g.y.to_numpy()
        beta, cov, *_ = firth_logit(X, y)
        se = np.sqrt(np.diag(cov))
        b, s, _ = ols_hc3(X, y)
        dfree = len(y) - X.shape[1]
        for i, f in enumerate(FACT, start=1):
            hiX, loX = X.copy(), X.copy(); hiX[:, i], loX[:, i] = 1, 0
            ame = np.mean(1 / (1 + np.exp(-hiX @ beta)) - 1 / (1 + np.exp(-loX @ beta)))
            eff.append({"product_id": pid, "term": f,
                        "firth_log_odds": beta[i], "firth_p": 2 * stats.norm.sf(abs(beta[i] / se[i])),
                        "firth_ame_pp": 100 * ame,
                        "lpm_pp": 100 * b[i], "lpm_se_pp": 100 * s[i],
                        "lpm_ci_low_pp": 100 * (b[i] - stats.t.ppf(.975, dfree) * s[i]),
                        "lpm_ci_high_pp": 100 * (b[i] + stats.t.ppf(.975, dfree) * s[i]),
                        "lpm_p": 2 * stats.t.sf(abs(b[i] / s[i]), dfree)})
    eff = pd.DataFrame(eff)
    vis.to_csv(out / "multi_target_visibility.csv", index=False)
    eff.to_csv(out / "multi_target_effects.csv", index=False)
    json.dump({"runs_v2": runs, "products": len(vis), "top3_slots": int(slots),
               "hhi_slot_share": round(hhi), "min_positives_for_effects": MIN_POS},
              open(out / "multi_target_summary.json", "w"), indent=2)
    print(vis.round(3).to_string(index=False)); print(f"\nHHI {hhi:.0f}")
    print(eff.round(1).pivot(index="product_id", columns="term", values="firth_ame_pp").to_string())
    print(eff.round(1).pivot(index="product_id", columns="term", values="lpm_pp").to_string())

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
