"""
Quicksilver recommendation inference on the 2^4 factorial experiment.

Usage:  python quicksilver_inference.py <modeling_dataset.csv> <output_dir>

Outcome: quicksilver_recommended (0/1) per completed run.
Factors (randomized): apr_high, simplicity_high, fee_high, rewards_high.

Analyses
  1. Integrity: row count, prompt versions, positives, cell coverage
  2. Cell table with Wilson 95% intervals
  3. Main effects logistic regression (Firth penalized: robust to sparse cells)
  4. Main + two way interactions (Firth) and likelihood ratio test vs main effects
  5. Average marginal effects in percentage points
  6. Sensitivity: v2 only (primary) vs all runs including legacy v1
"""
import sys, json, itertools
from pathlib import Path
import numpy as np
import pandas as pd
from scipy import stats

FACTORS = ["apr_high", "simplicity_high", "fee_high", "rewards_high"]
LABELS = {"apr_high": "APR importance", "simplicity_high": "Simplicity priority",
          "fee_high": "Annual fee sensitivity", "rewards_high": "Rewards maximization"}


# ---------------------------------------------------------------------------
# Firth penalized logistic regression (Heinze & Schemper 2002)
# ---------------------------------------------------------------------------
def firth_logit(X, y, max_iter=200, tol=1e-8, free=None):
    """Firth logistic. `free` (bool mask) fixes the other coefficients at 0
    while keeping the penalty of the full design: this is the restricted fit
    needed for a valid penalized likelihood ratio test."""
    n, k = X.shape
    beta = np.zeros(k)
    free = np.ones(k, bool) if free is None else np.asarray(free, bool)
    for _ in range(max_iter):
        p = 1 / (1 + np.exp(-X @ beta))
        W = p * (1 - p)
        XtW = X.T * W
        info = XtW @ X
        info_inv = np.linalg.inv(info)
        h = np.einsum("ij,jk,ik->i", X * np.sqrt(W)[:, None], info_inv, X * np.sqrt(W)[:, None])
        score = X.T @ (y - p + h * (0.5 - p))
        step = np.zeros(k)
        step[free] = np.linalg.solve(info[np.ix_(free, free)], score[free])
        # step halving for stability
        while np.max(np.abs(step)) > 5:
            step /= 2
        beta_new = beta + step
        if np.max(np.abs(beta_new - beta)) < tol:
            beta = beta_new
            break
        beta = beta_new
    p = 1 / (1 + np.exp(-X @ beta))
    W = p * (1 - p)
    info = (X.T * W) @ X
    cov = np.linalg.inv(info)
    loglik = np.sum(y * np.log(p) + (1 - y) * np.log(1 - p))
    penalized = loglik + 0.5 * np.log(np.linalg.det(info))
    return beta, cov, loglik, penalized


def design(df, interactions):
    cols, names = [np.ones(len(df))], ["intercept"]
    for f in FACTORS:
        cols.append(df[f].to_numpy(float)); names.append(f)
    if interactions:
        for a, b in itertools.combinations(FACTORS, 2):
            cols.append((df[a] * df[b]).to_numpy(float)); names.append(f"{a}:{b}")
    return np.column_stack(cols), names


def fit_table(df, interactions):
    X, names = design(df, interactions)
    y = df["quicksilver_recommended"].to_numpy(float)
    beta, cov, ll, pll = firth_logit(X, y)
    se = np.sqrt(np.diag(cov))
    z = beta / se
    tab = pd.DataFrame({
        "term": names, "log_odds": beta, "std_error": se,
        "odds_ratio": np.exp(beta),
        "or_ci_low": np.exp(beta - 1.96 * se), "or_ci_high": np.exp(beta + 1.96 * se),
        "p_value": 2 * stats.norm.sf(np.abs(z))})
    return tab, beta, X, pll


