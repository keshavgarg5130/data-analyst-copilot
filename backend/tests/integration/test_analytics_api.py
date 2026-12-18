from fastapi.testclient import TestClient

from app.core.config import Settings

ANALYTICS_CSV = (
    b"order_id,region,amount,order_date,status\n"
    b"1,West,10,2026-01-01,new\n"
    b"2,East,20,2026-01-15,done\n"
    b"3,West,30,2026-02-01,done\n"
    b"4,North,1000,2026-02-10,new\n"
    b"5,East,,2026-03-01,rare\n"
    b"6,East,20,2026-03-05,done\n"
    b"7,West,30,2026-03-10,new\n"
)


def _create_dataset(client: TestClient) -> str:
    response = client.post(
        "/api/v1/datasets",
        files={"file": ("analytics.csv", ANALYTICS_CSV, "text/csv")},
    )
    assert response.status_code == 201
    return str(response.json()["id"])


def test_dataset_schema_and_profile_endpoints(client: TestClient) -> None:
    dataset_id = _create_dataset(client)

    schema_response = client.get(f"/api/v1/datasets/{dataset_id}/schema")
    assert schema_response.status_code == 200
    schema = schema_response.json()
    assert schema["dataset_id"] == dataset_id
    assert schema["filename"] == "analytics.csv"
    assert schema["row_count"] == 7
    assert schema["column_count"] == 5
    assert [column["name"] for column in schema["columns"]] == [
        "order_id",
        "region",
        "amount",
        "order_date",
        "status",
    ]
    assert schema["relation_name"] == "ds_" + dataset_id.replace("-", "")

    profile_response = client.get(f"/api/v1/datasets/{dataset_id}/profile")
    assert profile_response.status_code == 200
    profile = profile_response.json()
    assert profile["dataset_id"] == dataset_id
    assert profile["profile"]["row_count"] == 7
    columns = {column["name"]: column for column in profile["profile"]["columns"]}
    assert columns["amount"]["missing_count"] == 1
    assert columns["amount"]["numeric_stats"]["max"] == 1000.0
    assert columns["order_date"]["semantic_type"] == "datetime"


def test_dataset_schema_and_profile_unknown_dataset_returns_envelope(client: TestClient) -> None:
    response = client.get("/api/v1/datasets/00000000-0000-0000-0000-000000000000/schema")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "DATASET_NOT_FOUND"


def test_dataset_aggregate_analysis_groups_filters_and_orders(client: TestClient) -> None:
    dataset_id = _create_dataset(client)
    response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "aggregate",
            "parameters": {
                "group_by": ["region"],
                "metrics": [
                    {"column": "amount", "operation": "sum", "output_name": "total"},
                    {"operation": "count", "output_name": "orders"},
                ],
                "filters": [{"column": "status", "operator": "=", "value": "done"}],
                "order_by": "total",
                "order_direction": "desc",
                "limit": 5,
            },
        },
    )

    assert response.status_code == 200
    result = response.json()["result"]
    assert result["columns"] == ["region", "total", "orders"]
    assert result["rows"] == [
        {"region": "East", "total": 40.0, "orders": 2},
        {"region": "West", "total": 30.0, "orders": 1},
    ]
    assert result["row_count"] == 2
    assert result["truncated"] is False
    assert result["assumptions"]


def test_dataset_aggregate_filters_are_parameterized(client: TestClient) -> None:
    dataset_id = _create_dataset(client)
    response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "aggregate",
            "parameters": {
                "group_by": ["region"],
                "metrics": [{"operation": "count"}],
                "filters": [{"column": "region", "operator": "=", "value": "West' OR 1=1 --"}],
            },
        },
    )

    assert response.status_code == 200
    result = response.json()["result"]
    assert result["rows"] == []


def test_dataset_aggregate_date_grain_and_contains_filter(client: TestClient) -> None:
    dataset_id = _create_dataset(client)
    response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "aggregate",
            "parameters": {
                "metrics": [{"column": "amount", "operation": "avg"}],
                "filters": [{"column": "region", "operator": "contains", "value": "e"}],
                "date_column": "order_date",
                "date_grain": "month",
                "order_by": "order_date_month",
                "order_direction": "asc",
            },
        },
    )

    assert response.status_code == 200
    result = response.json()["result"]
    assert result["rows"] == [
        {"order_date_month": "2026-01-01", "avg_amount": 15.0},
        {"order_date_month": "2026-02-01", "avg_amount": 30.0},
        {"order_date_month": "2026-03-01", "avg_amount": 25.0},
    ]


def test_dataset_analysis_rejects_unknown_or_incompatible_columns(client: TestClient) -> None:
    dataset_id = _create_dataset(client)
    unknown = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "aggregate",
            "parameters": {"metrics": [{"column": "missing", "operation": "sum"}]},
        },
    )
    assert unknown.status_code == 422
    assert unknown.json()["error"]["code"] == "COLUMN_NOT_FOUND"

    incompatible = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "aggregate",
            "parameters": {"metrics": [{"column": "region", "operation": "sum"}]},
        },
    )
    assert incompatible.status_code == 422
    assert incompatible.json()["error"]["code"] == "INCOMPATIBLE_COLUMN_TYPE"

    invalid_parameters = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "aggregate",
            "parameters": {"metrics": [{"column": "amount", "operation": "bogus"}]},
        },
    )
    assert invalid_parameters.status_code == 422
    assert invalid_parameters.json()["error"]["code"] == "INVALID_ANALYTICS_REQUEST"


