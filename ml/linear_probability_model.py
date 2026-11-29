"""
Linear probability model (LPM) for Quicksilver recommendation.
Stakeholder request: "a coefficient for each factor" that reads directly as a
percentage point effect. Complements the Firth logistic model (primary).

Usage: python linear_probability_model.py <modeling_dataset.csv> <out_dir>
OLS with HC3 heteroskedasticity robust standard errors (binary outcome).
"""
import sys, json
from pathlib import Path
import numpy as np, pandas as pd
from scipy import stats

FACTORS = ["apr_high", "simplicity_high", "fee_high", "rewards_high"]
TERM = {"apr_high": "f_apr", "simplicity_high": "f_simple", "fee_high": "f_fee", "rewards_high": "f_rewards"}

def ols_hc3(X, y):
    XtX_inv = np.linalg.inv(X.T @ X)
    beta = XtX_inv @ X.T @ y
    resid = y - X @ beta
    h = np.einsum("ij,jk,ik->i", X, XtX_inv, X)
    meat = (X * (resid / (1 - h))[:, None] ** 2).T @ X
    cov = XtX_inv @ meat @ XtX_inv
    return beta, np.sqrt(np.diag(cov)), resid

def main(csv, out):
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    d = pd.read_csv(csv)
    d = d[d["rec_prompt_version"] == "v2"]
    y = d["quicksilver_recommended"].to_numpy(float)
    X = np.column_stack([np.ones(len(d))] + [d[f].to_numpy(float) for f in FACTORS])
    beta, se, resid = ols_hc3(X, y)
    dfree = len(y) - X.shape[1]
    t = beta / se
    p = 2 * stats.t.sf(np.abs(t), dfree)
    crit = stats.t.ppf(0.975, dfree)
    names = ["intercept"] + FACTORS
    tab = pd.DataFrame({"term": names, "coef_pp": 100 * beta, "se_pp": 100 * se,
                        "ci_low_pp": 100 * (beta - crit * se), "ci_high_pp": 100 * (beta + crit * se), "p_value": p})
    fitted = X @ beta
    tab.round(4).to_csv(out / "lpm_main_v2_primary.csv", index=False)
    summary = {"n": int(len(y)), "r_squared": float(1 - resid.var() / y.var()),
               "fitted_outside_0_1": int(((fitted < 0) | (fitted > 1)).sum()),
               "note": "LPM is a robustness check and stakeholder readable summary; Firth logistic remains primary."}
    (out / "lpm_summary.json").write_text(json.dumps(summary, indent=2))
    print(tab.round(3).to_string(index=False)); print(summary)
    return tab

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
