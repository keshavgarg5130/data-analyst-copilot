from fastapi.testclient import TestClient


def test_chart_suggestions_cover_all_types_from_real_data(client: TestClient, upload_csv) -> None:  # type: ignore[no-untyped-def]
    ds = upload_csv()
    response = client.get(f"/api/v1/datasets/{ds['id']}/charts/suggestions")
    assert response.status_code == 200
    charts = response.json()["charts"]
    types = {c["chart_type"] for c in charts}
    assert types == {"line", "bar", "pie", "histogram", "scatter"}
    monthly = next(
        c for c in charts if c["chart_type"] == "line" and c["spec"]["aggregation"] == "sum"
    )
    assert monthly["x_field"] == "order_date" and monthly["y_field"] == "revenue"
    # 24 rows over 6 months; revenue = 100 + 10*i, month = i % 6 + 1.
    january = next(p for p in monthly["data"] if p["x"] == "2026-01")
    assert january["y"] == sum(100 + 10 * i for i in range(24) if i % 6 == 0)
    roas = next(c for c in charts if c["spec"]["aggregation"] == "ratio")
    assert "ROAS" in roas["title"]
    assert all(c["dataset_id"] == ds["id"] for c in charts)


def test_custom_bar_chart_by_category(client: TestClient, upload_csv) -> None:  # type: ignore[no-untyped-def]
    ds = upload_csv()
    response = client.post(
        f"/api/v1/datasets/{ds['id']}/charts",
        json={
            "chart_type": "bar", "x_field": "channel", "y_field": "revenue", "aggregation": "avg"
        },
    )
    assert response.status_code == 200
    data = {p["x"]: p["y"] for p in response.json()["data"]}
    assert set(data) == {"Online", "Retail"}
    assert data["Online"] == sum(100 + 10 * i for i in range(0, 24, 2)) / 12


def test_histogram_counts_sum_to_rows(client: TestClient, upload_csv) -> None:  # type: ignore[no-untyped-def]
    ds = upload_csv()
    response = client.post(
        f"/api/v1/datasets/{ds['id']}/charts",
        json={"chart_type": "histogram", "x_field": "revenue", "bins": 5},
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert len(data) == 5
    assert sum(p["y"] for p in data) == 24


def test_chart_unknown_or_incompatible_column_rejected(client: TestClient, upload_csv) -> None:  # type: ignore[no-untyped-def]
    ds = upload_csv()
    unknown = client.post(
        f"/api/v1/datasets/{ds['id']}/charts",
        json={"chart_type": "bar", "x_field": "nope", "aggregation": "count"},
    )
    assert unknown.status_code == 422
    assert unknown.json()["error"]["code"] == "INVALID_CHART_REQUEST"
    wrong_kind = client.post(
        f"/api/v1/datasets/{ds['id']}/charts",
        json={"chart_type": "histogram", "x_field": "category"},
    )
    assert wrong_kind.status_code == 422
    injection = client.post(
        f"/api/v1/datasets/{ds['id']}/charts",
        json={
            "chart_type": "bar",
            "x_field": 'category"; DROP TABLE x; --',
            "aggregation": "count",
        },
    )
    assert injection.status_code == 422


def test_suggestions_for_text_only_dataset_without_measures(client: TestClient) -> None:
    csv = b"color\nred\nblue\nred\n"
    ds = client.post("/api/v1/datasets", files={"file": ("c.csv", csv, "text/csv")}).json()
    charts = client.get(f"/api/v1/datasets/{ds['id']}/charts/suggestions").json()["charts"]
    bar = next(c for c in charts if c["chart_type"] == "bar")
    assert {p["x"]: p["y"] for p in bar["data"]} == {"red": 2, "blue": 1}