def test_dataset_anomaly_detection_reports_outliers_missing_and_rare_values(
    client: TestClient,
) -> None:
    dataset_id = _create_dataset(client)
    response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "anomalies",
            "parameters": {"limit": 5, "iqr_multiplier": 1.5, "zscore_threshold": 2.0},
        },
    )

    assert response.status_code == 200
    result = response.json()["result"]
    methods = {(finding["method"], finding["column"]) for finding in result["findings"]}
    assert ("iqr", "amount") in methods
    assert ("missing", "amount") in methods
    assert ("zscore", "amount") in methods
    assert ("category_frequency", "region") in methods

    iqr_finding = next(
        finding
        for finding in result["findings"]
        if finding["method"] == "iqr" and finding["column"] == "amount"
    )
    assert iqr_finding["details"]["outlier_count"] >= 1
    assert iqr_finding["details"]["outliers"][0]["value"] == 1000.0
    assert result["limitations"]
    assert result["assumptions"]
    assumptions_text = " ".join(result["assumptions"])
    assert "1.5*IQR" in assumptions_text
    assert "threshold 2.0" in assumptions_text


def test_dataset_chart_generation_supports_grouped_histogram_and_scatter(
    client: TestClient,
) -> None:
    dataset_id = _create_dataset(client)

    bar_response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "chart",
            "parameters": {
                "chart_type": "bar",
                "title": "Revenue by region",
                "x_column": "region",
                "y_column": "amount",
                "aggregation": "sum",
                "sort": "desc",
                "limit": 5,
            },
        },
    )
    assert bar_response.status_code == 200
    bar = bar_response.json()["result"]
    assert bar["chart_type"] == "bar"
    assert bar["title"] == "Revenue by region"
    assert bar["x_label"] == "region"
    assert bar["y_label"] == "sum of amount"
    assert bar["data"][0] == {"x": "North", "y": 1000.0}
    assert len(bar["series"]) == 1
    assert bar["series"][0]["data"] == bar["data"]

    line_response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "chart",
            "parameters": {
                "chart_type": "line",
                "title": "Amount by month",
                "x_column": "order_date",
                "y_column": "amount",
                "aggregation": "sum",
                "date_grain": "month",
                "sort": "none",
            },
        },
    )
    assert line_response.status_code == 200
    line = line_response.json()["result"]
    assert line["x_label"] == "order_date (month)"
    assert [point["x"] for point in line["data"]] == [
        "2026-01-01",
        "2026-02-01",
        "2026-03-01",
    ]
    assert [point["y"] for point in line["data"]] == [30.0, 1030.0, 50.0]

    histogram_response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "chart",
            "parameters": {
                "chart_type": "histogram",
                "title": "Amount distribution",
                "x_column": "amount",
                "bins": 4,
            },
        },
    )
    assert histogram_response.status_code == 200
    histogram = histogram_response.json()["result"]
    assert histogram["chart_type"] == "histogram"
    assert histogram["y_label"] == "count"
    assert sum(point["y"] for point in histogram["data"]) == 6

    scatter_response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "chart",
            "parameters": {
                "chart_type": "scatter",
                "title": "Amount vs order",
                "x_column": "order_id",
                "y_column": "amount",
                "limit": 3,
                "filters": [{"column": "region", "operator": "=", "value": "West"}],
            },
        },
    )
    assert scatter_response.status_code == 200
    scatter = scatter_response.json()["result"]
    assert scatter["chart_type"] == "scatter"
    assert len(scatter["data"]) == 3
    assert all(point["y"] in (10.0, 30.0) for point in scatter["data"])
    assert "West" not in str(scatter["data"])


def test_dataset_analysis_validation_errors(client: TestClient, test_settings: Settings) -> None:
    dataset_id = _create_dataset(client)
    response = client.post(
        f"/api/v1/datasets/{dataset_id}/analyze",
        json={
            "analysis_type": "chart",
            "parameters": {
                "chart_type": "scatter",
                "title": "Broken",
                "x_column": "region",
                "y_column": "amount",
            },
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INCOMPATIBLE_COLUMN_TYPE"
    assert str(test_settings.duckdb_dir) not in response.text


def test_dataset_sample_endpoint_returns_bounded_rows(client: TestClient) -> None:
    dataset_id = _create_dataset(client)

    response = client.get(f"/api/v1/datasets/{dataset_id}/sample", params={"limit": 3})
    assert response.status_code == 200
    body = response.json()
    assert body["dataset_id"] == dataset_id
    assert body["columns"] == ["order_id", "region", "amount", "order_date", "status"]
    assert body["row_count"] == 3
    assert len(body["rows"]) == 3
    assert body["rows"][0]["region"] == "West"

    default_response = client.get(f"/api/v1/datasets/{dataset_id}/sample")
    assert default_response.status_code == 200
    assert default_response.json()["row_count"] == 7


def test_dataset_sample_endpoint_validates_limit_and_dataset(client: TestClient) -> None:
    dataset_id = _create_dataset(client)

    too_many = client.get(f"/api/v1/datasets/{dataset_id}/sample", params={"limit": 21})
    assert too_many.status_code == 422
    assert too_many.json()["error"]["code"] == "VALIDATION_ERROR"

    missing = client.get("/api/v1/datasets/00000000-0000-0000-0000-000000000000/sample")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "DATASET_NOT_FOUND"
