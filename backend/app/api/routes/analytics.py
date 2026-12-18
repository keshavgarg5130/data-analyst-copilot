from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from app.analytics.analytics_service import AnalyticsService
from app.api.deps import get_analytics_service
from app.schemas.analytics import (
    DatasetAnalyzeRequest,
    DatasetAnalyzeResponse,
    DatasetProfileResponse,
    DatasetSchemaResponse,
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