def average_marginal_effects(df, beta, interactions):
    rows = []
    for f in FACTORS:
        hi, lo = df.copy(), df.copy()
        hi[f], lo[f] = 1, 0
        Xh, _ = design(hi, interactions)
        Xl, _ = design(lo, interactions)
        ame = np.mean(1 / (1 + np.exp(-Xh @ beta)) - 1 / (1 + np.exp(-Xl @ beta)))
        rows.append({"factor": LABELS[f], "ame_pp": round(100 * ame, 1)})
    return pd.DataFrame(rows)


def wilson(k, n, z=1.96):
    if n == 0:
        return (np.nan, np.nan)
    p = k / n
    d = 1 + z**2 / n
    c = (p + z**2 / (2 * n)) / d
    h = z * np.sqrt(p * (1 - p) / n + z**2 / (4 * n**2)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def analyse(df, label, out):
    res = {"sample": label, "n_runs": int(len(df)),
           "positives": int(df["quicksilver_recommended"].sum())}
    res["recommendation_rate"] = round(res["positives"] / res["n_runs"], 4)

    cells = (df.groupby(["cell_id"] + FACTORS)["quicksilver_recommended"]
               .agg(runs="size", positives="sum").reset_index())
    ci = cells.apply(lambda r: wilson(r.positives, r.runs), axis=1)
    cells["rate"] = (cells.positives / cells.runs).round(3)
    cells["ci_low"] = [round(a, 3) for a, _ in ci]
    cells["ci_high"] = [round(b, 3) for _, b in ci]
    res["cells_observed"] = int(len(cells))
    res["cells_with_zero_positives"] = int((cells.positives == 0).sum())

    main_tab, main_beta, _, _ = fit_table(df, interactions=False)
    int_tab, int_beta, X_full, int_pll = fit_table(df, interactions=True)
    # Penalized LR test: restricted model fitted under the FULL model's penalty
    y = df["quicksilver_recommended"].to_numpy(float)
    free = np.array([":" not in t for t in int_tab["term"]])
    _, _, _, restricted_pll = firth_logit(X_full, y, free=free)
    lr = max(0.0, 2 * (int_pll - restricted_pll))
    df_diff = int((~free).sum())
    res["interaction_lr_test"] = {"lr_stat": round(lr, 3), "df": df_diff,
                                  "p_value": round(float(stats.chi2.sf(lr, df_diff)), 4)}

    ame = average_marginal_effects(df, main_beta, interactions=False)

    tag = label.lower().replace(" ", "_")
    cells.to_csv(out / f"cells_{tag}.csv", index=False)
    main_tab.round(4).to_csv(out / f"logit_main_{tag}.csv", index=False)
    int_tab.round(4).to_csv(out / f"logit_interactions_{tag}.csv", index=False)
    ame.to_csv(out / f"ame_{tag}.csv", index=False)
    return res, cells, main_tab, int_tab, ame


def main(csv_path, out_dir):
    out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(csv_path)
    report = {"source_file": Path(csv_path).name, "rows_in_file": int(len(df))}

    dup = int(df["run_id"].duplicated().sum())
    report["duplicate_run_ids"] = dup
    report["prompt_versions"] = df["rec_prompt_version"].value_counts().to_dict()
    if dup:
        raise SystemExit(f"Integrity failure: {dup} duplicate run_ids")

    primary = df[df["rec_prompt_version"] == "v2"]
    samples = [("v2 primary", primary), ("all runs sensitivity", df)]
    for label, d in samples:
        res, cells, main_tab, int_tab, ame = analyse(d, label, out)
        report[label] = res
        print(f"\n=== {label}: n={res['n_runs']}, positives={res['positives']} "
              f"({res['recommendation_rate']:.1%}), zero-positive cells={res['cells_with_zero_positives']}/{res['cells_observed']}")
        print("Main effects (Firth logistic):")
        print(main_tab.round(3).to_string(index=False))
        print("Average marginal effects (pp):")
        print(ame.to_string(index=False))
        print("Interaction LR test:", res["interaction_lr_test"])

    (out / "inference_report.json").write_text(json.dumps(report, indent=2))
    print(f"\nOutputs written to {out}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
