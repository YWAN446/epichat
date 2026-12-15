"""Pure functions over the daily series the child writes: thinning for the
wire, scaling to a real population, and the headline stats. Stats are always
computed from the full series; thinning is the last thing that happens."""
from __future__ import annotations

import math

COUNT_STATS = ("peak_infections", "peak_infectious", "total_infected", "total_deaths", "seeds_day0", "seeds", "imported",
               "peak_hospital", "peak_icu", "total_hospital", "total_icu")


def stride_for(n_points: int, max_points: int) -> int:
    if n_points <= 0 or max_points <= 0:
        return 1
    return max(1, math.ceil(n_points / max_points))


def thin(series: dict[str, list], max_points: int) -> dict[str, list]:
    n = len(series["day"])
    stride = stride_for(n, max_points)
    if stride == 1:
        return {key: list(values) for key, values in series.items()}
    keep = list(range(0, n, stride))
    if keep[-1] != n - 1:
        keep.append(n - 1)
    return {key: [values[i] for i in keep] for key, values in series.items()}


RATIO_SERIES = ("rt",)      # not counts: the same at any population


WHOLE_FROM = 1000.0         # from here a count is given as a whole number; below it, to two decimals


def scale_counts(values: list[float], factor: float) -> list[float]:
    """Counts at the real population's scale. A compartmental model's counts are not whole people: under a thousand they keep
    two decimals, so a slow epidemic's curve is drawn as the model has it (manual testing, 2026-12-15: tuberculosis near
    its threshold has under one new infection a day, which rounded to whole people drew as steps of 0 and 1). A whole
    value stays a whole number."""
    out = []
    for v in values:
        x = v * factor
        r = float(round(x)) if abs(x) >= WHOLE_FROM else round(x, 2)
        out.append(int(r) if r == int(r) else r)
    return out


def stats_from(series: dict[str, list], n_agents: int) -> dict:
    n_infected = series.get("n_infected") or series["n_infectious"]     # everyone infected (outputs.py); the infectious for a series without it
    peak_index = max(range(len(n_infected)), key=n_infected.__getitem__)
    deaths = series.get("cum_deaths")
    return {
        "peak_infections": int(round(n_infected[peak_index])),
        "peak_day": int(series["day"][peak_index]),
        "total_infected": int(round(series["cum_infections"][-1])),
        "total_deaths": int(round(deaths[-1])) if deaths else 0,
        "n_agents": n_agents,
        "sim_days": len(series["day"]),
    }


def scale_stats(stats: dict, pop_scale: float) -> dict:
    scaled = dict(stats)
    for key in COUNT_STATS:
        if key in stats:
            scaled[key] = int(round(stats[key] * pop_scale))
    if "by_age" in stats:                                      # people, infections and deaths of each age group
        scaled["by_age"] = {**stats["by_age"], **{key: [int(round(v * pop_scale)) for v in stats["by_age"][key]] for key in ("people", "infections", "deaths")}}
    if "posterior" in stats:                                   # the 95% range of each headline number over the fit's posterior
        scaled["posterior"] = {key: ([int(round(v * pop_scale)) for v in value] if key in COUNT_STATS else value) for key, value in stats["posterior"].items()}
    if "delivered" in stats:                                   # doses and treatments given, by intervention (round-1 spec 4)
        scaled["delivered"] = {name: int(round(n * pop_scale)) for name, n in stats["delivered"].items()}
    return scaled


def scaled_outcome(stats: dict, series: dict[str, list], pop_scale: float) -> tuple[dict, dict]:
    scaled_stats = scale_stats(stats, pop_scale)
    scaled_series = {
        key: (list(values) if key == "day" or key in RATIO_SERIES else scale_counts(values, pop_scale))
        for key, values in series.items()
    }
    return scaled_stats, scaled_series


def scaled_bands(bands: dict, day: list, pop_scale: float, max_points: int) -> dict:
    """The replicate bands scaled like the series and thinned on the same stride."""
    out = {}
    for key, band in bands.items():
        thinned = thin({"day": day, "p10": scale_counts(band["p10"], pop_scale), "p90": scale_counts(band["p90"], pop_scale)}, max_points)
        out[key] = {"p10": thinned["p10"], "p90": thinned["p90"]}
    return out
