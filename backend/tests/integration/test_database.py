from pathlib import Path

from sqlalchemy import text

from app.core.config import Settings
from app.db.database import (
    check_db_connection,
    create_db_engine,
    create_session_factory,
    init_db,
)


def test_init_db_creates_sqlite_file_and_enables_foreign_keys(tmp_path: Path) -> None:
    db_path = tmp_path / "db" / "metadata.db"
    settings = Settings(
        database_url=f"sqlite:///{db_path}",
        duckdb_dir=str(tmp_path / "duckdb"),
        upload_dir=str(tmp_path / "uploads"),
    )
    engine = create_db_engine(settings.database_url)

    try:
        init_db(engine, settings)
        assert db_path.is_file()

        session_factory = create_session_factory(engine)
        with session_factory() as session:
            assert check_db_connection(session) is True
            fk_enabled = session.execute(text("PRAGMA foreign_keys")).scalar_one()
            assert fk_enabled == 1
    finally:
        engine.dispose()
