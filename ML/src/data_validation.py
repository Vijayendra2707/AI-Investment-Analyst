"""
Data quality checks from data_config.json -> quality_checks.

Usage: python -m ML.src.data_validation
Writes ML/data/manifests/validation_report.json.
"""

import pandas as pd

from ML.src.common import MANIFEST_DIR, load_config, logger, market_benchmarks, universe_entries, write_json
from ML.src.data_collection import load_series


def check_series(data: pd.DataFrame, checks: dict, min_years: float) -> dict:
    issues: dict = {}
    if checks.get("check_duplicate_dates") and data.index.duplicated().any():
        issues["duplicate_dates"] = int(data.index.duplicated().sum())
    if checks.get("check_nonpositive_prices"):
        bad = (data[["Open", "High", "Low", "Close", "Adj Close"]] <= 0).any(axis=1).sum()
        if bad:
            issues["nonpositive_price_rows"] = int(bad)
    if checks.get("check_zero_volume") and "Volume" in data:
        zero = int((data["Volume"] == 0).sum())
        if zero:
            issues["zero_volume_rows"] = zero
    limit = checks.get("flag_daily_moves_above_pct")
    if limit:
        moves = data["Adj Close"].pct_change().abs() * 100
        big = moves[moves > limit]
        if len(big):
            issues["large_daily_moves"] = {d.date().isoformat(): round(float(v), 1) for d, v in big.items()}
    if checks.get("check_missing_dates"):
        gaps = data.index.to_series().diff().dt.days
        long_gaps = gaps[gaps > 7]
        if len(long_gaps):
            issues["gaps_over_7_days"] = int(len(long_gaps))
    years = (data.index[-1] - data.index[0]).days / 365.25
    if years < min_years:
        issues["short_history_years"] = round(years, 1)
    return issues


def validate() -> dict:
    config = load_config("data_config")
    checks = config["quality_checks"]
    min_years = config["history_requirements"]["minimum_years"]

    report = {"stocks": {}, "benchmarks": {}, "missing": []}

    for entry in universe_entries():
        data = load_series(entry["ticker"])
        if data is None:
            report["missing"].append(entry["ticker"])
            continue
        issues = check_series(data, checks, min_years)
        if issues:
            report["stocks"][entry["ticker"]] = issues

    staleness = checks.get("max_benchmark_staleness_days", 5)
    for market, info in market_benchmarks().items():
        for symbol in (info["benchmark"], info["volatility_index"]):
            data = load_series(symbol, benchmark=True)
            if data is None:
                report["missing"].append(symbol)
                continue
            gap = data.index.to_series().diff().dt.days.max()
            if gap and gap > staleness + 2:  # weekends/holidays
                report["benchmarks"][symbol] = {"max_gap_days": int(gap)}

    report["summary"] = {
        "stocks_with_issues": len(report["stocks"]),
        "missing_series": len(report["missing"]),
        "short_history": sorted(t for t, i in report["stocks"].items() if "short_history_years" in i),
    }
    write_json(MANIFEST_DIR / "validation_report.json", report)
    logger.info("Validation: %s", report["summary"])
    return report


if __name__ == "__main__":
    validate()
