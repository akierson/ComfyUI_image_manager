from pathlib import Path

from aiohttp import web

try:
    from .. import lineage as _lineage
    from ..workflow_export import build_send_workflow, NoWorkflowMetadata
except ImportError:
    import lineage as _lineage
    from workflow_export import build_send_workflow, NoWorkflowMetadata

_db_connection = _lineage._db_connection


def register(routes, ctx):
    db_path = ctx.db_path
    ws_send = ctx.ws_send

    @routes.get("/image-manager/api/workflow/{uuid}")
    async def get_workflow(request):
        img_uuid = request.match_info["uuid"]
        with _db_connection(db_path) as con:
            row = con.execute(
                "SELECT abs_path, filename FROM images WHERE uuid = ?", (img_uuid,)
            ).fetchone()
        if not row or not Path(row[0]).exists():
            raise web.HTTPNotFound()

        try:
            workflow = build_send_workflow(row[0], row[1])
        except NoWorkflowMetadata as e:
            raise web.HTTPNotFound(reason=str(e))
        return web.json_response(workflow)

    @routes.post("/image-manager/api/send-to-comfy/{uuid}")
    async def send_to_comfy(request):
        img_uuid = request.match_info["uuid"]
        with _db_connection(db_path) as con:
            row = con.execute(
                "SELECT abs_path, filename FROM images WHERE uuid = ?", (img_uuid,)
            ).fetchone()
        if not row or not Path(row[0]).exists():
            raise web.HTTPNotFound()

        try:
            workflow = build_send_workflow(row[0], row[1])
        except NoWorkflowMetadata as e:
            raise web.HTTPNotFound(reason=str(e))

        _send = ws_send
        if _send is None:
            try:
                from server import PromptServer
                _send = PromptServer.instance.send_sync
            except Exception:
                pass
        if _send is not None:
            _send("im_load_workflow", {"workflow": workflow})

        return web.json_response({"ok": True})
