import asyncio
import json

from aiohttp import web

try:
    from .. import lineage as _lineage
    from ._common import lineage_call
except ImportError:
    import lineage as _lineage
    from routes._common import lineage_call

_db_connection = _lineage._db_connection


def register(routes, ctx):
    db_path = ctx.db_path
    managed_root = ctx.managed_root

    @routes.post("/image-manager/api/unlink-parent")
    async def unlink_parent_route(request):
        body = await request.json()
        child_uuid = body.get("child_uuid")
        if not child_uuid:
            raise web.HTTPBadRequest(reason="child_uuid required")
        result = await lineage_call(
            _lineage.unlink_parent, child_uuid, db_path, managed_root, not_found_status=400
        )
        return web.json_response(result)

    @routes.post("/image-manager/api/set-parent")
    async def set_parent_route(request):
        body = await request.json()
        child_uuid = body.get("child_uuid")
        parent_uuid = body.get("parent_uuid")
        if not child_uuid or not parent_uuid:
            raise web.HTTPBadRequest(reason="child_uuid and parent_uuid required")
        # Detect direct-child-swap case before general cycle check
        with _db_connection(db_path) as con:
            proposed_parent_row = con.execute(
                "SELECT parent_uuid, filename FROM images WHERE uuid = ?", (parent_uuid,)
            ).fetchone()
            child_row = con.execute(
                "SELECT filename FROM images WHERE uuid = ?", (child_uuid,)
            ).fetchone()
        if proposed_parent_row and proposed_parent_row[0] == child_uuid:
            raise web.HTTPConflict(
                text=json.dumps({
                    "code": "direct_child_proposed",
                    "child_name": child_row[0] if child_row else child_uuid,
                    "parent_name": proposed_parent_row[1] if proposed_parent_row else parent_uuid,
                }),
                content_type="application/json",
            )
        if body.get("enforce_chronological", False):
            with _db_connection(db_path) as con:
                row = con.execute(
                    "SELECT uuid, created_at FROM images WHERE uuid IN (?, ?)",
                    (child_uuid, parent_uuid),
                ).fetchall()
            by_uuid = {r[0]: r[1] for r in row}
            if by_uuid.get(parent_uuid, "") > by_uuid.get(child_uuid, ""):
                raise web.HTTPUnprocessableEntity(reason="Parent must be older than child")
        result = await lineage_call(
            _lineage.set_parent, child_uuid, parent_uuid, db_path, managed_root,
            not_found_status=400,
        )
        return web.json_response(result)

    @routes.post("/image-manager/api/set-parents-batch")
    async def set_parents_batch_route(request):
        body = await request.json()
        pairs = body.get("pairs", [])
        results = []
        errors = []
        loop = asyncio.get_event_loop()
        for pair in pairs:
            child_uuid = pair.get("child_uuid")
            parent_uuid = pair.get("parent_uuid")
            try:
                result = await loop.run_in_executor(
                    None, _lineage.set_parent, child_uuid, parent_uuid, db_path, managed_root
                )
                results.append(result)
            except Exception as e:
                errors.append({"child_uuid": child_uuid, "parent_uuid": parent_uuid, "error": str(e)})
        return web.json_response({"results": results, "errors": errors})

    @routes.post("/image-manager/api/delete-images")
    async def delete_images_route(request):
        body = await request.json()
        uuids = body.get("uuids", [])
        result = _lineage.delete_images(uuids, db_path)
        return web.json_response(result)

    @routes.post("/image-manager/api/swap-adjacent")
    async def swap_adjacent_route(request):
        body = await request.json()
        uuid_a = body.get("uuid_a")
        uuid_b = body.get("uuid_b")
        if not uuid_a or not uuid_b:
            raise web.HTTPBadRequest(reason="uuid_a and uuid_b required")
        await lineage_call(
            _lineage.swap_adjacent, uuid_a, uuid_b, db_path, managed_root, not_found_status=400
        )
        return web.json_response({"status": "swapped"})

    @routes.post("/image-manager/api/fork/{uuid}")
    async def fork_chain_route(request):
        img_uuid = request.match_info["uuid"]
        body = await request.json()
        target_root_name = body.get("root_name", "").strip()
        if not target_root_name:
            raise web.HTTPBadRequest(reason="root_name required")
        result = await lineage_call(
            _lineage.fork_chain, img_uuid, target_root_name, db_path, managed_root
        )
        return web.json_response(result)

    @routes.post("/image-manager/api/unfork/{uuid}")
    async def unfork_chain_route(request):
        img_uuid = request.match_info["uuid"]
        result = await lineage_call(_lineage.unfork_chain, img_uuid, db_path, managed_root)
        return web.json_response(result)

    async def _run_move(request, ids_key, lineage_move):
        """Shared move-* handler: validate ids and target_folder, map ValueError to 400."""
        body = await request.json()
        ids = body.get(ids_key, [])
        target_folder = (body.get("target_folder") or "").strip()
        if not ids or not target_folder:
            raise web.HTTPBadRequest(reason=f"{ids_key} and target_folder required")
        result = await lineage_call(
            lineage_move, ids, _lineage.MoveDestination(target_folder, db_path, managed_root),
            not_found_status=400,
        )
        return web.json_response(result)

    @routes.post("/image-manager/api/move-chains")
    async def move_chains_route(request):
        return await _run_move(request, "root_uuids", _lineage.move_chains)

    @routes.post("/image-manager/api/move-images")
    async def move_images_route(request):
        return await _run_move(request, "uuids", _lineage.move_images)

    @routes.get("/image-manager/api/order-violations")
    async def get_order_violations(request):
        with _db_connection(db_path) as con:
            rows = con.execute(
                """
                SELECT p.uuid, p.filename, p.created_at,
                       c.uuid, c.filename, c.created_at,
                       c.parent_uuid
                FROM images c
                JOIN images p ON c.parent_uuid = p.uuid
                WHERE p.created_at > c.created_at
                ORDER BY c.created_at
                """
            ).fetchall()
            result = []
            for r in rows:
                parent_uuid, parent_filename, parent_created_at, \
                    child_uuid, child_filename, child_created_at, _ = r
                # suggested: earliest created_at among siblings (same parent) + child itself
                candidates = con.execute(
                    """
                    SELECT uuid, filename, created_at FROM images
                    WHERE parent_uuid = ?
                    ORDER BY created_at ASC LIMIT 1
                    """,
                    (parent_uuid,)
                ).fetchone()
                result.append({
                    "parent_uuid": parent_uuid,
                    "parent_filename": parent_filename,
                    "parent_created_at": parent_created_at,
                    "child_uuid": child_uuid,
                    "child_filename": child_filename,
                    "child_created_at": child_created_at,
                    "suggested_uuid": candidates[0] if candidates else child_uuid,
                    "suggested_filename": candidates[1] if candidates else child_filename,
                    "suggested_created_at": candidates[2] if candidates else child_created_at,
                })
        return web.json_response(result)

    @routes.post("/image-manager/api/promote-child")
    async def promote_child_route(request):
        try:
            data = await request.json()
        except Exception:
            raise web.HTTPBadRequest(reason="invalid JSON")
        parent_uuid = data.get("parent_uuid")
        promoted_uuid = data.get("promoted_uuid")
        if not parent_uuid or not promoted_uuid:
            raise web.HTTPBadRequest(reason="parent_uuid and promoted_uuid required")
        try:
            result = await lineage_call(
                _lineage.promote_child, parent_uuid, promoted_uuid, db_path, managed_root,
                not_found_status=400,
            )
        except web.HTTPBadRequest as e:
            # This route reports errors as a JSON body rather than an HTTP reason.
            return web.json_response({"reason": e.reason}, status=400)
        return web.json_response(result)
