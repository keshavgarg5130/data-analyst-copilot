import pytest

from app.analytics.csv_ingestion import parse_csv_bytes
from app.core.exceptions import InvalidDatasetFileError


def test_parse_csv_bytes_returns_dataframe_and_normalized_content() -> None:
    raw = b"order_id,region,amount\n1,West,10.5\n2,East,20.0\n"

    parsed = parse_csv_bytes(raw, max_rows=10, max_columns=5)

    assert parsed.encoding == "utf-8"
    assert parsed.delimiter == ","
    assert list(parsed.dataframe.columns) == ["order_id", "region", "amount"]
    assert parsed.dataframe.shape == (2, 3)
    assert parsed.dataframe["amount"].tolist() == [10.5, 20.0]
    assert parsed.normalized_content == raw.decode("utf-8")


def test_parse_csv_bytes_handles_utf8_bom_and_semicolon_delimiter() -> None:
    raw = "name;value\nA;1\nB;2\n".encode("utf-8-sig")

    parsed = parse_csv_bytes(raw, max_rows=10, max_columns=5)

    assert list(parsed.dataframe.columns) == ["name", "value"]
    assert parsed.dataframe.shape == (2, 2)
    assert parsed.delimiter == ";"


def test_parse_csv_bytes_handles_cp1252_encoding() -> None:
    raw = "city,note\nMünchen,café\n".encode("cp1252")

    parsed = parse_csv_bytes(raw, max_rows=10, max_columns=5)

    assert parsed.encoding == "cp1252"
    assert parsed.dataframe.loc[0, "city"] == "München"
    assert parsed.dataframe.loc[0, "note"] == "café"


def test_parse_csv_bytes_skips_blank_lines_and_trims_header() -> None:
    raw = b" name , value \n\nA,1\n   \nB,2\n"

    parsed = parse_csv_bytes(raw, max_rows=10, max_columns=5)

    assert list(parsed.dataframe.columns) == ["name", "value"]
    assert parsed.dataframe.shape == (2, 2)


def test_parse_csv_bytes_accepts_header_only_file() -> None:
    parsed = parse_csv_bytes(b"a,b\n", max_rows=10, max_columns=5)

    assert parsed.dataframe.shape == (0, 2)


@pytest.mark.parametrize(
    ("raw", "expected_message"),
    [
        (b"", "empty"),
        (b"   \n", "empty"),
        (b"\x00\x01binary", "text CSV"),
        (b"\x01\x02\x03", "binary"),
        (b"a,b\n1,2,3\n", "Malformed CSV row"),
        (b'a,b\n"unterminated,2\n', "malformed"),
        (b",,\n1,2,3\n", "usable columns"),
        (b"a,,b\n1,2,3\n", "empty column names"),
        (b"a,a\n1,2\n", "duplicate column names"),
    ],
)
def test_parse_csv_bytes_rejects_invalid_content(raw: bytes, expected_message: str) -> None:
    with pytest.raises(InvalidDatasetFileError) as exc_info:
        parse_csv_bytes(raw, max_rows=10, max_columns=5)

    assert expected_message.lower() in exc_info.value.message.lower()


def test_parse_csv_bytes_enforces_row_and_column_limits() -> None:
    with pytest.raises(InvalidDatasetFileError) as row_exc:
        parse_csv_bytes(b"a,b\n1,2\n3,4\n", max_rows=1, max_columns=5)
    assert "row limit" in row_exc.value.message

    with pytest.raises(InvalidDatasetFileError) as column_exc:
        parse_csv_bytes(b"a,b,c\n1,2,3\n", max_rows=10, max_columns=2)
    assert "column limit" in column_exc.value.message
