import re
import warnings
from typing import Any, Optional, TypedDict

import pandas as pd

_DATE_VALUE_PATTERN = re.compile(
    r"^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})(?:[ T].*)?$"
)
_TOP_VALUE_LIMIT = 5


class NumericStatsData(TypedDict):
    """Numeric summary statistics for a single column."""

    min: Optional[float]
    max: Optional[float]
    mean: Optional[float]
    median: Optional[float]
    std: Optional[float]


class TopValueData(TypedDict):
    """Single categorical value/count pair."""

    value: Optional[Any]
    count: int


class CategoricalStatsData(TypedDict):
    """Categorical unique count and most frequent values."""

    unique_count: int
    top_values: list[TopValueData]


class ColumnProfileData(TypedDict):
    """Profile entry for one dataframe column."""

    name: str
    dtype: str
    semantic_type: str
    missing_count: int
    missing_percentage: float
    unique_count: int
    date_like: bool
    numeric_stats: Optional[NumericStatsData]
    categorical_stats: Optional[CategoricalStatsData]


class DatasetProfileData(TypedDict):
    """Full JSON-compatible dataset profile."""

    row_count: int
    column_count: int
    duplicate_row_count: int
    columns: list[ColumnProfileData]


def _finite_float(value: Any) -> Optional[float]:
    """Convert a numeric scalar to a JSON-safe finite float or None."""
    if value is None:
        return None
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        return None
    if pd.isna(numeric):
        return None
    if numeric != numeric or numeric in (float("inf"), float("-inf")):
        return None
    return numeric


def _json_scalar(value: Any) -> Optional[Any]:
    """Convert pandas/numpy scalars into JSON-serializable primitives."""
    if value is None:
        return None
    if hasattr(value, "item") and callable(value.item):
        try:
            value = value.item()
        except (ValueError, AttributeError):
            pass
    if isinstance(value, (pd.Timestamp, pd.Timedelta)):
        return value.isoformat()
    if isinstance(value, float):
        return _finite_float(value)
    if isinstance(value, (str, int, bool)):
        return value
    if pd.isna(value):
        return None
    return str(value)


def _numeric_stats(series: pd.Series) -> Optional[NumericStatsData]:
    """Compute finite summary statistics for a numeric column."""
    numeric_series = pd.to_numeric(series, errors="coerce").dropna()
    if numeric_series.empty:
        return None
    return {
        "min": _finite_float(numeric_series.min()),
        "max": _finite_float(numeric_series.max()),
        "mean": _finite_float(numeric_series.mean()),
        "median": _finite_float(numeric_series.median()),
        "std": _finite_float(numeric_series.std()),
    }


def _top_values(series: pd.Series) -> list[TopValueData]:
    """Return the most frequent non-null values with counts."""
    counts = series.value_counts(dropna=True).head(_TOP_VALUE_LIMIT)
    top_values: list[TopValueData] = []
    for raw_value, raw_count in counts.items():
        top_values.append({"value": _json_scalar(raw_value), "count": int(raw_count)})
    return top_values


def _is_date_like_series(series: pd.Series) -> bool:
    """Heuristically detect string columns that consistently represent dates."""
    non_null = series.dropna()
    if non_null.empty:
        return False

    sample_values = non_null.astype(str).head(50)
    if not all(_DATE_VALUE_PATTERN.match(value.strip()) for value in sample_values):
        return False

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            parsed = pd.to_datetime(non_null, errors="coerce")
    except (TypeError, ValueError):
        return False
    return bool(parsed.notna().all())


def _profile_column(series: pd.Series, total_rows: int) -> ColumnProfileData:
    """Build a profile entry for a single column."""
    missing_count = int(series.isna().sum())
    missing_percentage = round((missing_count / total_rows) * 100, 2) if total_rows > 0 else 0.0
    unique_count = int(series.nunique(dropna=True))
    dtype_name = str(series.dtype)

    date_like = False
    numeric_stats: Optional[NumericStatsData] = None
    categorical_stats: Optional[CategoricalStatsData] = None

    if pd.api.types.is_bool_dtype(series):
        semantic_type = "boolean"
        categorical_stats = {
            "unique_count": unique_count,
            "top_values": _top_values(series),
        }
    elif pd.api.types.is_datetime64_any_dtype(series):
        semantic_type = "datetime"
        date_like = True
    elif pd.api.types.is_numeric_dtype(series):
        semantic_type = "numeric"
        numeric_stats = _numeric_stats(series)
    else:
        date_like = _is_date_like_series(series)
        if date_like:
            semantic_type = "datetime"
        else:
            semantic_type = "categorical"
            categorical_stats = {
                "unique_count": unique_count,
                "top_values": _top_values(series),
            }

    return {
        "name": str(series.name),
        "dtype": dtype_name,
        "semantic_type": semantic_type,
        "missing_count": missing_count,
        "missing_percentage": missing_percentage,
        "unique_count": unique_count,
        "date_like": date_like,
        "numeric_stats": numeric_stats,
        "categorical_stats": categorical_stats,
    }


def profile_dataframe(dataframe: pd.DataFrame) -> DatasetProfileData:
    """Compute a JSON-compatible schema and quality profile for a dataframe."""
    row_count = int(dataframe.shape[0])
    column_count = int(dataframe.shape[1])
    duplicate_row_count = int(dataframe.duplicated().sum())
    columns = [_profile_column(dataframe[column], row_count) for column in dataframe.columns]
    return {
        "row_count": row_count,
        "column_count": column_count,
        "duplicate_row_count": duplicate_row_count,
        "columns": columns,
    }
