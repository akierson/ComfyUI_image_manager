"""Shared image-filter building for list endpoints.

All fragments operate over the ``images i`` alias. The date condition also
requires the caller to join the chain-tip subquery as ``tip`` (``tip.latest``
is the newest created_at of the chain).
"""
import re

try:
    from . import lineage as _lineage
except ImportError:
    import lineage as _lineage

_TAG_TOKEN = re.compile(r"#(\S+)")


def parse_search(q: str):
    """Split a search string into (free_text, tags). ``#tokens`` become
    lowercased tags; the remaining text is stripped."""
    q = q or ""
    tags = [t.lower() for t in _TAG_TOKEN.findall(q)]
    return _TAG_TOKEN.sub("", q).strip(), tags


def sql_local_date(col: str, offset_minutes: int) -> str:
    """SQL expression for the local date of an ISO timestamp column."""
    if not offset_minutes:
        return f"date({col})"
    return f"date({col}, '{int(offset_minutes):+d} minutes')"


def py_local_date(iso: str, offset_minutes: int) -> str:
    """YYYY-MM-DD of a created_at string shifted by offset_minutes from UTC."""
    if not offset_minutes:
        return iso[:10]
    from datetime import datetime, timedelta, timezone
    try:
        dt = datetime.fromisoformat(iso)
    except ValueError:
        return iso[:10]
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return (dt.astimezone(timezone.utc) + timedelta(minutes=offset_minutes)).strftime("%Y-%m-%d")


def build_filter(folder=None, date=None, tz_offset_minutes=0, tags=(), text=None,
                 chain_folder=False, exact_tag=None):
    """Return (sql_fragment, params) over ``images i``; the fragment is "1=1"
    when nothing filters, so callers can always write ``WHERE <fragment>``.

    folder: a lineage.FolderFilter. By default it narrows i.root_name; with
        chain_folder=True a chain root row matches when ANY image of its chain
        (m.root_uuid = i.uuid) is in the folder.
    date: local YYYY-MM-DD of the chain tip (tip.latest), shifted by
        tz_offset_minutes.
    tags: all must match (fuzzy LIKE). text: fuzzy LIKE across root_name,
        filename, positive_prompt and loras.
    exact_tag: the legacy ``?tag=`` parameter (ADR 0021), matched with ``=``.
    """
    clauses = []
    params = []
    if folder is not None and folder.active:
        if chain_folder:
            frag, p = _lineage.root_name_in_folder_sql(folder, "m.root_name")
            clauses.append("EXISTS (SELECT 1 FROM images m WHERE m.root_uuid = i.uuid" + frag + ")")
        else:
            frag, p = _lineage.root_name_in_folder_sql(folder, "i.root_name")
            clauses.append(frag[len(" AND "):])
        params.extend(p)
    if date:
        clauses.append(f"{sql_local_date('tip.latest', tz_offset_minutes)} = ?")
        params.append(date)
    for tag in tags or ():
        clauses.append(
            "EXISTS (SELECT 1 FROM image_tags t WHERE t.image_uuid = i.uuid AND t.tag LIKE ?)"
        )
        params.append(f"%{tag.lower()}%")
    if exact_tag:
        # The unary + stops SQLite driving the query from the tag list, which
        # would change the row order of unordered selects.
        clauses.append("+i.uuid IN (SELECT image_uuid FROM image_tags WHERE tag = ?)")
        params.append(exact_tag)
    if text:
        clauses.append(
            "(i.root_name LIKE ? OR i.filename LIKE ? OR i.positive_prompt LIKE ? OR i.loras LIKE ?)"
        )
        params.extend([f"%{text}%"] * 4)
    if not clauses:
        return "1=1", []
    return " AND ".join(clauses), params
