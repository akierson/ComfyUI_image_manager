import asyncio
from pathlib import Path

from aiohttp import web

try:
    from .. import lineage as _lineage
    from .. import workflow_parser as _workflow_parser
    from .. import tags as _tags
    from .. import file_manager as _file_manager
    from ._common import _named_rows, _column_list, _LINK_COLUMNS
except ImportError:
    import lineage as _lineage
    import workflow_parser as _workflow_parser
    import tags as _tags
    import file_manager as _file_manager
    from routes._common import _named_rows, _column_list, _LINK_COLUMNS

_db_connection = _lineage._db_connection


def register(routes, ctx):
    db_path = ctx.db_path
    managed_root = ctx.managed_root

    @routes.post("/image-manager/api/import")
    async def import_image_route(request):
        from PIL import Image as PilImage
        import io
        reader = await request.multipart()
        pil_img = None
        filename = "imported.png"
        async for part in reader:
            if part.name == "file":
                data = await part.read()
                pil_img = PilImage.open(io.BytesIO(data))
            elif part.name == "filename":
                filename = (await part.read()).decode()
        if pil_img is None:
            raise web.HTTPBadRequest(reason="No file provided")
        result = _lineage.import_image(pil_img, filename, managed_root, db_path)
        return web.json_response(result)

    @routes.get("/image-manager/api/metadata/{uuid}")
    async def get_metadata(request):
        img_uuid = request.match_info["uuid"]

        def _read():
            with _db_connection(db_path) as con:
                row = con.execute(
                    "SELECT uuid, root_name, root_uuid, parent_uuid, filename, abs_path, created_at "
                    "FROM images WHERE uuid = ?",
                    (img_uuid,),
                ).fetchone()
                if not row:
                    return None
                _uuid, root_name, root_uuid, parent_uuid, filename, abs_path, created_at = row
                # Gather the ancestor slice {uuid: parent_uuid}; a dangling
                # parent is mapped to None so it is not counted as a hop.
                ancestor_rows_by_uuid = {}
                current = img_uuid
                while current is not None and current not in ancestor_rows_by_uuid:
                    matching_rows = _named_rows(
                        con,
                        f"SELECT {_column_list(_LINK_COLUMNS)} FROM images WHERE uuid = ?",
                        (current,),
                    )
                    if not matching_rows:
                        break
                    ancestor_rows_by_uuid[current] = matching_rows[0]
                    current = matching_rows[0]["parent_uuid"]
                _, generations = ctx.maps_and_generations(
                    ancestor_rows_by_uuid.values(), _lineage.build_lineage_maps_unlinking_dangling)
                generation = generations[img_uuid]
                tags = _tags.tags_for(con, img_uuid)
            return (_uuid, root_name, root_uuid, parent_uuid, filename, abs_path, created_at, generation, tags)

        loop = asyncio.get_event_loop()
        db_result = await loop.run_in_executor(None, _read)
        if db_result is None:
            raise web.HTTPNotFound()

        _uuid, root_name, root_uuid, parent_uuid, filename, abs_path, created_at, generation, tags = db_result
        file_path = Path(abs_path)
        file_size = file_path.stat().st_size if file_path.exists() else 0

        # Parse workflow metadata from PNG "prompt" chunk
        workflow_data = {"has_workflow": False}
        if file_path.exists():
            from PIL import Image as _PilImage
            import json as _json
            pil = _PilImage.open(file_path)
            raw_prompt = pil.text.get("prompt") if hasattr(pil, "text") else None
            if raw_prompt:
                try:
                    prompt_dict = _json.loads(raw_prompt)
                    workflow_data = _workflow_parser.parse_workflow(prompt_dict)
                except Exception:
                    pass

        # Width and height from actual PNG dimensions
        width, height = None, None
        if file_path.exists():
            from PIL import Image as _PilImage2
            try:
                pil2 = _PilImage2.open(file_path)
                width, height = pil2.size
            except Exception:
                pass

        result = {
            "uuid": _uuid,
            "root_name": root_name,
            "root_uuid": root_uuid,
            "parent_uuid": parent_uuid,
            "filename": filename,
            "abs_path": abs_path,
            "created_at": created_at,
            "generation": generation,
            "file_size": file_size,
            "width": width,
            "height": height,
            "tags": tags,
        }
        result.update(workflow_data)
        return web.json_response(result)

    @routes.get("/image-manager/api/image/{uuid}")
    async def get_image(request):
        img_uuid = request.match_info["uuid"]
        with _db_connection(db_path) as con:
            row = con.execute("SELECT abs_path FROM images WHERE uuid = ?", (img_uuid,)).fetchone()
        if not row or not Path(row[0]).exists():
            raise web.HTTPNotFound()
        return web.FileResponse(row[0])

    @routes.post("/image-manager/api/reveal/{uuid}")
    async def reveal_image(request):
        img_uuid = request.match_info["uuid"]
        with _db_connection(db_path) as con:
            row = con.execute("SELECT abs_path FROM images WHERE uuid = ?", (img_uuid,)).fetchone()
        if not row or not Path(row[0]).exists():
            raise web.HTTPNotFound()
        try:
            _file_manager.reveal_in_file_manager(Path(row[0]))
        except Exception as e:
            return web.json_response({"reason": f"could not open file manager: {e}"}, status=500)
        return web.json_response({"ok": True})
