from pathlib import Path

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.exceptions import ServiceUnavailableError
from app.db.database import check_db_connection
from app.schemas.health import HealthResponse, ReadinessResponse


class HealthService:
    """Service evaluating application liveness, version, and dependency readiness."""

    def __init__(self, settings: Settings, db_session: Session) -> None:
        self._settings = settings
        self._db_session = db_session

    def get_health(self) -> HealthResponse:
        """Return application health, version, environment, and SQLite status."""
        db_status = "ok"
        try:
            if not check_db_connection(self._db_session):
                db_status = "error"
        except Exception as exc:
            raise ServiceUnavailableError(
                message="Database health check failed.",
                details={"database": "error"},
            ) from exc

        return HealthResponse(
            status="ok",
            service=self._settings.app_name,
            version=self._settings.app_version,
            environment=self._settings.app_env,
            database=db_status,
        )

    def get_readiness(self) -> ReadinessResponse:
        """Verify SQLite connectivity and local storage directories are accessible."""
        checks: dict[str, str] = {"sqlite": "error", "storage": "error"}

        try:
            if check_db_connection(self._db_session):
                checks["sqlite"] = "ok"
        except Exception:
            checks["sqlite"] = "error"

        upload_ok = Path(self._settings.upload_dir).is_dir()
        duckdb_ok = Path(self._settings.duckdb_dir).is_dir()
        if upload_ok and duckdb_ok:
            checks["storage"] = "ok"

        if any(status != "ok" for status in checks.values()):
            raise ServiceUnavailableError(
                message="One or more runtime dependencies are not ready.",
                details={"checks": checks},
            )

        return ReadinessResponse(status="ready", checks=checks)
