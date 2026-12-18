import pandas as pd
import pytest

from app.analytics.profiler import profile_dataframe


def _sample_dataframe() -> pd.DataFrame:
    base = pd.DataFrame(
        {
            "order_id": [1, 2, 3, 4],
            "amount": [10.0, 20.0, None, 40.0],
            "region": ["West", "East", "West", None],
            "order_date": ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"],
            "active": [True, False, True, True],
        }
    )
    return pd.concat([base, base.iloc[[0]]], ignore_index=True)


def test_profile_dataframe_computes_counts_missing_and_duplicates() -> None:
    profile = profile_dataframe(_sample_dataframe())

    assert profile["row_count"] == 5
    assert profile["column_count"] == 5
    assert profile["duplicate_row_count"] == 1
    assert [column["name"] for column in profile["columns"]] == [
        "order_id",
        "amount",
        "region",
        "order_date",
        "active",
    ]


def test_profile_dataframe_computes_numeric_statistics() -> None:
    profile = profile_dataframe(_sample_dataframe())
    columns = {column["name"]: column for column in profile["columns"]}

    amount = columns["amount"]
    assert amount["semantic_type"] == "numeric"
    assert amount["numeric_stats"] is not None
    numeric_stats = amount["numeric_stats"]
    assert numeric_stats["min"] == 10.0
    assert numeric_stats["max"] == 40.0
    assert numeric_stats["mean"] == pytest.approx(20.0)
    assert numeric_stats["median"] == pytest.approx(15.0)
    assert numeric_stats["std"] == pytest.approx(14.1421356)
    assert amount["missing_count"] == 1
    assert amount["missing_percentage"] == 20.0
    assert amount["unique_count"] == 3


def test_profile_dataframe_detects_categorical_and_date_like_columns() -> None:
    profile = profile_dataframe(_sample_dataframe())
    columns = {column["name"]: column for column in profile["columns"]}

    region = columns["region"]
    assert region["semantic_type"] == "categorical"
    assert region["missing_count"] == 1
    assert region["missing_percentage"] == 20.0
    assert region["categorical_stats"] == {
        "unique_count": 2,
        "top_values": [
            {"value": "West", "count": 3},
            {"value": "East", "count": 1},
        ],
    }

    order_date = columns["order_date"]
    assert order_date["date_like"] is True
    assert order_date["semantic_type"] == "datetime"

    active = columns["active"]
    assert active["semantic_type"] == "boolean"
    assert active["categorical_stats"] is not None
    assert active["categorical_stats"]["unique_count"] == 2


def test_profile_dataframe_handles_single_value_numeric_std() -> None:
    profile = profile_dataframe(pd.DataFrame({"value": [5.0]}))

    stats = profile["columns"][0]["numeric_stats"]
    assert stats is not None
    assert stats["min"] == 5.0
    assert stats["max"] == 5.0
    assert stats["std"] is None
