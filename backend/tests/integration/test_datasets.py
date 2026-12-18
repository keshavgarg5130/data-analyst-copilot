from pathlib import Path
from uuid import uuid4

import duckdb
import pytest
from fastapi.testclient import TestClient

from app.analytics.duckdb_store import analytics_db_path, relation_name_for_dataset
from app.core.config import Settings
from app.main import create_app

SAMPLE_CSV = (
    b"order_id,region,amount,order_date\n"
    b"1,West,10.5,2026-01-01\n"
    b"2,East,20.0,2026-01-02\n"
    b"3,West,,2026-01-03\n"
)


def _upload(
    client: TestClient,
    filename: str,
    content: bytes,
    content_type: str = "text/csv",
) -> object:
    return client.post(
        "/api/v1/datasets",
        files={"file": (filename, content, content_type)},
    )


def _stored_files(upload_dir: Path) -> list[Path]:
    if not upload_dir.exists():
        return []
    return [path for path in upload_dir.iterdir() if path.is_file()]


def test_upload_dataset_creates_metadata_profile_file_and_duckdb_table(
    client: TestClient,
    test_settings: Settings,
) -> None:
    response = _upload(client, "sales.csv", SAMPLE_CSV)

    assert response.status_code == 201
    body = response.json()
    dataset_id = body["id"]
    assert body["filename"] == "sales.csv"
    assert body["file_size"] == len(SAMPLE_CSV)
    assert body["row_count"] == 3
    assert body["column_count"] == 4
    assert body["columns"] == [
        {"name": "order_id", "dtype": "int64", "semantic_type": "numeric"},
        {"name": "region", "dtype": "object", "semantic_type": "categorical"},
        {"name": "amount", "dtype": "float64", "semantic_type": "numeric"},
        {"name": "order_date", "dtype": "object", "semantic_type": "datetime"},
    ]
    assert body["profile"]["row_count"] == 3
    assert body["profile"]["column_count"] == 4
    assert body["profile"]["duplicate_row_count"] == 0

    columns_by_name = {column["name"]: column for column in body["profile"]["columns"]}
    amount_column = columns_by_name["amount"]
    assert amount_column["missing_count"] == 1
    assert amount_column["missing_percentage"] == 33.33
    assert amount_column["numeric_stats"]["min"] == 10.5
    assert amount_column["numeric_stats"]["max"] == 20.0
    assert amount_column["numeric_stats"]["mean"] == pytest.approx(15.25)
    assert amount_column["numeric_stats"]["median"] == pytest.approx(15.25)

    region_column = columns_by_name["region"]
    assert region_column["categorical_stats"]["unique_count"] == 2
    assert region_column["categorical_stats"]["top_values"] == [
        {"value": "West", "count": 2},
        {"value": "East", "count": 1},
    ]
    assert columns_by_name["order_date"]["date_like"] is True

    assert "file_path" not in body
    assert "stored_filename" not in body
    assert str(test_settings.upload_dir) not in response.text

    stored_files = _stored_files(Path(test_settings.upload_dir))
    assert len(stored_files) == 1
    assert stored_files[0].name == f"{dataset_id}.csv"
    assert stored_files[0].name != "sales.csv"
    assert stored_files[0].read_text(encoding="utf-8") == SAMPLE_CSV.decode("utf-8")

    connection = duckdb.connect(str(analytics_db_path(test_settings.duckdb_dir)))
    try:
        relation_name = relation_name_for_dataset(dataset_id)
        rows = connection.execute(
            f'SELECT order_id, region FROM "{relation_name}" ORDER BY order_id'
        ).fetchall()
        assert rows == [(1, "West"), (2, "East"), (3, "West")]
    finally:
        connection.close()

    detail_response = client.get(f"/api/v1/datasets/{dataset_id}")
    assert detail_response.status_code == 200
    assert detail_response.json()["id"] == dataset_id


