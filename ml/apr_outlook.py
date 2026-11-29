"""
APR Outlook: rate path scenarios and an industry APR forecast, built on public Federal Reserve data.

Why this design (and not "predict tomorrow's card APR"):
  Card APRs are variable: APR = prime rate + issuer margin. Prime moves only at FOMC decisions,
  so a daily APR forecast is a random walk that is right ~99% of days and says nothing.
  We therefore (1) project each card's APR structurally under FOMC scenarios, and
  (2) forecast the industry average APR quarterly with a backtested statistical model.

Inputs (download from FRED, CSV):
  DPRIME.csv          Bank prime loan rate, daily        https://fred.stlouisfed.org/series/DPRIME
  TERMCBCCALLNS.csv   Credit card APR, all accounts, quarterly  https://fred.stlouisfed.org/series/TERMCBCCALLNS

Usage:
  python apr_outlook.py DPRIME.csv TERMCBCCALLNS.csv <out_dir> [sql_out]

Outputs:
  industry_forecast.csv, backtest.csv, passthrough.json, and a SQL migration (default sql/010_apr_outlook.sql)
  that loads the macro series, forecasts, backtest and the FOMC calendar. Card scenarios are computed in SQL
  (view afi.v_apr_scenarios) from verified rates, so they update whenever a verified rate changes.
"""
import sys, json, warnings
from pathlib import Path
import numpy as np, pandas as pd
from statsmodels.tsa.holtwinters import ExponentialSmoothing
from statsmodels.tsa.arima.model import ARIMA
import statsmodels.api as sm

warnings.filterwarnings("ignore")
H = 4                     # quarters ahead
BACKTEST_ORIGINS = 24     # rolling origins, reduced automatically when history is short
START = "2010-01-01"      # estimation window start

# FOMC decision days (Federal Reserve, revised schedule announced Nov 12 2026; Oct 2027 is strategy only).
FOMC = ["2026-12-09", "2027-01-27", "2027-03-17", "2027-04-28", "2027-06-09",
        "2027-07-28", "2027-09-15", "2027-11-17"]


def read_fred(path):
    d = pd.read_csv(path)
    d.columns = ["date", "value"]
    d["date"] = pd.to_datetime(d["date"])
    d["value"] = pd.to_numeric(d["value"], errors="coerce")
    return d.dropna()


def models(train_y, train_x):
    """Candidate forecasters; each returns (point, lo80, hi80, lo95, hi95) arrays for H steps."""
    out = {}
    last = train_y.iloc[-1]
    sd = train_y.diff().dropna().std()
    steps = np.arange(1, H + 1)
    out["naive"] = (np.repeat(last, H), last - 1.2816 * sd * np.sqrt(steps), last + 1.2816 * sd * np.sqrt(steps),
                    last - 1.96 * sd * np.sqrt(steps), last + 1.96 * sd * np.sqrt(steps))
    ets = ExponentialSmoothing(train_y.values, trend="add", damped_trend=True).fit()
    p = ets.forecast(H)
    res_sd = np.std(ets.resid, ddof=1)
    out["ets_damped"] = (p, p - 1.2816 * res_sd * np.sqrt(steps), p + 1.2816 * res_sd * np.sqrt(steps),
                         p - 1.96 * res_sd * np.sqrt(steps), p + 1.96 * res_sd * np.sqrt(steps))
    ar = ARIMA(train_y.values, order=(1, 1, 0), exog=train_x.values).fit()
    fx = np.repeat(train_x.values[-1], H)          # prime held flat over the horizon (no-change scenario)
    f = ar.get_forecast(H, exog=fx)
    ci80, ci95 = f.conf_int(alpha=0.20), f.conf_int(alpha=0.05)
    out["arimax_prime"] = (f.predicted_mean, ci80[:, 0], ci80[:, 1], ci95[:, 0], ci95[:, 1])
    return out


