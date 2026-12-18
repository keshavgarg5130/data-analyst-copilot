from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app
from tests.conftest import make_sales_csv


def test_upload_dataset_valid_csv_returns_profile(client: TestClient) -> None:
    response = client.post(
        "/api/v1/datasets", files={"file": ("sales.csv", make_sales_csv(), "text/csv")}
    )
    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "sales"
    assert body["row_count"] == 24
    assert body["column_count"] == 6
    by_name = {c["name"]: c for c in body["columns"]}
    assert by_name["revenue"]["kind"] == "numeric"
    assert by_name["order_date"]["kind"] == "temporal"
    assert by_name["category"]["distinct_count"] == 3
    assert len(body["sample_rows"]) == 20


def test_upload_multiple_files_independently_one_failure_keeps_others(
    client: TestClient,
) -> None:
    ok1 = client.post("/api/v1/datasets", files={"file": ("a.csv", make_sales_csv(), "text/csv")})
    bad = client.post("/api/v1/datasets", files={"file": ("notes.txt", b"x", "text/plain")})
    ok2 = client.post("/api/v1/datasets", files={"file": ("b.csv", make_sales_csv(5), "text/csv")})
    assert ok1.status_code == 201 and ok2.status_code == 201
    assert bad.status_code == 415
    assert bad.json()["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"
    listing = client.get("/api/v1/datasets").json()
    assert listing["total"] == 2
    assert {i["name"] for i in listing["items"]} == {"a", "b"}


def test_upload_empty_and_header_only_csv_rejected(client: TestClient) -> None:
    empty = client.post("/api/v1/datasets", files={"file": ("e.csv", b"", "text/csv")})
    header = client.post("/api/v1/datasets", files={"file": ("h.csv", b"a,b\n", "text/csv")})
    assert empty.status_code == 422
    assert empty.json()["error"]["code"] == "INVALID_DATASET_FILE"
    assert header.status_code == 422
    assert client.get("/api/v1/datasets").json()["total"] == 0


def test_upload_oversized_file_returns_413_and_cleans_storage(tmp_path: Path) -> None:
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{tmp_path / 'm.db'}",
        duckdb_dir=str(tmp_path / "duckdb"),
        upload_dir=str(tmp_path / "uploads"),
        max_upload_mb=1,
    )
    big = b"a,b\n" + b"1,2\n" * (300 * 1024)
    with TestClient(create_app(settings=settings)) as c:
        response = c.post("/api/v1/datasets", files={"file": ("big.csv", big, "text/csv")})
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"
    assert list((tmp_path / "uploads").iterdir()) == []


def test_filename_path_traversal_not_used_on_disk(
    client: TestClient, test_settings: Settings
) -> None:
    response = client.post(
        "/api/v1/datasets",
        files={"file": ("../../evil.csv", make_sales_csv(3), "text/csv")},
    )
    assert response.status_code == 201
    assert response.json()["original_filename"] == "evil.csv"
    stored = [p.name for p in Path(test_settings.upload_dir).iterdir()]
    assert len(stored) == 1 and "evil" not in stored[0]


def test_get_and_delete_dataset(client: TestClient, upload_csv) -> None:  # type: ignore[no-untyped-def]
    ds = upload_csv()
    detail = client.get(f"/api/v1/datasets/{ds['id']}")
    assert detail.status_code == 200
    assert detail.json()["sample_rows"][0][0] == 1
    assert client.delete(f"/api/v1/datasets/{ds['id']}").status_code == 204
    missing = client.get(f"/api/v1/datasets/{ds['id']}")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "DATASET_NOT_FOUND"
    assert client.delete(f"/api/v1/datasets/{ds['id']}").status_code == 404


def test_quality_report_counts_missing_duplicates_and_outliers(client: TestClient) -> None:
    csv = b"k,v,note\n1,10,a\n1,10,a\n2,11,\n3,12,\n4,13,\n5,1000,b\n"
    ds = client.post("/api/v1/datasets", files={"file": ("q.csv", csv, "text/csv")}).json()
    report = client.get(f"/api/v1/datasets/{ds['id']}/quality")
    assert report.status_code == 200
    body = report.json()
    assert body["row_count"] == 6
    assert body["duplicate_row_count"] == 1
    cols = {c["name"]: c for c in body["columns"]}
    assert cols["note"]["null_count"] == 3
    assert cols["note"]["null_pct"] == 50.0
    assert cols["v"]["outlier_count"] == 1
    assert cols["note"]["outlier_count"] is None
    kinds = {f["kind"] for f in body["findings"]}
    assert {"duplicate_rows", "high_missing", "iqr_outliers"} <= kinds
