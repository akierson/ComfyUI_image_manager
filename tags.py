"""Tag store: owns the Tag invariants (trimmed, lowercase, non-empty, idempotent).

Depends on the ``image_tags`` table created in ``lineage.init_db``. The table is
independent of ``images`` so tags survive the Startup Scan database rebuild.
"""
from pathlib import Path

try:
    from . import lineage as _lineage
except ImportError:
    import lineage as _lineage


def normalize(tag: str) -> str:
    """Trim and lowercase a tag. Raises ValueError if empty or whitespace-only."""
    result = (tag or "").strip().lower()
    if not result:
        raise ValueError("tag required")
    return result


def tags_for(con, uuid: str) -> list[str]:
    """Return the sorted tags of one image using an open connection."""
    return [r[0] for r in con.execute(
        "SELECT tag FROM image_tags WHERE image_uuid = ? ORDER BY tag", (uuid,)
    )]


def add_tag(db_path: Path, uuid: str, tag: str) -> list[str]:
    tag = normalize(tag)
    with _lineage._db_connection(db_path) as con:
        con.execute(
            "INSERT OR IGNORE INTO image_tags (image_uuid, tag) VALUES (?, ?)",
            (uuid, tag),
        )
        con.commit()
        return tags_for(con, uuid)


def remove_tag(db_path: Path, uuid: str, tag: str) -> list[str]:
    tag = normalize(tag)
    with _lineage._db_connection(db_path) as con:
        con.execute(
            "DELETE FROM image_tags WHERE image_uuid = ? AND tag = ?", (uuid, tag)
        )
        con.commit()
        return tags_for(con, uuid)


def list_tags(db_path: Path) -> list[tuple[str, int]]:
    """All tags with usage counts, ordered by count descending then name."""
    with _lineage._db_connection(db_path) as con:
        return [(t, c) for t, c in con.execute(
            "SELECT tag, COUNT(*) FROM image_tags GROUP BY tag ORDER BY COUNT(*) DESC, tag"
        )]
