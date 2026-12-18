from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status

from app.api.deps import get_chart_service, get_dataset_service
from app.schemas.chart import ChartRequest, ChartResponse, ChartSuggestionsResponse
from app.schemas.dataset import DatasetDetail, DatasetListResponse, DatasetQualityResponse
from app.services.chart_service import ChartService
from app.services.dataset_service import DatasetService

router = APIRouter(prefix="/datasets", tags=["datasets"])

DatasetSvc = Annotated[DatasetService, Depends(get_dataset_service)]
ChartSvc = Annotated[ChartService, Depends(get_chart_service)]


@router.post("", response_model=DatasetDetail, status_code=status.HTTP_201_CREATED)
def upload_dataset(service: DatasetSvc, file: Annotated[UploadFile, File()]) -> DatasetDetail:
    """Upload one CSV file. Clients upload multiple files with one request per file."""
    return service.upload(file.filename, file.content_type, file.file)


@router.get("", response_model=DatasetListResponse)
def list_datasets(
    service: DatasetSvc,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> DatasetListResponse:
    return service.list_page(limit=limit, offset=offset)


@router.get("/{dataset_id}", response_model=DatasetDetail)
def get_dataset(dataset_id: str, service: DatasetSvc) -> DatasetDetail:
    return service.get_detail(dataset_id)


@router.delete("/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(dataset_id: str, service: DatasetSvc) -> Response:
    service.delete(dataset_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{dataset_id}/quality", response_model=DatasetQualityResponse)
def get_dataset_quality(dataset_id: str, service: DatasetSvc) -> DatasetQualityResponse:
    return service.quality(dataset_id)


@router.get("/{dataset_id}/charts/suggestions", response_model=ChartSuggestionsResponse)
def suggest_charts(dataset_id: str, service: ChartSvc) -> ChartSuggestionsResponse:
    return service.suggest(dataset_id)


@router.post("/{dataset_id}/charts", response_model=ChartResponse)
def compute_chart(dataset_id: str, request: ChartRequest, service: ChartSvc) -> ChartResponse:
    return service.compute(dataset_id, request)