def main(prime_csv, ind_csv, out, sql_out="sql/010_apr_outlook.sql"):
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    prime = read_fred(prime_csv)
    ind = read_fred(ind_csv)
    pq = prime.set_index("date")["value"].resample("QS").mean()
    iq = ind.set_index("date")["value"]
    iq.index = iq.index.to_period("Q").to_timestamp()
    df = pd.concat({"apr": iq, "prime": pq}, axis=1).dropna()
    df = df[df.index >= START]

    # Pass-through: quarterly change in industry APR on change in prime (HC3).
    d = df.diff().dropna()
    pt = sm.OLS(d["apr"], sm.add_constant(d["prime"])).fit(cov_type="HC3")
    passthrough = {"beta": float(pt.params["prime"]), "se": float(pt.bse["prime"]),
                   "ci_low": float(pt.conf_int().loc["prime", 0]), "ci_high": float(pt.conf_int().loc["prime", 1]),
                   "r2": float(pt.rsquared), "n_quarters": int(len(d)),
                   "window": f"{d.index.min().date()} to {d.index.max().date()}"}

    # Rolling origin backtest, h = 1..H. Keep at least 10 quarters for the first fit.
    rows = []
    n = len(df)
    n_origins = max(4, min(BACKTEST_ORIGINS, n - H - 10))
    for origin in range(n - n_origins - H, n - H):
        tr = df.iloc[: origin + 1]
        fc = models(tr["apr"], tr["prime"])
        for name, (p, *_rest) in fc.items():
            for h in range(H):
                actual = df["apr"].iloc[origin + 1 + h]
                rows.append({"model": name, "h": h + 1, "origin": df.index[origin].date(),
                             "error": float(p[h] - actual)})
    bt = pd.DataFrame(rows)
    summ = (bt.assign(abs_err=bt.error.abs(), sq=bt.error ** 2)
              .groupby(["model", "h"]).agg(mae=("abs_err", "mean"), rmse=("sq", lambda s: float(np.sqrt(s.mean()))),
                                          n=("error", "size")).reset_index())
    naive = summ[summ.model == "naive"].set_index("h")["mae"]
    summ["skill_vs_naive"] = 1 - summ["mae"] / summ["h"].map(naive)
    best = summ.groupby("model")["mae"].mean().idxmin()

    # Final forecast with the best model, fit on all data.
    fc = models(df["apr"], df["prime"])[best]
    last_q = df.index.max()
    qs = pd.date_range(last_q, periods=H + 1, freq="QS")[1:]
    fore = pd.DataFrame({"quarter": qs.date, "point": fc[0], "lo80": fc[1], "hi80": fc[2],
                         "lo95": fc[3], "hi95": fc[4], "model": best})

    summ.to_csv(out / "apr_backtest.csv", index=False)
    fore.to_csv(out / "apr_industry_forecast.csv", index=False)
    meta = {"best_model": best, "passthrough": passthrough, "last_observed_quarter": str(last_q.date()),
            "last_industry_apr": float(df["apr"].iloc[-1]), "last_prime": float(prime["value"].iloc[-1]),
            "last_prime_date": str(prime["date"].iloc[-1].date()), "h_quarters": H,
            "backtest_origins": n_origins, "quarters_used": n}
    json.dump(meta, open(out / "apr_outlook_summary.json", "w"), indent=2)

    # Prime is a step series: store only change points (prime_on() looks up the latest value on or before a date).
    pc = prime[prime["value"].ne(prime["value"].shift())]
    pc = pd.concat([pc, prime.tail(1)]).drop_duplicates("date")
    write_sql(sql_out, pc[pc.date >= "1990-01-01"], ind[ind.date >= "2010-01-01"], fore, summ, passthrough, best)
    print(json.dumps(meta, indent=2)); print(summ.round(3).to_string(index=False)); print(fore.round(3).to_string(index=False))