def test_upload_dataset_rejects_invalid_file_type(
    client: TestClient,
    test_settings: Settings,
) -> None:
    response = _upload(client, "notes.txt", SAMPLE_CSV, content_type="text/plain")

    assert response.status_code == 415
    body = response.json()
    assert body["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"
    assert body["request_id"]
    assert _stored_files(Path(test_settings.upload_dir)) == []

    parquet_response = _upload(client, "data.parquet", SAMPLE_CSV)
    assert parquet_response.status_code == 415
    assert parquet_response.json()["error"]["code"] == "UNSUPPORTED_MEDIA_TYPE"


def test_upload_dataset_rejects_empty_file(client: TestClient, test_settings: Settings) -> None:
    response = _upload(client, "empty.csv", b"")

    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "INVALID_DATASET_FILE"
    assert "empty" in body["error"]["message"].lower()
    assert _stored_files(Path(test_settings.upload_dir)) == []


@pytest.mark.parametrize(
    "content",
    [
        b"a,b\n1,2,3\n",
        b'a,b\n"unterminated,2\n',
        b",,\n1,2,3\n",
        b"\x00\x01binary",
    ],
)
def test_upload_dataset_rejects_malformed_csv(
    client: TestClient,
    test_settings: Settings,
    content: bytes,
) -> None:
    response = _upload(client, "bad.csv", content)

    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "INVALID_DATASET_FILE"
    assert body["request_id"]
    assert _stored_files(Path(test_settings.upload_dir)) == []


def test_upload_dataset_enforces_upload_size_limit(test_settings: Settings) -> None:
    small_settings = test_settings.model_copy(update={"max_upload_mb": 1})
    app = create_app(settings=small_settings)
    oversized_content = b"a\n" + (b"x" * (1024 * 1024))

    with TestClient(app) as test_client:
        response = _upload(test_client, "too_large.csv", oversized_content)

    assert response.status_code == 413
    body = response.json()
    assert body["error"]["code"] == "PAYLOAD_TOO_LARGE"
    assert body["error"]["details"] == {"max_upload_mb": 1}
    assert _stored_files(Path(test_settings.upload_dir)) == []


def test_upload_dataset_enforces_row_and_column_limits(test_settings: Settings) -> None:
    limited_settings = test_settings.model_copy(
        update={"max_dataset_rows": 2, "max_dataset_columns": 2}
    )
    app = create_app(settings=limited_settings)

    with TestClient(app) as test_client:
        too_many_rows = _upload(test_client, "rows.csv", b"a,b\n1,2\n3,4\n5,6\n")
        too_many_columns = _upload(test_client, "cols.csv", b"a,b,c\n1,2,3\n")

    assert too_many_rows.status_code == 422
    assert "row limit" in too_many_rows.json()["error"]["message"].lower()
    assert too_many_columns.status_code == 422
    assert "column limit" in too_many_columns.json()["error"]["message"].lower()
    assert _stored_files(Path(test_settings.upload_dir)) == []


def test_upload_dataset_handles_duplicate_filenames_and_path_traversal_safely(
    client: TestClient,
    test_settings: Settings,
    tmp_path: Path,
) -> None:
    first = _upload(client, "sales.csv", SAMPLE_CSV)
    second = _upload(client, "sales.csv", SAMPLE_CSV)
    traversal = _upload(client, "../../evil.csv", SAMPLE_CSV)

    assert first.status_code == 201
    assert second.status_code == 201
    assert traversal.status_code == 201
    assert first.json()["id"] != second.json()["id"]
    assert traversal.json()["filename"] == "evil.csv"
    assert not (tmp_path / "evil.csv").exists()
    assert len(_stored_files(Path(test_settings.upload_dir))) == 3


def test_list_datasets_returns_paginated_items(client: TestClient) -> None:
    for index in range(3):
        response = _upload(client, f"dataset_{index}.csv", SAMPLE_CSV)
        assert response.status_code == 201

    list_response = client.get("/api/v1/datasets")

    assert list_response.status_code == 200
    body = list_response.json()
    assert body["total"] == 3
    assert body["limit"] == 20
    assert body["offset"] == 0
    assert len(body["items"]) == 3
    assert set(body["items"][0].keys()) == {
        "id",
        "filename",
        "file_size",
        "row_count",
        "column_count",
        "created_at",
        "updated_at",
    }

    page_response = client.get("/api/v1/datasets", params={"limit": 2, "offset": 1})
    assert page_response.status_code == 200
    page_body = page_response.json()
    assert page_body["total"] == 3
    assert page_body["limit"] == 2
    assert page_body["offset"] == 1
    assert len(page_body["items"]) == 2


def test_get_dataset_handles_detail_invalid_uuid_and_not_found(client: TestClient) -> None:
    upload_response = _upload(client, "sales.csv", SAMPLE_CSV)
    dataset_id = upload_response.json()["id"]

    detail_response = client.get(f"/api/v1/datasets/{dataset_id}")
    assert detail_response.status_code == 200
    assert detail_response.json()["filename"] == "sales.csv"
    assert detail_response.json()["profile"]["row_count"] == 3

    missing_response = client.get(f"/api/v1/datasets/{uuid4()}")
    assert missing_response.status_code == 404
    assert missing_response.json()["error"]["code"] == "DATASET_NOT_FOUND"

    invalid_response = client.get("/api/v1/datasets/not-a-uuid")
    assert invalid_response.status_code == 422
    assert invalid_response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_delete_dataset_removes_metadata_file_and_duckdb_table(
    client: TestClient,
    test_settings: Settings,
) -> None:
    upload_response = _upload(client, "sales.csv", SAMPLE_CSV)
    dataset_id = upload_response.json()["id"]
    stored_files = _stored_files(Path(test_settings.upload_dir))
    assert len(stored_files) == 1

    delete_response = client.delete(f"/api/v1/datasets/{dataset_id}")

    assert delete_response.status_code == 204
    assert delete_response.content == b""
    assert _stored_files(Path(test_settings.upload_dir)) == []
    assert client.get(f"/api/v1/datasets/{dataset_id}").status_code == 404
    assert client.get("/api/v1/datasets").json()["total"] == 0

    duckdb_file = analytics_db_path(test_settings.duckdb_dir)
    if duckdb_file.is_file():
        connection = duckdb.connect(str(duckdb_file))
        try:
            tables = [
                row[0]
                for row in connection.execute("SELECT table_name FROM duckdb_tables()").fetchall()
            ]
        finally:
            connection.close()
        assert relation_name_for_dataset(dataset_id) not in tables

    second_delete = client.delete(f"/api/v1/datasets/{dataset_id}")
    assert second_delete.status_code == 404
    assert second_delete.json()["error"]["code"] == "DATASET_NOT_FOUND"

    missing_delete = client.delete(f"/api/v1/datasets/{uuid4()}")
    assert missing_delete.status_code == 404

    invalid_delete = client.delete("/api/v1/datasets/not-a-uuid")
    assert invalid_delete.status_code == 422
    assert invalid_delete.json()["error"]["code"] == "VALIDATION_ERROR"
