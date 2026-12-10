from app.analyst import backtest_demand, forecast, predict_demand
from app.analytics import Analytics, week_scope
from app.data.repository import Repository


def test_only_promote_trend_if_enough_history_and_holdout_improvement():
    rising = [80 + 4 * index for index in range(16)]
    method, scores = backtest_demand(rising)
    assert method == "trend"
    assert scores["trend"] == 0 < min(scores["mean"], scores["naive"])
    assert predict_demand(rising, method, 3) == 152
    assert "trend" not in backtest_demand(rising[-8:])[1]
    method, scores = backtest_demand([100] * 12)
    assert method == "naive" and scores["trend"] == scores["naive"] == 0


def test_seed_forecast_dated_rows_match_projection_receipt(tmp_path):
    repository = Repository(tmp_path / "forecast.sqlite3")
    analysis = Analytics(repository, week_scope(repository.dataset.as_of, 16))
    report = forecast(analysis, horizon=4)
    projection = analysis.evidence[-1]
    assert projection.sample_n == 16
    assert projection.value["trend_mae"] is not None
    assert report.charts[0].rows == projection.value["future_periods"]
    assert report.charts[0].data_kind == "projection"
    assert report.charts[0].period.start > analysis.period.end
    assert report.findings[0].evidence_ids == [projection.id]
