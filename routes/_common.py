import asyncio
import dataclasses
import functools
import sqlite3
from pathlib import Path
from typing import Callable, Optional

from aiohttp import web

try:
    from .. import image_query as _image_query
    from .. import lineage as _lineage
except ImportError:
    import image_query as _image_query
    import lineage as _lineage

_db_connection = _lineage._db_connection


@dataclasses.dataclass(frozen=True)
class ErrorMap:
    """How lineage_call turns a ValueError into an HTTP error.

    With not_found_is_404, a message containing "not found" becomes 404. A
    message containing conflict_marker becomes 409. Anything else becomes 400.
    """

    not_found_is_404: bool = True
    conflict_marker: Optional[str] = None


async def lineage_call(fn, *args, errors=ErrorMap(), **kwargs):
    """Run a blocking lineage function in the executor and map ValueError to HTTP
    errors as `errors` says. The ValueError message is used as the HTTP reason.
    """
    loop = asyncio.get_running_loop()
    try:
        return await loop.run_in_executor(None, functools.partial(fn, *args, **kwargs))
    except ValueError as e:
        msg = str(e)
        if errors.not_found_is_404 and "not found" in msg:
            raise web.HTTPNotFound(reason=msg)
        if errors.conflict_marker and errors.conflict_marker in msg:
            raise web.HTTPConflict(reason=msg)
        raise web.HTTPBadRequest(reason=msg)


lineage_call_400 = functools.partial(lineage_call, errors=ErrorMap(not_found_is_404=False))


@dataclasses.dataclass(frozen=True)
class RouteContext:
    """Shared state handed to every route module's `register(routes, ctx)`.

    lineage_maps_with_generations is late bound by the assembler (api.py), so it
    stays patchable as `api._maps_and_generations`.
    """

    db_path: Path
    managed_root: Path
    ws_send: Optional[Callable] = None
    pkg_dir: Optional[Path] = None
    dist_dir: Optional[Path] = None
    lineage_maps_with_generations: Optional[Callable] = None


def _named_rows(con, sql, params=()):
    cur = con.cursor()
    cur.row_factory = sqlite3.Row
    return cur.execute(sql, params).fetchall()


_LINK_COLUMNS = ("uuid", "parent_uuid", "root_uuid")
_ROOT_CARD_COLUMNS = ("uuid", "root_name", "filename", "abs_path", "created_at", "parent_uuid")
_NODE_COLUMNS = ("uuid", "root_name", "filename", "created_at", "parent_uuid", "root_uuid")
_IMAGE_COLUMNS = _ROOT_CARD_COLUMNS + ("root_uuid",)


def _column_list(columns, table_alias=None):
    prefix = f"{table_alias}." if table_alias else ""
    return ", ".join(prefix + column for column in columns)


def _link_rows(con):
    return _named_rows(con, f"SELECT {_column_list(_LINK_COLUMNS)} FROM images")


def _lineage_maps_with_generations(rows, build_maps):
    """The lineage maps of rows and the generation of every uuid in them.
    build_maps is the lineage builder, which decides how a dangling parent counts."""
    lineage_maps = build_maps(rows)
    return lineage_maps, _lineage.compute_generations(lineage_maps.parent_map)


def query_params(request):
    return request.rel_url.query


def _folder_filter(request):
    query = query_params(request)
    return _lineage.FolderFilter(query.get("root_name"), query.get("root_prefix"))


def _tz_offset(request) -> int:
    """Minutes to add to UTC to get the client's local time (e.g. -300 for UTC-5).
    Missing or invalid values mean UTC (0)."""
    try:
        return int(query_params(request).get("tz_offset_minutes", "0"))
    except ValueError:
        return 0
