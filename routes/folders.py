import asyncio
import json
from pathlib import Path

from aiohttp import web

try:
    from .. import lineage as _lineage
    from ._common import lineage_call, query_params
except ImportError:
    import lineage as _lineage
    from routes._common import lineage_call, query_params

_db_connection = _lineage._db_connection


def register(routes, ctx):
    db_path = ctx.db_path
    managed_root = ctx.managed_root

    @routes.get("/image-manager/api/folders")
    async def get_folders(request):
        with _db_connection(db_path) as con:
            rows = con.execute(
                "SELECT root_name, COUNT(*) as cnt, MAX(created_at) as latest_tip_at "
                "FROM images GROUP BY root_name ORDER BY latest_tip_at DESC"
            ).fetchall()
        return web.json_response([
            {"root_name": r[0], "count": r[1], "latest_tip_at": r[2]}
            for r in rows
        ])

    @routes.post("/image-manager/api/import-folder")
    async def import_folder_route(request):
        body = await request.json()
        source_str = body.get("path", "").strip()
        if not source_str:
            raise web.HTTPBadRequest(reason="path required")
        source_path = Path(source_str)
        if not source_path.exists():
            raise web.HTTPBadRequest(reason=f"Path not found: {source_str}")
        if not source_path.is_dir():
            raise web.HTTPBadRequest(reason=f"Not a directory: {source_str}")
        if source_path.resolve() == Path(managed_root).resolve():
            raise web.HTTPBadRequest(reason="Source path must not be the managed folder")

        response = web.StreamResponse(headers={
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'X-Accel-Buffering': 'no',
        })
        await response.prepare(request)
        for status, msg in _lineage.import_folder(source_path, managed_root, db_path):
            await response.write(f"data: {json.dumps({'status': status, 'msg': msg})}\n\n".encode())
            await asyncio.sleep(0)
        return response

    @routes.get("/image-manager/api/merge-notices")
    async def get_merge_notices(request):
        return web.json_response(_lineage.get_pending_notices())

    @routes.delete("/image-manager/api/merge-notices/{notice_id}")
    async def dismiss_merge_notice(request):
        _lineage.dismiss_notice(request.match_info["notice_id"])
        return web.json_response({"status": "dismissed"})

    @routes.patch("/image-manager/api/folders/{root_name}")
    async def rename_folder_route(request):
        old_name = request.match_info["root_name"]
        body = await request.json()
        new_name = body.get("name", "").strip()
        merge = query_params(request).get("merge", "false").lower() == "true"
        if not new_name:
            raise web.HTTPBadRequest(reason="name must not be empty")
        result = await lineage_call(
            _lineage.rename_folder, old_name, new_name, db_path, managed_root,
            merge=merge, conflict_marker="already exists",
        )
        return web.json_response(result)

    @routes.delete("/image-manager/api/folders/{root_name}")
    async def delete_folder_route(request):
        root_name = request.match_info["root_name"]
        dry_run = query_params(request).get("dry_run", "false").lower() == "true"
        result = await lineage_call(
            _lineage.delete_folder, root_name, db_path, dry_run=dry_run,
            also_deleting=query_params(request).getall("also", []),
        )
        return web.json_response(result)

    @routes.post("/image-manager/api/rebuild")
    async def rebuild_index(request):
        count = _lineage.scan_and_import(managed_root, db_path)
        return web.json_response({"imported": count})
