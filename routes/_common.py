import asyncio
import dataclasses
import functools
import sqlite3
from pathlib import Path
from typing import Callable, Optional

from aiohttp import web

try:
    from .. import lineage as _lineage
except ImportError:
    import lineage as _lineage


async def lineage_call(fn, *args, not_found_status=404, conflict_marker=None, **kwargs):
    """Run a blocking lineage function in the executor and map ValueError to HTTP errors.

    A ValueError whose message contains "not found" becomes `not_found_status`
    (404 or 400); one containing `conflict_marker` becomes 409; any other
    becomes 400. The ValueError message is used as the HTTP reason.
    """
    loop = asyncio.get_running_loop()
    call = functools.partial(fn, *args, **kwargs) if kwargs else functools.partial(fn, *args)
    try:
        return await loop.run_in_executor(None, call)
    except ValueError as e:
        msg = str(e)
        if "not found" in msg and not_found_status == 404:
            raise web.HTTPNotFound(reason=msg)
        if conflict_marker and conflict_marker in msg:
            raise web.HTTPConflict(reason=msg)
        raise web.HTTPBadRequest(reason=msg)


@dataclasses.dataclass(frozen=True)
class RouteContext:
    """Shared state handed to every route module's `register(routes, ctx)`.

    maps_and_generations is late bound by the assembler (api.py), so it stays
    patchable as `api._maps_and_generations`.
    """

    db_path: Path
    managed_root: Path
    ws_send: Optional[Callable] = None
    pkg_dir: Optional[Path] = None
    dist_dir: Optional[Path] = None
    maps_and_generations: Optional[Callable] = None


def _named_rows(con, sql, params=()):
    """Run a query and return rows readable by column name."""
    cur = con.cursor()
    cur.row_factory = sqlite3.Row
    return cur.execute(sql, params).fetchall()


# Column sets of the images table selected through _named_rows.
_LINK_COLUMNS = ("uuid", "parent_uuid", "root_uuid")
_ROOT_CARD_COLUMNS = ("uuid", "root_name", "filename", "abs_path", "created_at", "parent_uuid")
_NODE_COLUMNS = ("uuid", "root_name", "filename", "created_at", "parent_uuid", "root_uuid")
_IMAGE_COLUMNS = _ROOT_CARD_COLUMNS + ("root_uuid",)


def _column_list(columns, table_alias=None):
    """The SELECT list for columns, each qualified by table_alias when given."""
    prefix = f"{table_alias}." if table_alias else ""
    return ", ".join(prefix + column for column in columns)


def _link_rows(con):
    """Every image's link columns (uuid, parent_uuid, root_uuid)."""
    return _named_rows(con, f"SELECT {_column_list(_LINK_COLUMNS)} FROM images")


def _maps_and_generations(rows, build_maps):
    """The lineage maps of rows and the generation of every uuid in them.
    build_maps is the lineage builder, which decides how a dangling parent counts."""
    lineage_maps = build_maps(rows)
    return lineage_maps, _lineage.compute_generations(lineage_maps.parent_map)


def query_params(request):
    """The request's URL query parameters (a read-only multidict)."""
    return request.rel_url.query


def _folder_filter(request):
    """The folder selected by the request's root_name / root_prefix parameters."""
    query = query_params(request)
    return _lineage.FolderFilter(query.get("root_name"), query.get("root_prefix"))


def _tz_offset(request) -> int:
    """Minutes to add to UTC to get the client's local time (e.g. -300 for UTC-5).
    Missing or invalid values mean UTC (0)."""
    try:
        return int(query_params(request).get("tz_offset_minutes", "0"))
    except ValueError:
        return 0


def _sql_local_date(col: str, offset_minutes: int) -> str:
    """SQL expression for the local date of an ISO timestamp column."""
    if not offset_minutes:
        return f"date({col})"
    return f"date({col}, '{offset_minutes:+d} minutes')"


def _py_local_date(iso: str, offset_minutes: int) -> str:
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
