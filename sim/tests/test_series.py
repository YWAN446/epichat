from series import scale_counts, scale_stats, scaled_outcome, stats_from, stride_for, thin


def _series(n: int) -> dict:
    return {
        "day": list(range(n)),
        "n_infected": [float(i % 7) for i in range(n)],
        "cum_infections": [float(i * 2) for i in range(n)],
        "cum_deaths": [float(i // 10) for i in range(n)],
    }


def test_stride_for_is_ceil_and_at_least_one():
    assert stride_for(10, 2000) == 1
    assert stride_for(2000, 2000) == 1
    assert stride_for(2001, 2000) == 2
    assert stride_for(7301, 2000) == 4
    assert stride_for(0, 2000) == 1


def test_thin_short_series_is_identity():
    s = _series(31)
    assert thin(s, 2000) == s


def test_thin_one_point():
    s = _series(1)
    assert thin(s, 2000) == s


def test_thin_keeps_stride_points_and_the_last_day_without_duplicates():
    s = _series(7301)
    out = thin(s, 2000)
    assert len(out["day"]) <= 2000 + 1
    assert out["day"][0] == 0 and out["day"][-1] == 7300
    assert out["day"][1] == 4
    assert len(set(out["day"])) == len(out["day"])
    for key in s:
        assert len(out[key]) == len(out["day"])
    assert out["cum_infections"][-1] == s["cum_infections"][-1]


def test_thin_last_index_appears_exactly_once_whether_or_not_it_is_on_the_stride():
    off = thin(_series(4000), 2000)    # stride 2; last index 3999 is not on the stride -> appended
    assert off["day"][-1] == 3999 and off["day"][-2] == 3998
    on = thin(_series(3999), 2000)     # stride 2; last index 3998 is on the stride -> not appended twice
    assert on["day"][-1] == 3998 and on["day"][-2] == 3996
    assert len(on["day"]) == 2000


def test_scale_counts_rounds_and_identity_at_one():
    assert scale_counts([1.0, 2.0], 2419.6) == [2420, 4839]
    # under a thousand a count keeps two decimals (manual testing, 2026-12-15: a slow epidemic's new infections drew as steps)
    out = scale_counts([1.0, 2.4, 2.456, 0.004, 0.4, 999.994, 999.996, 1000.4, 1234.5678, 0.0], 1.0)
    assert out == [1, 2.4, 2.46, 0, 0.4, 999.99, 1000, 1000, 1235, 0]
    assert [type(v) for v in out] == [int, float, float, int, float, float, int, int, int, int]
    assert scale_counts([3.0, 7.0], 5.29) == [15.87, 37.03]         # agents at a scale: the people they stand for
    assert scale_counts([0.37] * 3, 1.0) == [0.37] * 3              # under one a day stays under one, not 0


def test_stats_from_uses_the_full_series():
    s = _series(31)
    stats = stats_from(s, n_agents=500)
    assert stats == {
        "peak_infections": 6, "peak_day": 6, "total_infected": 60, "total_deaths": 3,
        "n_agents": 500, "sim_days": 31,
    }


def test_stats_from_without_deaths_series():
    s = _series(5)
    del s["cum_deaths"]
    assert stats_from(s, 10)["total_deaths"] == 0


def test_scaled_outcome_scales_counts_only():
    s = _series(3)
    stats = stats_from(s, 10)
    scaled_stats, scaled_series = scaled_outcome(stats, s, 100.0)
    assert scaled_stats["peak_infections"] == stats["peak_infections"] * 100
    assert scaled_stats["peak_day"] == stats["peak_day"]
    assert scaled_stats["n_agents"] == 10 and scaled_stats["sim_days"] == 3
    assert scaled_series["day"] == [0, 1, 2]
    assert scaled_series["cum_infections"] == [0, 200, 400]
    assert scaled_outcome(stats, s, 1.0)[0] == stats


def test_stats_from_reads_n_infected_with_the_n_infectious_fallback():
    s = _series(31)
    renamed = dict(s)
    renamed["n_infectious"] = renamed.pop("n_infected")
    assert stats_from(renamed, 500) == stats_from(s, 500)
    both = dict(s, n_infectious=[0.0] * 31)                # everyone infected decides the peak, not the infectious
    assert stats_from(both, 500)["peak_infections"] == stats_from(s, 500)["peak_infections"] > 0


def test_scale_stats_scales_the_seed_counts_and_leaves_days_alone():
    scaled = scale_stats({"seeds": 3, "seeds_day0": 2, "imported": 4, "peak_day": 7, "total_infected": 10}, 100)
    assert scaled == {"seeds": 300, "seeds_day0": 200, "imported": 400, "peak_day": 7, "total_infected": 1000}


def test_scale_stats_scales_delivered():
    """Round-1 spec 4: doses and treatments scale like the other counts."""
    assert scale_stats({"delivered": {"vaccine_0": 50, "treatment_1": 3}}, 200.0)["delivered"] == {"vaccine_0": 10_000, "treatment_1": 600}

def test_scale_stats_scales_the_counts_of_the_posterior_ranges_and_leaves_days_alone():
    posterior = {"n": 100, "level": 95, "of": ["r0"], "peak_infections": [10, 20], "peak_day": [60, 70], "total_infected": [100, 150], "total_deaths": [1, 2]}
    assert scale_stats({"posterior": posterior}, 50)["posterior"] == {
        "n": 100, "level": 95, "of": ["r0"], "peak_infections": [500, 1000], "peak_day": [60, 70], "total_infected": [5000, 7500], "total_deaths": [50, 100]}
