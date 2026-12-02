from __future__ import annotations

from app.core.catalog import METRIC_DIRECTIONS, PROFILE_WEIGHTS
from app.services.metrics_service import MetricSet


def _percentile_scores(values: dict[str, float], direction: str) -> dict[str, float]:
    ordered = sorted(values.items(), key=lambda pair: pair[1], reverse=direction == "higher")
    scores: dict[str, float] = {}
    index = 0
    count = len(ordered)
    while index < count:
        end = index + 1
        while end < count and ordered[end][1] == ordered[index][1]:
            end += 1
        average_position = (index + end - 1) / 2
        score = 50.0 if count == 1 else 100.0 * (1 - average_position / (count - 1))
        for item_index in range(index, end):
            scores[ordered[item_index][0]] = score
        index = end
    return scores


def rank_metrics(metrics_by_code: dict[str, MetricSet], risk_profile_id: str) -> dict[str, float]:
    weights = PROFILE_WEIGHTS[risk_profile_id]
    ids = list(METRIC_DIRECTIONS)
    component_scores: dict[str, dict[str, float]] = {}
    for metric_id, direction in METRIC_DIRECTIONS.items():
        values = {code: metric.as_score_values()[metric_id] for code, metric in metrics_by_code.items()}
        component_scores[metric_id] = _percentile_scores(values, direction)

    final_scores: dict[str, float] = {}
    for code in metrics_by_code:
        final_scores[code] = sum(
            component_scores[metric_id][code] * weight
            for metric_id, weight in zip(ids, weights, strict=True)
        )
    return final_scores


def sort_codes(codes: list[str], metrics_by_code: dict[str, MetricSet], scores: dict[str, float]) -> list[str]:
    return sorted(
        codes,
        key=lambda code: (
            -scores[code],
            metrics_by_code[code].max_drawdown_pct,
            metrics_by_code[code].volatility_pct,
            code,
        ),
    )