def write_sql(path, prime, ind, fore, summ, pt, best):
    v = lambda r: f"('{r.date.date()}', {r.value:.4f})"
    prime_vals = ",\n".join("  ('DPRIME', " + v(r)[1:] for r in prime.itertuples())
    ind_vals = ",\n".join("  ('TERMCBCCALLNS', " + v(r)[1:] for r in ind.itertuples())
    f_vals = ",\n".join(f"  ('{r.quarter}', {r.point:.4f}, {r.lo80:.4f}, {r.hi80:.4f}, {r.lo95:.4f}, {r.hi95:.4f})"
                        for r in fore.itertuples())
    b_vals = ",\n".join(f"  ('{r.model}', {r.h}, {r.mae:.4f}, {r.rmse:.4f}, {r.skill_vs_naive:.4f}, {r.n})"
                        for r in summ.itertuples())
    fomc = ",\n".join(f"  ('{d}')" for d in FOMC)
    sql = f"""-- 010 APR Outlook: public Federal Reserve series, FOMC scenarios, backtested industry forecast.
-- Generated by ml/apr_outlook.py. Sources: FRED DPRIME (daily prime rate), FRED TERMCBCCALLNS (quarterly card APR).
-- Card APR = prime + margin. Margins are derived from VERIFIED rates only; scenarios are deterministic.
-- Idempotent.

create table if not exists afi.macro_series (
  series_id text not null, obs_date date not null, value numeric(8,4) not null,
  source text not null default 'FRED', primary key (series_id, obs_date));

create table if not exists afi.fomc_calendar (decision_date date primary key);

create table if not exists afi.industry_apr_forecast (
  quarter date primary key, point numeric(8,4) not null,
  lo80 numeric(8,4), hi80 numeric(8,4), lo95 numeric(8,4), hi95 numeric(8,4),
  model text not null default '{best}', generated_at timestamptz not null default now());

create table if not exists afi.forecast_backtest (
  model text not null, horizon_q smallint not null, mae numeric(8,4), rmse numeric(8,4),
  skill_vs_naive numeric(8,4), n_origins int, primary key (model, horizon_q));

create table if not exists afi.rate_passthrough (
  id smallint primary key default 1 check (id = 1), beta numeric(8,4), se numeric(8,4),
  ci_low numeric(8,4), ci_high numeric(8,4), r2 numeric(8,4), n_quarters int, window_label text);

insert into afi.macro_series (series_id, obs_date, value) values
{prime_vals},
{ind_vals}
on conflict (series_id, obs_date) do update set value = excluded.value;

insert into afi.fomc_calendar (decision_date) values
{fomc}
on conflict do nothing;

insert into afi.industry_apr_forecast (quarter, point, lo80, hi80, lo95, hi95) values
{f_vals}
on conflict (quarter) do update set point = excluded.point, lo80 = excluded.lo80, hi80 = excluded.hi80,
  lo95 = excluded.lo95, hi95 = excluded.hi95, generated_at = now();

insert into afi.forecast_backtest (model, horizon_q, mae, rmse, skill_vs_naive, n_origins) values
{b_vals}
on conflict (model, horizon_q) do update set mae = excluded.mae, rmse = excluded.rmse,
  skill_vs_naive = excluded.skill_vs_naive, n_origins = excluded.n_origins;

insert into afi.rate_passthrough values (1, {pt['beta']:.4f}, {pt['se']:.4f}, {pt['ci_low']:.4f}, {pt['ci_high']:.4f},
  {pt['r2']:.4f}, {pt['n_quarters']}, '{pt['window']}')
on conflict (id) do update set beta = excluded.beta, se = excluded.se, ci_low = excluded.ci_low,
  ci_high = excluded.ci_high, r2 = excluded.r2, n_quarters = excluded.n_quarters, window_label = excluded.window_label;

-- Prime in effect on any date.
create or replace function afi.prime_on(p_date date) returns numeric language sql stable as $$
  select value from afi.macro_series where series_id = 'DPRIME' and obs_date <= p_date
  order by obs_date desc limit 1 $$;

-- Issuer margin over prime, from verified rates only.
create or replace view afi.v_card_margins as
select a.product_id, p.issuer, p.product_name, a.observation_date, a.purchase_apr_min,
       afi.prime_on(a.observation_date) as prime_at_observation,
       a.purchase_apr_min - afi.prime_on(a.observation_date) as margin
  from afi.v_latest_product_attributes a join afi.products p using (product_id);

-- Card APR under FOMC scenarios: each step is a move at the next k decision dates.
create or replace view afi.v_apr_scenarios as
with s(scenario, step_bps, label) as (values
  ('HOLD', 0, 'No change'), ('CUT_25', -25, 'Cut 25 bps at each of the next two decisions'),
  ('HIKE_25', 25, 'Hike 25 bps at each of the next two decisions')),
cal as (select decision_date, row_number() over (order by decision_date) as k
          from afi.fomc_calendar where decision_date > current_date),
latest as (select afi.prime_on(current_date) as prime_now)
select s.scenario, s.label, c.decision_date, c.k, m.product_id, m.issuer, m.product_name, m.margin,
       greatest(l.prime_now + s.step_bps / 100.0 * least(c.k, 2), 0) as prime_projected,
       round(greatest(l.prime_now + s.step_bps / 100.0 * least(c.k, 2), 0) + m.margin, 3) as apr_projected,
       rank() over (partition by s.scenario, c.decision_date
                    order by greatest(l.prime_now + s.step_bps / 100.0 * least(c.k, 2), 0) + m.margin desc) as rank_highest
  from s cross join cal c cross join latest l cross join afi.v_card_margins m;
-- Scenario moves are capped at two meetings (50 bps total), a conservative band for a 12 month view.

grant select on afi.macro_series, afi.fomc_calendar, afi.industry_apr_forecast, afi.forecast_backtest,
  afi.rate_passthrough, afi.v_card_margins, afi.v_apr_scenarios to afi_app, afi_mcp_readonly, afi_n8n;
grant execute on function afi.prime_on(date) to afi_app, afi_mcp_readonly, afi_n8n;
revoke execute on function afi.prime_on(date) from public;

-- Verification (AFI 64):
-- select * from afi.v_card_margins order by margin desc;
-- select scenario, decision_date, product_id, apr_projected, rank_highest from afi.v_apr_scenarios where product_id = 'capone_quicksilver' order by 1, 2;
-- select * from afi.forecast_backtest order by horizon_q, mae;
"""
    Path(path).write_text(sql)


if __name__ == "__main__":
    main(*sys.argv[1:])
