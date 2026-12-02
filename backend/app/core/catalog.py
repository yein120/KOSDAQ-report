from __future__ import annotations


OPTIONS_VERSION = "v2.0.0"
RULE_VERSION = "v2.0.0"
THEME_MAPPING_VERSION = "v2.0.0"

PERIODS = [
    {"id": "1y", "label": "1년"},
    {"id": "3y", "label": "3년"},
    {"id": "5y", "label": "5년"},
]

from app.core.taxonomy import CATEGORIES, GROUPS

THEMES = CATEGORIES

RISK_PROFILES = [
    {"id": "conservative", "label": "안정형"},
    {"id": "balanced", "label": "균형형"},
    {"id": "growth", "label": "성장형"},
    {"id": "aggressive", "label": "공격투자형"},
]

# Metric order: return, volatility, max drawdown, traded value, net assets, NAV gap.
PROFILE_WEIGHTS: dict[str, tuple[float, ...]] = {
    "conservative": (0.10, 0.25, 0.25, 0.15, 0.10, 0.15),
    "balanced": (0.20, 0.20, 0.20, 0.15, 0.10, 0.15),
    "growth": (0.30, 0.15, 0.15, 0.15, 0.10, 0.15),
    "aggressive": (0.35, 0.10, 0.10, 0.15, 0.10, 0.15),
}

METRIC_DIRECTIONS = {
    "return": "higher",
    "volatility": "lower",
    "max_drawdown": "lower",
    "average_traded_value": "higher",
    "net_assets": "higher",
    "nav_gap": "lower",
}


def get_catalog() -> dict[str, object]:
    return {
        "options_version": OPTIONS_VERSION,
        "category_groups": GROUPS,
        "themes": [{key: item[key] for key in ("id", "label", "group", "description")} for item in THEMES],
        "risk_profiles": [{"id": item["id"], "label": item["label"]} for item in RISK_PROFILES],
    }
