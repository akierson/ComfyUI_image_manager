"""SQLite connection, schema setup and the in-memory notice list."""
import sqlite3
from contextlib import contextmanager
from pathlib import Path


# In-memory, per-process list of cross-day auto-merge notices. Deliberately not
# persisted — a low-stakes courtesy notice, lost on restart.
_pending_notices = []


def get_pending_notices() -> list:
    return _pending_notices


def dismiss_notice(notice_id: str) -> None:
    _pending_notices[:] = [n for n in _pending_notices if n["id"] != notice_id]



@contextmanager
def _db_connection(db_path: Path):
    con = sqlite3.connect(db_path, timeout=10)
    try:
        yield con
    finally:
        con.close()


def init_db(db_path: Path):
    with _db_connection(db_path) as con:
        con.execute("PRAGMA journal_mode=WAL")
        con.execute("PRAGMA synchronous=NORMAL")
        con.execute("""
            CREATE TABLE IF NOT EXISTS images (
                uuid TEXT PRIMARY KEY,
                parent_uuid TEXT,
                root_uuid TEXT NOT NULL,
                root_name TEXT NOT NULL,
                filename TEXT NOT NULL,
                abs_path TEXT NOT NULL,
                created_at TEXT NOT NULL,
                embedding BLOB,
                embedding_backend TEXT
            )
        """)
        existing = {row[1] for row in con.execute("PRAGMA table_info(images)")}
        if "embedding" not in existing:
            con.execute("ALTER TABLE images ADD COLUMN embedding BLOB")
        if "embedding_backend" not in existing:
            con.execute("ALTER TABLE images ADD COLUMN embedding_backend TEXT")
        if "positive_prompt" not in existing:
            con.execute("ALTER TABLE images ADD COLUMN positive_prompt TEXT")
        if "original_filename" not in existing:
            con.execute("ALTER TABLE images ADD COLUMN original_filename TEXT")
        if "loras" not in existing:
            con.execute("ALTER TABLE images ADD COLUMN loras TEXT")
        con.execute("""
            CREATE TABLE IF NOT EXISTS image_tags (
                image_uuid TEXT NOT NULL,
                tag        TEXT NOT NULL,
                PRIMARY KEY (image_uuid, tag)
            )
        """)
        con.commit()
