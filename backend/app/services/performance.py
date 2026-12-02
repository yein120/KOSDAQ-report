from __future__ import annotations

import calendar
import math
from datetime import date

from app.providers.krx_client import ETFDailyRecord

RETURN_MONTHS = (1, 3, 6, 9, 12)

def subtract_months(value: date, months: int) -> date:
    total = value.year * 12 + value.month - 1 - months
    year, month = divmod(total, 12)
    month += 1
    return date(year, month, min(value.day, calendar.monthrange(year, month)[1]))

def cumulative_returns(records: list[ETFDailyRecord], as_of: date, market_dates: list[date]) -> list[dict]:
    """Calendar-month price returns; use the market session on/before the anchor.

    A missing ETF price on that exact session is unavailable, never interpolated.
    Distribution reinvestment and split adjustments are not included in raw KRX closes.
    """
    prices = {item.base_date: item.close for item in records}
    sessions = sorted(set(day for day in market_dates if day <= as_of))
    end_price = prices.get(as_of)
    result = []
    for months in RETURN_MONTHS:
        target = subtract_months(as_of, months)
        anchor = next((day for day in reversed(sessions) if day <= target), None)
        start_price = prices.get(anchor) if anchor else None
        valid = bool(start_price and end_price and math.isfinite(start_price) and math.isfinite(end_price) and start_price > 0 and end_price > 0)
        result.append({"months": months, "value": round((end_price / start_price - 1) * 100, 4) if valid else None,
                       "start_date": anchor.isoformat() if anchor else None, "end_date": as_of.isoformat(),
                       "status": "available" if valid else "insufficient_history"})
    return result
