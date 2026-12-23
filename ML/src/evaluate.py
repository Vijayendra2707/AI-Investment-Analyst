"""
Ranking metrics (model_config.evaluation.ranking) with honest uncertainty.

Daily ICs over a 20-day horizon overlap heavily, so confidence intervals use
only every h-th date (non-overlapping), per market.
"""

import numpy as np
import pandas as pd
from scipy import stats


def daily_ic(frame: pd.DataFrame, score: str, outcome: str = "fwd_excess_return") -> pd.DataFrame:
    """Spearman IC per (date, market) between a score and the realized outcome."""

    def ic(group: pd.DataFrame) -> float:
        g = group[[score, outcome]].dropna()
        if len(g) < 5 or g[score].nunique() < 2:
            return np.nan
        return stats.spearmanr(g[score], g[outcome]).statistic

    return frame.groupby(["market", "date"]).apply(ic, include_groups=False).rename("ic").reset_index()


def quintile_spread(frame: pd.DataFrame, score: str, outcome: str = "fwd_excess_return") -> pd.DataFrame:
    """Top-minus-bottom quintile mean outcome per (date, market)."""

    def spread(group: pd.DataFrame) -> float:
        g = group[[score, outcome]].dropna()
        if len(g) < 10 or g[score].nunique() < 5:
            return np.nan
        q = pd.qcut(g[score].rank(method="first"), 5, labels=False)
        return g[outcome][q == 4].mean() - g[outcome][q == 0].mean()

    return frame.groupby(["market", "date"]).apply(spread, include_groups=False).rename("spread").reset_index()


def _non_overlapping(series: pd.DataFrame, horizon: int) -> pd.DataFrame:
    return series.sort_values("date").iloc[::horizon]


def summarize(frame: pd.DataFrame, score: str, horizon: int) -> dict:
    """Per-market IC / spread statistics; CIs from non-overlapping dates."""
    ics = daily_ic(frame, score)
    spreads = quintile_spread(frame, score)
    out = {}
    for market in sorted(frame["market"].unique()):
        m_ic = ics[ics["market"] == market].dropna()
        m_sp = spreads[spreads["market"] == market].dropna()
        sample = _non_overlapping(m_ic, horizon)["ic"]
        sp_sample = _non_overlapping(m_sp, horizon)["spread"]
        n = len(sample)
        mean = float(sample.mean()) if n else np.nan
        se = float(sample.std(ddof=1) / np.sqrt(n)) if n > 1 else np.nan
        out[market] = {
            "mean_ic": round(float(m_ic["ic"].mean()), 4) if len(m_ic) else None,
            "mean_ic_non_overlapping": round(mean, 4) if n else None,
            "ic_95ci": [round(mean - 1.96 * se, 4), round(mean + 1.96 * se, 4)] if n > 1 else None,
            "ic_information_ratio": round(float(sample.mean() / sample.std(ddof=1)), 3) if n > 1 and sample.std() > 0 else None,
            "pct_positive_ic": round(float((m_ic["ic"] > 0).mean()), 3) if len(m_ic) else None,
            "quintile_spread": round(float(sp_sample.mean()), 4) if len(sp_sample) else None,
            "independent_periods": n,
        }
    return out


def backtest_top_quintile(frame: pd.DataFrame, score: str, horizon: int, cost_bps: dict) -> dict:
    """
    Long the top score quintile per market, equal weight, rebalanced every
    `horizon` sessions (non-overlapping). Trades at next open (exec_return).
    Compared with an equal-weight long of the whole universe, so the result
    is the stock-selection edge, net of round-trip costs on turnover.
    """
    results = {}
    for market, data in frame.groupby("market"):
        dates = sorted(data["date"].unique())[::horizon]
        held: set = set()
        rows = []
        for date in dates:
            day = data[data["date"] == date].dropna(subset=[score, "exec_return"])
            if len(day) < 10:
                continue
            q = pd.qcut(day[score].rank(method="first"), 5, labels=False)
            top = day[q == 4]
            names = set(top["ticker"])
            turnover = 1.0 if not held else len(names - held) / max(len(names), 1)
            cost = turnover * cost_bps.get(market, 20) / 10_000
            rows.append({
                "date": date,
                "portfolio": top["exec_return"].mean() - cost,
                "universe": day["exec_return"].mean(),
                "turnover": turnover,
            })
            held = names
        if not rows:
            continue
        r = pd.DataFrame(rows)
        active = r["portfolio"] - r["universe"]
        periods_per_year = 252 / horizon
        equity = (1 + active).cumprod()
        results[market] = {
            "periods": len(r),
            "annualized_active_return": round(float((1 + active.mean()) ** periods_per_year - 1), 4),
            "active_sharpe": round(float(active.mean() / active.std(ddof=1) * np.sqrt(periods_per_year)), 3) if active.std() > 0 else None,
            "hit_rate": round(float((active > 0).mean()), 3),
            "max_drawdown_active": round(float((equity / equity.cummax() - 1).min()), 4),
            "mean_turnover": round(float(r["turnover"].mean()), 3),
            "cost_bps_round_trip": cost_bps.get(market),
        }
    return results
