"""Regression tests for code-review findings on the multi-dataset workspace branch."""

from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.analytics.engine import classify_dtype
from app.core.config import Settings


def _upload(client: TestClient, name: str, body: bytes, mime: str = "text/csv") -> dict:  # type: ignore[type-arg]
    r = client.post("/api/v1/datasets", files={"file": (name, body, mime)})
    assert r.status_code == 201, r.text
    return r.json()  # type: ignore[no-any-return]


@pytest.mark.parametrize(
    ("dtype", "kind"),
    [("DATE", "temporal"), ("TIMESTAMP", "temporal"), ("TIMESTAMP WITH TIME ZONE", "temporal"),
     ("TIME", "text"), ("TIME WITH TIME ZONE", "text")],
)
def test_classify_dtype_time_of_day_is_not_temporal(dtype: str, kind: str) -> None:
    assert classify_dtype(dtype) == kind


def test_time_column_does_not_hide_date_trend_suggestion(client: TestClient) -> None:
    body = b"order_time,order_date,revenue\n12:30:00,2024-01-05,10\n13:00:00,2024-02-05,20\n"
    ds = _upload(client, "t.csv", body)
    kinds = {c["name"]: c["kind"] for c in ds["columns"]}
    assert kinds["order_time"] == "text" and kinds["order_date"] == "temporal"
    charts = client.get(f"/api/v1/datasets/{ds['id']}/charts/suggestions").json()["charts"]
    line = next(c for c in charts if c["chart_type"] == "line")
    assert line["x_field"] == "order_date"
    bad = client.post(
        f"/api/v1/datasets/{ds['id']}/charts",
        json={"chart_type": "line", "x_field": "order_time", "y_field": "revenue",
              "time_grain": "month"},
    )
    assert bad.status_code == 422


def test_time_series_keeps_most_recent_buckets_in_order(client: TestClient) -> None:
    lines = ["day,v"] + [f"2024-{m:02d}-01,{m}" for m in range(1, 13)]
    ds = _upload(client, "ts.csv", ("\n".join(lines) + "\n").encode())
    r = client.post(
        f"/api/v1/datasets/{ds['id']}/charts",
        json={"chart_type": "line", "x_field": "day", "y_field": "v", "time_grain": "month",
              "limit": 3},
    ).json()
    assert [p["x"] for p in r["data"]] == ["2024-10", "2024-11", "2024-12"]
    assert r["truncated"] is True


def test_line_chart_over_numeric_x_is_ordered_by_x(client: TestClient) -> None:
    ds = _upload(client, "y.csv", b"year,revenue\n2021,50\n2019,90\n2023,10\n2020,70\n")
    r = client.post(
        f"/api/v1/datasets/{ds['id']}/charts",
        json={"chart_type": "line", "x_field": "year", "y_field": "revenue"},
    ).json()
    assert [p["x"] for p in r["data"]] == ["2019", "2020", "2021", "2023"]


@pytest.mark.parametrize("mime", ["text/x-csv", "application/x-csv", "text/comma-separated-values"])
def test_upload_accepts_common_csv_mime_types(client: TestClient, mime: str) -> None:
    _upload(client, "m.csv", b"a\n1\n", mime)


def test_upload_removes_files_when_metadata_commit_fails(
    client: TestClient, test_settings: Settings
) -> None:
    with patch("sqlalchemy.orm.Session.commit", side_effect=RuntimeError("disk full")):
        with pytest.raises(RuntimeError):
            client.post("/api/v1/datasets", files={"file": ("x.csv", b"a\n1\n", "text/csv")})
    assert list(Path(test_settings.upload_dir).iterdir()) == []
    assert list(Path(test_settings.duckdb_dir).iterdir()) == []
