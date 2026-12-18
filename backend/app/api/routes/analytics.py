from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.analytics.analytics_service import AnalyticsService
from app.api.deps import get_analytics_service
from app.schemas.analytics import (
    DatasetAnalyzeRequest,
    DatasetAnalyzeResponse,
    DatasetProfileResponse,
    DatasetSampleResponse,
    DatasetSchemaResponse,
    GetSampleRowsRequest,
)

router = APIRouter(prefix="/datasets", tags=["analytics"])


@router.get(
    "/{dataset_id}/schema",
    response_model=DatasetSchemaResponse,
    summary="Retrieve dataset schema metadata",
)
def get_dataset_schema(
    dataset_id: UUID,
    analytics_service: Annotated[AnalyticsService, Depends(get_analytics_service)],
) -> DatasetSchemaResponse:
    """Return column schema and row counts for a dataset."""
    return DatasetSchemaResponse.model_validate(analytics_service.get_schema(str(dataset_id)))


@router.get(
    "/{dataset_id}/profile",
    response_model=DatasetProfileResponse,
    summary="Retrieve dataset profile statistics",
)
def get_dataset_profile(
    dataset_id: UUID,
    analytics_service: Annotated[AnalyticsService, Depends(get_analytics_service)],
) -> DatasetProfileResponse:
    """Return metadata and column profile statistics for a dataset."""
    return DatasetProfileResponse.model_validate(analytics_service.get_profile(str(dataset_id)))


@router.get(
    "/{dataset_id}/sample",
    response_model=DatasetSampleResponse,
    summary="Preview the first rows of a dataset",
)
def get_dataset_sample(
    dataset_id: UUID,
    analytics_service: Annotated[AnalyticsService, Depends(get_analytics_service)],
    limit: Annotated[int, Query(ge=1, le=20)] = 10,
) -> DatasetSampleResponse:
    """Return a bounded read-only sample (capped by `MAX_PREVIEW_ROWS`)."""
    sample = analytics_service.get_sample_rows(str(dataset_id), GetSampleRowsRequest(limit=limit))
    return DatasetSampleResponse.model_validate(sample)


@router.post(
    "/{dataset_id}/analyze",
    response_model=DatasetAnalyzeResponse,
    summary="Run a direct analytical operation",
)
def analyze_dataset(
    dataset_id: UUID,
    request: DatasetAnalyzeRequest,
    analytics_service: Annotated[AnalyticsService, Depends(get_analytics_service)],
) -> DatasetAnalyzeResponse:
    """Run validated aggregation, anomaly detection, or chart data generation."""
    return DatasetAnalyzeResponse.model_validate(
        analytics_service.analyze(str(dataset_id), request)
    )
