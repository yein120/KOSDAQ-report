from __future__ import annotations

import math
import statistics
from dataclasses import dataclass
from datetime import date

from app.core.catalog import PERIODS
from app.providers.krx_client import ETFDailyRecord


TRADING_DAYS_PER_YEAR = 252
LIQUIDITY_OBSERVATION_DAYS = 20


@dataclass(frozen=True)
class MetricSet:
    return_pct: float
    volatility_pct: float
    max_drawdown_pct: float
    average_traded_value: float
    net_assets: float
    nav_gap_pct: float
    observation_start: date
    observation_end: date
    liquidity_observation_start: date

    def as_score_values(self) -> dict[str, float]:
        return {
            "return": self.return_pct,
            "volatility": self.volatility_pct,
            "max_drawdown": self.max_drawdown_pct,
            "average_traded_value": self.average_traded_value,
            "net_assets": self.net_assets,
            "nav_gap": self.nav_gap_pct,
        }


def period_years(period_id: str) -> int:
    for item in PERIODS:
        if item["id"] == period_id:
            return int(str(item["id"]).removesuffix("y"))
    raise ValueError("Unsupported investment period")


def _subtract_years(value: date, years: int) -> date:
    try:
        return value.replace(year=value.year - years)
    except ValueError:
        return value.replace(month=2, day=28, year=value.year - years)


def calculate_metrics(
    records: list[ETFDailyRecord],
    period_id: str,
    expected_start_date: date | None = None,
    market_dates: list[date] | None = None,
) -> MetricSet | None:
    ordered = sorted(records, key=lambda item: item.base_date)
    if not ordered:
        return None

    as_of = ordered[-1].base_date
    required_start = expected_start_date or _subtract_years(as_of, period_years(period_id))
    window = [item for item in ordered if required_start <= item.base_date <= as_of]
    if len(window) < 2:
        return None
    if expected_start_date is not None and window[0].base_date != expected_start_date:
        return None

    prices = [item.close for item in window]
    if any(price <= 0 or not math.isfinite(price) for price in prices):
        return None
    sessions = sorted(set(market_dates or [item.base_date for item in ordered]))
    session_index = {session: index for index, session in enumerate(sessions)}
    daily_returns = [
        current.close / previous.close - 1
        for previous, current in zip(window, window[1:])
        if session_index.get(current.base_date, -2) - session_index.get(previous.base_date, -1) == 1
    ]
    if len(daily_returns) < 2:
        return None

    return_pct = (prices[-1] / prices[0] - 1) * 100
    volatility_pct = statistics.stdev(daily_returns) * math.sqrt(TRADING_DAYS_PER_YEAR) * 100
    peak = prices[0]
    worst_drawdown = 0.0
    for price in prices:
        peak = max(peak, price)
        worst_drawdown = max(worst_drawdown, 1 - price / peak)

    liquidity_dates = sessions[-LIQUIDITY_OBSERVATION_DAYS:]
    by_date = {item.base_date: item for item in ordered}
    liquidity_window = [by_date.get(session) for session in liquidity_dates]
    if len(liquidity_window) < LIQUIDITY_OBSERVATION_DAYS or any(
        item is None or item.traded_value is None for item in liquidity_window
    ):
        return None
    average_traded_value = statistics.fmean(
        item.traded_value for item in liquidity_window if item is not None and item.traded_value is not None
    )

    latest = ordered[-1]
    if latest.net_assets is None or latest.nav is None or latest.nav <= 0:
        return None
    nav_gap_pct = abs(latest.close - latest.nav) / latest.nav * 100
    values = [return_pct, volatility_pct, worst_drawdown * 100, average_traded_value, latest.net_assets, nav_gap_pct]
    if any(not math.isfinite(value) for value in values):
        return None

    return MetricSet(
        return_pct=return_pct,
        volatility_pct=volatility_pct,
        max_drawdown_pct=worst_drawdown * 100,
        average_traded_value=average_traded_value,
        net_assets=latest.net_assets,
        nav_gap_pct=nav_gap_pct,
        observation_start=window[0].base_date,
        observation_end=as_of,
        liquidity_observation_start=liquidity_window[0].base_date,
    )
