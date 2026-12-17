from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Query, Response, UploadFile, status

from app.api.deps import get_dataset_service
from app.schemas.dataset import DatasetDetailResponse, DatasetListResponse
from app.services.dataset_service import DatasetService

router = APIRouter(prefix="/datasets", tags=["datasets"])

_READ_CHUNK_SIZE = 1024 * 1024


async def _iter_upload_chunks(upload: UploadFile) -> AsyncIterator[bytes]:
    """Yield uploaded file bytes in bounded chunks."""
    while True:
        chunk = await upload.read(_READ_CHUNK_SIZE)
        if not chunk:
            break
        yield chunk


@router.post(
    "",
    response_model=DatasetDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload and profile a CSV dataset",
)
async def upload_dataset(
    dataset_service: Annotated[DatasetService, Depends(get_dataset_service)],
    file: Annotated[UploadFile, File()],
) -> DatasetDetailResponse:
    """Validate, store, profile, and register an uploaded CSV dataset."""
    try:
        return await dataset_service.upload_dataset(
            filename=file.filename,
            chunks=_iter_upload_chunks(file),
        )
    finally:
        await file.close()


@router.get(
    "",
    response_model=DatasetListResponse,
    summary="List registered datasets",
)
def list_datasets(
    dataset_service: Annotated[DatasetService, Depends(get_dataset_service)],
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> DatasetListResponse:
    """Return a paginated list of registered datasets."""
    return dataset_service.list_datasets(limit=limit, offset=offset)


@router.get(
    "/{dataset_id}",
    response_model=DatasetDetailResponse,
    summary="Retrieve dataset metadata and profile",
)
def get_dataset(
    dataset_id: UUID,
    dataset_service: Annotated[DatasetService, Depends(get_dataset_service)],
) -> DatasetDetailResponse:
    """Return metadata, inferred schema, and profile for one dataset."""
    return dataset_service.get_dataset(dataset_id)


@router.delete(
    "/{dataset_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    response_class=Response,
    summary="Delete a dataset and its stored file",
)
def delete_dataset(
    dataset_id: UUID,
    dataset_service: Annotated[DatasetService, Depends(get_dataset_service)],
) -> Response:
    """Delete dataset metadata, stored upload file, and materialized DuckDB table."""
    dataset_service.delete_dataset(dataset_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
