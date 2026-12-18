import csv
import io
from dataclasses import dataclass
from typing import Optional

import pandas as pd

from app.core.exceptions import InvalidDatasetFileError

_DEFAULT_ENCODINGS = ("utf-8", "cp1252", "latin-1")
_BOM_ENCODINGS = ("utf-8-sig", "utf-8", "cp1252", "latin-1")
_SUPPORTED_DELIMITERS = ",;\t|"


@dataclass(frozen=True)
class ParsedCsv:
    """Validated CSV content, parsed dataframe, and normalized UTF-8 representation."""

    dataframe: pd.DataFrame
    normalized_content: str
    encoding: str
    delimiter: str


def _decode_csv_bytes(raw_bytes: bytes) -> tuple[str, str]:
    """Decode raw CSV bytes using a bounded set of common text encodings."""
    if b"\x00" in raw_bytes:
        raise InvalidDatasetFileError("Uploaded file does not appear to be a text CSV file.")

    encodings = _BOM_ENCODINGS if raw_bytes.startswith(b"\xef\xbb\xbf") else _DEFAULT_ENCODINGS
    for encoding in encodings:
        try:
            text = raw_bytes.decode(encoding)
        except UnicodeDecodeError:
            continue
        if any(ord(char) < 32 and char not in "\n\r\t" for char in text):
            raise InvalidDatasetFileError(
                "Uploaded file contains binary or unsupported control characters."
            )
        return text, encoding

    raise InvalidDatasetFileError("Uploaded file could not be decoded as a CSV text file.")


def _detect_delimiter(text: str) -> str:
    """Detect a supported delimiter from a text sample, defaulting to comma."""
    sample = text[:8192]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=_SUPPORTED_DELIMITERS)
        delimiter = dialect.delimiter
    except csv.Error:
        return ","
    if delimiter not in _SUPPORTED_DELIMITERS:
        return ","
    return delimiter


def _validate_rows(
    text: str,
    delimiter: str,
    max_rows: int,
    max_columns: int,
) -> tuple[list[str], list[list[str]]]:
    """Validate header and row structure, enforcing row/column bounds."""
    reader = csv.reader(io.StringIO(text), delimiter=delimiter, strict=True)
    header: Optional[list[str]] = None
    rows: list[list[str]] = []

    try:
        for raw_row in reader:
            if not raw_row or (len(raw_row) == 1 and not raw_row[0].strip()):
                continue

            if header is None:
                header = [cell.strip() for cell in raw_row]
                if not header or all(not name for name in header):
                    raise InvalidDatasetFileError("CSV file does not contain any usable columns.")
                if any(not name for name in header):
                    raise InvalidDatasetFileError("CSV header contains empty column names.")
                if len(set(header)) != len(header):
                    raise InvalidDatasetFileError("CSV header contains duplicate column names.")
                if len(header) > max_columns:
                    raise InvalidDatasetFileError(
                        f"CSV file exceeds the maximum column limit of {max_columns}."
                    )
                continue

            if len(raw_row) != len(header):
                raise InvalidDatasetFileError(
                    f"Malformed CSV row: expected {len(header)} fields but found {len(raw_row)}."
                )
            if len(rows) >= max_rows:
                raise InvalidDatasetFileError(
                    f"CSV file exceeds the maximum row limit of {max_rows}."
                )
            rows.append(raw_row)
    except csv.Error as exc:
        raise InvalidDatasetFileError("CSV file is malformed and could not be parsed.") from exc

    if header is None:
        raise InvalidDatasetFileError("CSV file does not contain a header row.")
    return header, rows


def parse_csv_bytes(raw_bytes: bytes, *, max_rows: int, max_columns: int) -> ParsedCsv:
    """Validate and parse raw CSV bytes into a normalized dataframe representation."""
    if not raw_bytes:
        raise InvalidDatasetFileError("Uploaded file is empty.")

    text, encoding = _decode_csv_bytes(raw_bytes)
    if not text.strip():
        raise InvalidDatasetFileError("Uploaded file is empty.")

    delimiter = _detect_delimiter(text)
    header, rows = _validate_rows(
        text,
        delimiter=delimiter,
        max_rows=max_rows,
        max_columns=max_columns,
    )

    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)
    normalized_content = buffer.getvalue()

    try:
        dataframe = pd.read_csv(io.StringIO(normalized_content), low_memory=False)
    except (pd.errors.ParserError, pd.errors.EmptyDataError, ValueError) as exc:
        raise InvalidDatasetFileError(
            "CSV file could not be parsed into a tabular dataset."
        ) from exc

    if dataframe.shape[1] == 0 or dataframe.shape[1] > max_columns:
        raise InvalidDatasetFileError("CSV file does not contain usable columns.")
    if dataframe.shape[0] > max_rows:
        raise InvalidDatasetFileError(f"CSV file exceeds the maximum row limit of {max_rows}.")

    return ParsedCsv(
        dataframe=dataframe,
        normalized_content=normalized_content,
        encoding=encoding,
        delimiter=delimiter,
    )
