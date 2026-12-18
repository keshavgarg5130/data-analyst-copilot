from pydantic import BaseModel


class SystemInfoResponse(BaseModel):
    """Non-secret runtime configuration surfaced in the Settings page."""

    app_name: str
    version: str
    environment: str
    llm_provider: str
    llm_model: str
    ai_enabled: bool
    max_upload_mb: int
    max_query_rows: int
    max_dataset_rows: int
    max_dataset_columns: int
