import asyncio
import json
import re
import sqlite3
from pathlib import Path

from aiohttp import web

try:
    from . import lineage as _lineage
    from . import workflow_parser as _workflow_parser
    from . import embeddings as _embeddings
    from . import tags as _tags
    from . import file_manager as _file_manager
    from .workflow_export import build_send_workflow, NoWorkflowMetadata
except ImportError:
    import tags as _tags
    import file_manager as _file_manager
    import lineage as _lineage
    import workflow_parser as _workflow_parser
    import embeddings as _embeddings
    from workflow_export import build_send_workflow, NoWorkflowMetadata

_db_connection = _lineage._db_connection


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


def route_path_from_pattern(pattern: str) -> str:
    """Turn a resource's regex pattern back into an aiohttp route path (unescape literals, restore {name:regex})."""
    path = re.sub(r"\\(.)", r"\1", pattern)
    return re.sub(r"\(\?P<(\w+)>([^)]*)\)", lambda m: "{%s:%s}" % (m.group(1), m.group(2)), path)


def mount_routes(api_app: web.Application, target_app: web.Application) -> None:
    """Add each route of api_app to target_app individually (no subapp path prefix).

    Dynamic resources are re-added from their regex pattern, because `canonical`
    drops custom regexes such as `{tail:.*}` and would stop matching nested paths.
    """
    for resource in api_app.router.resources():
        info = resource.get_info()
        if isinstance(resource, web.StaticResource):
            target_app.router.add_static(resource.canonical, info["directory"])
            continue
        path = resource.canonical
        pattern = info.get("pattern")
        if pattern is not None:
            path = route_path_from_pattern(pattern.pattern)
        for route in resource:
            target_app.router.add_route(route.method, path, route.handler)


def build_app(managed_root: Path, db_path: Path, ws_send=None, dist_dir: Path | None = None) -> web.Application:
    dist_dir = Path(dist_dir) if dist_dir is not None else Path(__file__).parent / "dist"
    app = web.Application()
    routes = web.RouteTableDef()

    @routes.get("/image-manager")
    async def index(request):
        built = dist_dir / "index.html"
        if built.exists():
            return web.FileResponse(built)
        html_path = Path(__file__).parent / "web" / "index.html"
        if html_path.exists():
            return web.FileResponse(html_path)
        return web.Response(text="<html><body>Image Manager</body></html>", content_type="text/html")

    @routes.get("/image-manager/legacy")
    async def legacy_index(request):
        return web.FileResponse(Path(__file__).parent / "web" / "index.html")

    @routes.get("/image-manager/app/{tail:.*}")
    async def app_asset(request):
        target = (dist_dir / request.match_info["tail"]).resolve()
        if not target.is_relative_to(dist_dir.resolve()) or not target.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(target)

    @routes.get("/image-manager/favicon.svg")
    async def favicon(request):
        path = Path(__file__).parent / "web" / "favicon.svg"
        return web.FileResponse(path)

    def _name_filter_clause(name_filter, prefix_filter, col="i.root_name"):
        """Return (sql_fragment, params) for exact root_name or prefix filter."""
        if name_filter:
            return f" AND {col} = ?", [name_filter]
        if prefix_filter:
            return f" AND ({col} = ? OR {col} LIKE ?)", [prefix_filter, prefix_filter + "/%"]
        return "", []

    @routes.get("/image-manager/api/roots")
    async def get_roots(request):
        date_filter = query_params(request).get("date")
        tz_offset = _tz_offset(request)
        name_filter = query_params(request).get("root_name")
        prefix_filter = query_params(request).get("root_prefix")
        tag_filter = query_params(request).get("tag")

        def _read():
            where = "i.parent_uuid IS NULL"
            params = []
            if date_filter:
                where += f" AND {_sql_local_date('tip.latest', tz_offset)} = ?"
                params.append(date_filter)
            # A chain card matches when ANY image of the chain is in the folder.
            name_clause, name_params = _name_filter_clause(name_filter, prefix_filter, col="m.root_name")
            if name_clause:
                where += (" AND EXISTS (SELECT 1 FROM images m WHERE m.root_uuid = i.uuid"
                          + name_clause + ")")
                params.extend(name_params)
            tag_join = "JOIN image_tags t ON t.image_uuid = i.uuid AND t.tag = ?" if tag_filter else ""
            with _db_connection(db_path) as con:
                tag_params = [tag_filter] if tag_filter else []
                rows = _named_rows(
                    con,
                    f"SELECT {_column_list(_ROOT_CARD_COLUMNS, 'i')} "
                    f"FROM images i "
                    f"JOIN (SELECT root_uuid, MAX(created_at) as latest FROM images GROUP BY root_uuid) tip "
                    f"  ON tip.root_uuid = i.uuid "
                    f"{tag_join} "
                    f"WHERE {where} ORDER BY tip.latest DESC",
                    tag_params + params
                )
                folder_clause, folder_params = _name_filter_clause(
                    name_filter, prefix_filter, col="root_name")
                result = []
                for r in rows:
                    chain_uuid = r["uuid"]
                    # Descendants exclude the chain root itself.
                    descendant_count = con.execute(
                        "SELECT COUNT(*) FROM images WHERE root_uuid = ? AND uuid != ?",
                        (chain_uuid, chain_uuid)
                    ).fetchone()[0]
                    tip = _named_rows(
                        con,
                        "SELECT uuid, created_at, filename FROM images WHERE root_uuid = ? ORDER BY created_at DESC LIMIT 1",
                        (chain_uuid,)
                    )[0]
                    tip_stem = tip["filename"].split("/")[-1].rsplit(".", 1)[0] if tip["filename"] else None
                    folder_count = con.execute(
                        f"SELECT COUNT(*) FROM images WHERE root_uuid = ?{folder_clause}",
                        [chain_uuid] + folder_params,
                    ).fetchone()[0]
                    result.append({
                        "folder_count": folder_count,
                        "chain_total": descendant_count + 1,
                        "uuid": chain_uuid,
                        "root_name": r["root_name"],
                        "filename": r["filename"],
                        "abs_path": r["abs_path"],
                        "created_at": r["created_at"],
                        "parent_uuid": r["parent_uuid"],
                        "descendant_count": descendant_count,
                        "latest_uuid": tip["uuid"],
                        "latest_created_at": tip["created_at"],
                        "latest_filename": tip_stem,
                    })
            return result

        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(None, _read)
        return web.json_response(result)

    @routes.get("/image-manager/api/all-images")
    async def get_all_images(request):
        from collections import Counter
        date_filter = query_params(request).get("date")
        tz_offset = _tz_offset(request)
        name_filter = query_params(request).get("root_name")
        prefix_filter = query_params(request).get("root_prefix")
        orphan_filter = query_params(request).get("orphan", "").lower() == "true"
        tag_filter = query_params(request).get("tag")

        def _read():
            with _db_connection(db_path) as con:
                if date_filter:
                    params = []
                    where = f"i.parent_uuid IS NULL AND {_sql_local_date('tip.latest', tz_offset)} = ?"
                    params.append(date_filter)
                    name_clause, name_params = _name_filter_clause(name_filter, prefix_filter)
                    where += name_clause
                    params.extend(name_params)
                    rows = _named_rows(
                        con,
                        f"SELECT {_column_list(_IMAGE_COLUMNS, 'i')} "
                        f"FROM images i "
                        f"JOIN (SELECT root_uuid, MAX(created_at) as latest FROM images GROUP BY root_uuid) tip "
                        f"  ON tip.root_uuid = i.uuid "
                        f"WHERE {where}",
                        params,
                    )
                elif name_filter or prefix_filter:
                    name_clause, name_params = _name_filter_clause(name_filter, prefix_filter, col="root_name")
                    rows = _named_rows(
                        con,
                        f"SELECT {_column_list(_IMAGE_COLUMNS)} "
                        f"FROM images WHERE 1=1{name_clause} ORDER BY created_at DESC",
                        name_params,
                    )
                else:
                    rows = _named_rows(con, f"SELECT {_column_list(_IMAGE_COLUMNS)} FROM images")
                if tag_filter:
                    tagged_uuids = {
                        r[0] for r in con.execute(
                            "SELECT image_uuid FROM image_tags WHERE tag = ?", (tag_filter,)
                        )
                    }
                    rows = [r for r in rows if r["uuid"] in tagged_uuids]
                all_rows = _link_rows(con)
            return rows, all_rows

        loop = asyncio.get_event_loop()
        rows, all_rows = await loop.run_in_executor(None, _read)

        global_root_counts = Counter(r["root_uuid"] for r in all_rows)

        all_lineage, generations = _maps_and_generations(all_rows, _lineage.build_lineage_maps)
        forked_roots = _lineage.compute_forked_roots(all_lineage.parent_map, all_lineage.root_map)

        result = [
            {"uuid": r["uuid"], "root_name": r["root_name"], "filename": r["filename"],
             "abs_path": r["abs_path"], "created_at": r["created_at"],
             "parent_uuid": r["parent_uuid"], "root_uuid": r["root_uuid"],
             "generation": generations[r["uuid"]],
             "orphan": global_root_counts[r["root_uuid"]] == 1,
             "is_forked_root": forked_roots[r["uuid"]]}
            for r in rows
        ]
        if orphan_filter:
            result = [item for item in result if item["orphan"]]
        return web.json_response(result)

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

    @routes.get("/image-manager/api/leaf-strips")
    async def get_leaf_strips(request):
        date_filter = query_params(request).get("date")
        tz_offset = _tz_offset(request)
        name_filter = query_params(request).get("root_name")
        prefix_filter = query_params(request).get("root_prefix")
        with _db_connection(db_path) as con:
            rows = _named_rows(con, f"SELECT {_column_list(_NODE_COLUMNS)} FROM images")
        by_uuid = {r["uuid"]: dict(r) for r in rows}
        # Build same-chain children map
        children = {}  # parent_uuid -> [child_uuid, ...]
        for r in by_uuid.values():
            p = r["parent_uuid"]
            if p and by_uuid.get(p) and by_uuid[p]["root_uuid"] == r["root_uuid"]:
                children.setdefault(p, []).append(r["uuid"])
        leaves = [r for r in by_uuid.values() if r["uuid"] not in children]

        # A dangling parent is mapped to None (not a forked root).
        strip_lineage = _lineage.build_lineage_maps_unlinking_dangling(rows)
        forked_roots = _lineage.compute_forked_roots(strip_lineage.parent_map, strip_lineage.root_map)

        def in_folder(item):
            return _lineage.root_name_in_folder(item["root_name"], name_filter, prefix_filter)

        result = []
        for leaf in leaves:
            if date_filter and _py_local_date(leaf["created_at"], tz_offset) != date_filter:
                continue
            strip = [leaf]
            cur = by_uuid.get(leaf["parent_uuid"])
            while cur and cur["root_uuid"] == leaf["root_uuid"]:
                strip.append(cur)
                cur = by_uuid.get(cur["parent_uuid"])
            # A row appears when any image of its strip is in the folder.
            if (name_filter or prefix_filter) and not any(in_folder(i) for i in strip):
                continue
            result.append({
                "leaf_uuid": leaf["uuid"],
                "root_uuid": leaf["root_uuid"],
                "root_name": leaf["root_name"],
                "leaf_name": leaf["filename"],
                "generation": len(strip) - 1,
                "images": [{"uuid": i["uuid"], "filename": i["filename"],
                             "created_at": i["created_at"],
                             "is_forked_root": forked_roots[i["uuid"]],
                             "in_folder": in_folder(i)} for i in strip],
            })
        result.sort(key=lambda s: s["images"][0]["created_at"], reverse=True)
        return web.json_response(result)

    @routes.get("/image-manager/api/tree/{root_uuid}")
    async def get_tree(request):
        root_uuid = request.match_info["root_uuid"]
        with _db_connection(db_path) as con:
            # A mid-chain entry shows the whole chain, whatever the folders of its images.
            entry_row = con.execute(
                "SELECT root_uuid FROM images WHERE uuid = ?", (root_uuid,)
            ).fetchone()
            if entry_row and entry_row[0]:
                root_uuid = entry_row[0]

            entry_row = con.execute(
                "SELECT root_uuid FROM images WHERE uuid = ?", (root_uuid,)
            ).fetchone()
            if not entry_row:
                raise web.HTTPNotFound()
            chain_root = entry_row[0]

            # Fetch the whole chain plus its one-level cross-chain stubs up front.
            node_columns = _column_list(_NODE_COLUMNS)
            chain_rows = {
                r["uuid"]: r for r in _named_rows(
                    con,
                    "SELECT " + node_columns + " FROM images WHERE root_uuid = ? ORDER BY rowid",
                    (chain_root,),
                )
            }
            stub_rows = _named_rows(
                con,
                "SELECT " + node_columns + " FROM images WHERE root_uuid != ? AND parent_uuid IN "
                "(SELECT uuid FROM images WHERE root_uuid = ?) ORDER BY rowid",
                (chain_root, chain_root),
            )
            children_of = {}
            for u, r in chain_rows.items():
                if r["parent_uuid"] in chain_rows:
                    children_of.setdefault(r["parent_uuid"], []).append(u)
            stubs_of = {}
            for r in stub_rows:
                stubs_of.setdefault(r["parent_uuid"], []).append(r)
            # Parents outside the chain count as "no parent" so depth is chain-relative.
            _, gens = _maps_and_generations(
                chain_rows.values(), _lineage.build_lineage_maps_unlinking_dangling)

            def build_node(img_uuid, offset, visited):
                """offset maps a precomputed chain depth to the displayed generation."""
                if img_uuid in visited:
                    return None
                visited.add(img_uuid)
                row = chain_rows.get(img_uuid)
                if not row:
                    return None
                generation = gens[img_uuid] + offset
                children = [
                    n for n in (build_node(c, offset, visited) for c in children_of.get(img_uuid, []))
                    if n is not None
                ]
                node = {
                    "uuid": row["uuid"],
                    "root_name": row["root_name"],
                    "filename": row["filename"],
                    "created_at": row["created_at"],
                    "parent_uuid": row["parent_uuid"],
                    "generation": generation,
                    "cross_chain": False,
                    "children": children,
                }
                # Cross-chain stubs are always leaves — never recurse into their descendants
                for srow in stubs_of.get(img_uuid, []):
                    if srow["uuid"] in visited:
                        continue
                    visited.add(srow["uuid"])
                    node["children"].append({
                        "uuid": srow["uuid"],
                        "root_name": srow["root_name"],
                        "filename": srow["filename"],
                        "created_at": srow["created_at"],
                        "parent_uuid": srow["parent_uuid"],
                        "generation": generation + 1,
                        "cross_chain": True,
                        "children": [],
                    })
                # At the chain root, also surface members whose parent_uuid is outside the chain.
                # This handles the case where a chain was reorganised (root_uuid updated) but
                # parent_uuid still points to a node in another chain. Display quirk (preserved):
                # each such member shows root generation + 1, and its descendants continue from it.
                if img_uuid == chain_root:
                    seen = {c["uuid"] for c in node["children"]} | {img_uuid}
                    for oid, orow in chain_rows.items():
                        if oid == img_uuid or oid in seen:
                            continue
                        if orow["parent_uuid"] is not None and orow["parent_uuid"] in chain_rows:
                            continue
                        orphan_node = build_node(oid, generation + 1 - gens[oid], visited)
                        if orphan_node:
                            node["children"].append(orphan_node)
                            seen.add(oid)
                return node

            tree = build_node(root_uuid, -gens[root_uuid], set())
            if not tree:
                raise web.HTTPNotFound()
            # If the root's parent belongs to a different chain, surface its chain info for ghost navigation
            root_parent_uuid = tree.get("parent_uuid")
            if root_parent_uuid:
                parent_row = con.execute(
                    "SELECT root_uuid, root_name FROM images WHERE uuid = ?", (root_parent_uuid,)
                ).fetchone()
                # Compare parent's chain against this node's actual root_uuid (not just the route param,
                # which may differ from the stored root_uuid for non-root entry points)
                this_root_row = con.execute(
                    "SELECT root_uuid FROM images WHERE uuid = ?", (root_uuid,)
                ).fetchone()
                this_chain_root = this_root_row[0] if this_root_row else root_uuid
                if parent_row and parent_row[0] != this_chain_root:
                    tree["parent_root_uuid"] = parent_row[0]
                    tree["parent_root_name"] = parent_row[1]
        return web.json_response(tree)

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

    @routes.post("/image-manager/api/unlink-parent")
    async def unlink_parent_route(request):
        body = await request.json()
        child_uuid = body.get("child_uuid")
        if not child_uuid:
            raise web.HTTPBadRequest(reason="child_uuid required")
        try:
            loop = asyncio.get_event_loop()
            result = await loop.run_in_executor(
                None, _lineage.unlink_parent, child_uuid, db_path, managed_root
            )
        except ValueError as e:
            raise web.HTTPBadRequest(reason=str(e))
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
        try:
            loop = asyncio.get_event_loop()
            result = await loop.run_in_executor(
                None, _lineage.set_parent, child_uuid, parent_uuid, db_path, managed_root
            )
        except ValueError as e:
            raise web.HTTPBadRequest(reason=str(e))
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
        try:
            _lineage.swap_adjacent(uuid_a, uuid_b, db_path, managed_root)
        except ValueError as e:
            raise web.HTTPBadRequest(reason=str(e))
        return web.json_response({"status": "swapped"})

    @routes.post("/image-manager/api/fork/{uuid}")
    async def fork_chain_route(request):
        img_uuid = request.match_info["uuid"]
        body = await request.json()
        target_root_name = body.get("root_name", "").strip()
        if not target_root_name:
            raise web.HTTPBadRequest(reason="root_name required")
        try:
            result = _lineage.fork_chain(img_uuid, target_root_name, db_path, managed_root)
        except ValueError as e:
            msg = str(e)
            if "not found" in msg:
                raise web.HTTPNotFound(reason=msg)
            raise web.HTTPBadRequest(reason=msg)
        return web.json_response(result)

    @routes.post("/image-manager/api/unfork/{uuid}")
    async def unfork_chain_route(request):
        img_uuid = request.match_info["uuid"]
        try:
            result = _lineage.unfork_chain(img_uuid, db_path, managed_root)
        except ValueError as e:
            msg = str(e)
            if "not found" in msg:
                raise web.HTTPNotFound(reason=msg)
            raise web.HTTPBadRequest(reason=msg)
        return web.json_response(result)

    async def _run_move(request, ids_key, lineage_move):
        """Shared move-* handler: validate ids and target_folder, map ValueError to 400."""
        body = await request.json()
        ids = body.get(ids_key, [])
        target_folder = (body.get("target_folder") or "").strip()
        if not ids or not target_folder:
            raise web.HTTPBadRequest(reason=f"{ids_key} and target_folder required")
        try:
            result = lineage_move(
                ids, _lineage.MoveDestination(target_folder, db_path, managed_root)
            )
        except ValueError as e:
            raise web.HTTPBadRequest(reason=str(e))
        return web.json_response(result)

    @routes.post("/image-manager/api/move-chains")
    async def move_chains_route(request):
        return await _run_move(request, "root_uuids", _lineage.move_chains)

    @routes.post("/image-manager/api/move-images")
    async def move_images_route(request):
        return await _run_move(request, "uuids", _lineage.move_images)

    @routes.post("/image-manager/api/import-folder")
    async def import_folder_route(request):
        import asyncio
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

    async def _ensure_embeddings_cached(rows, backend, emit):
        """Return {uuid: embedding} for rows (uuid, abs_path, blob, backend, ...),
        computing missing ones and writing back only the newly computed."""
        import numpy as np

        all_embeddings, newly_computed = _embeddings.ensure_embeddings(
            [r[:4] for r in rows], backend
        )
        if newly_computed:
            n = len(newly_computed)
            await emit({"status": "progress", "current": n, "total": n})
            with _db_connection(db_path) as con:
                for img_uuid, emb in newly_computed.items():
                    con.execute(
                        "UPDATE images SET embedding = ?, embedding_backend = ? WHERE uuid = ?",
                        (emb.astype(np.float32).tobytes(), backend, img_uuid),
                    )
                con.commit()
        return all_embeddings

    @routes.post("/image-manager/api/cluster")
    async def cluster_images(request):
        import asyncio
        import numpy as np

        response = web.StreamResponse(headers={
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        })
        await response.prepare(request)

        async def emit(obj):
            await response.write(f"data: {json.dumps(obj)}\n\n".encode())
            await asyncio.sleep(0)

        date_filter = query_params(request).get("date")
        tz_offset = _tz_offset(request)
        name_filter = query_params(request).get("root_name")
        k_scale = max(0.1, min(10.0, float(query_params(request).get("k_scale", "1.0"))))
        with _db_connection(db_path) as con:
            if date_filter or name_filter:
                where_clauses = []
                params = []
                if date_filter:
                    where_clauses.append(f"{_sql_local_date('tip.latest', tz_offset)} = ?")
                    params.append(date_filter)
                if name_filter:
                    where_clauses.append("i.root_name = ?")
                    params.append(name_filter)
                where = " AND ".join(where_clauses)
                rows = con.execute(
                    f"SELECT i.uuid, i.abs_path, i.embedding, i.embedding_backend, "
                    f"       i.root_uuid, i.parent_uuid, i.filename, i.created_at "
                    f"FROM images i "
                    f"JOIN (SELECT root_uuid, MAX(created_at) as latest FROM images GROUP BY root_uuid) tip "
                    f"  ON tip.root_uuid = i.root_uuid "
                    f"WHERE {where}",
                    params,
                ).fetchall()
            else:
                rows = con.execute(
                    "SELECT uuid, abs_path, embedding, embedding_backend, root_uuid, parent_uuid, filename, created_at FROM images"
                ).fetchall()

            # Fetch all rows for generation computation (needed even in filtered mode)
            all_link_rows = _link_rows(con)

        if not rows:
            await emit({"status": "done", "clusters": {}})
            return response

        # Compute generation depth via in-memory parent walk
        _, generations = _maps_and_generations(all_link_rows, _lineage.build_lineage_maps)

        # Determine orphans: root_uuid that appears exactly once in the filtered set
        from collections import Counter
        root_uuid_counts = Counter(r[4] for r in rows)

        backend = _embeddings.detect_backend()
        await emit({"status": "backend", "msg": f"Using {backend}"})

        cached = await _ensure_embeddings_cached(rows, backend, emit)

        # Build enriched records
        row_meta = {
            r[0]: {"root_uuid": r[4], "parent_uuid": r[5], "filename": r[6], "created_at": r[7]}
            for r in rows
        }
        records = []
        for r in rows:
            img_uuid = r[0]
            meta = row_meta[img_uuid]
            records.append({
                "uuid": img_uuid,
                "root_uuid": meta["root_uuid"],
                "generation": generations[img_uuid],
                "parent_uuid": meta["parent_uuid"],
                "filename": meta["filename"],
                "orphan": root_uuid_counts[meta["root_uuid"]] == 1,
                "created_at": meta["created_at"],
                "embedding": cached[img_uuid],
            })
        clusters = _embeddings.build_clusters(records, k_scale)

        await emit({"status": "done", "clusters": clusters})
        return response

    @routes.get("/image-manager/api/orphan-matches")
    async def orphan_matches(request):
        from collections import Counter

        threshold = float(query_params(request).get("threshold", 0.3))

        response = web.StreamResponse(headers={
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        })
        await response.prepare(request)

        async def emit(obj):
            await response.write(f"data: {json.dumps(obj)}\n\n".encode())
            await asyncio.sleep(0)

        with _db_connection(db_path) as con:
            rows = con.execute(
                "SELECT uuid, abs_path, embedding, embedding_backend, root_uuid, created_at FROM images"
            ).fetchall()

        if not rows:
            await emit({"status": "done", "matches": {}})
            return response

        root_uuid_counts = Counter(r[4] for r in rows)
        orphans = [r for r in rows if root_uuid_counts[r[4]] == 1]

        if not orphans:
            await emit({"status": "done", "matches": {}})
            return response

        backend = _embeddings.detect_backend()
        await emit({"status": "backend", "msg": f"Using {backend}"})

        cached = await _ensure_embeddings_cached(rows, backend, emit)

        records = [
            {
                "uuid": r[0],
                "root_uuid": r[4],
                "created_at": r[5],
                "embedding": cached[r[0]],
                "orphan": root_uuid_counts[r[4]] == 1,
            }
            for r in rows
        ]
        matches = _embeddings.match_orphans(records, threshold)

        await emit({"status": "done", "matches": matches})
        return response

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
                _, generations = _maps_and_generations(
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

    @routes.get("/image-manager/api/tags")
    async def list_tags(request):
        rows = _tags.list_tags(db_path)
        return web.json_response([{"tag": tag, "count": count} for tag, count in rows])

    @routes.put("/image-manager/api/tags/{uuid}")
    async def add_tag(request):
        img_uuid = request.match_info["uuid"]
        body = await request.json()
        try:
            tags = _tags.add_tag(db_path, img_uuid, body.get("tag", ""))
        except ValueError as e:
            raise web.HTTPBadRequest(reason=str(e))
        return web.json_response({"tags": tags})

    @routes.delete("/image-manager/api/tags/{uuid}/{tag}")
    async def remove_tag(request):
        img_uuid = request.match_info["uuid"]
        try:
            tags = _tags.remove_tag(db_path, img_uuid, request.match_info["tag"])
        except ValueError as e:
            raise web.HTTPBadRequest(reason=str(e))
        return web.json_response({"tags": tags})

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
        try:
            result = _lineage.rename_folder(old_name, new_name, db_path, managed_root, merge=merge)
        except ValueError as e:
            msg = str(e)
            if "not found" in msg:
                raise web.HTTPNotFound(reason=msg)
            if "already exists" in msg:
                raise web.HTTPConflict(reason=msg)
            raise web.HTTPBadRequest(reason=msg)
        return web.json_response(result)

    @routes.delete("/image-manager/api/folders/{root_name}")
    async def delete_folder_route(request):
        root_name = request.match_info["root_name"]
        dry_run = query_params(request).get("dry_run", "false").lower() == "true"
        try:
            result = _lineage.delete_folder(
                root_name, db_path, dry_run=dry_run,
                also_deleting=query_params(request).getall("also", []),
            )
        except ValueError as e:
            msg = str(e)
            if "not found" in msg:
                raise web.HTTPNotFound(reason=msg)
            raise web.HTTPBadRequest(reason=msg)
        return web.json_response(result)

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

    @routes.post("/image-manager/api/rebuild")
    async def rebuild_index(request):
        count = _lineage.scan_and_import(managed_root, db_path)
        return web.json_response({"imported": count})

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
            result = _lineage.promote_child(parent_uuid, promoted_uuid, db_path, managed_root)
        except ValueError as e:
            return web.json_response({"reason": str(e)}, status=400)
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

    @routes.get("/image-manager/api/search")
    async def search_images(request):
        q = query_params(request).get("q", "").strip()
        root_name = query_params(request).get("root_name")
        root_prefix = query_params(request).get("root_prefix")
        if not q:
            return web.json_response([])

        tags = re.findall(r"#(\S+)", q)
        free_text = re.sub(r"#(\S+)", "", q).strip()

        if not free_text and not tags:
            return web.json_response([])

        clauses = []
        params = []
        if free_text:
            pattern = f"%{free_text}%"
            clauses.append("(i.root_name LIKE ? OR i.filename LIKE ? OR i.positive_prompt LIKE ? OR i.loras LIKE ?)")
            params.extend([pattern, pattern, pattern, pattern])
        for tag in tags:
            clauses.append(
                "EXISTS (SELECT 1 FROM image_tags t WHERE t.image_uuid = i.uuid AND t.tag LIKE ?)"
            )
            params.append(f"%{tag.lower()}%")
        where = " AND ".join(clauses)
        name_clause, name_params = _name_filter_clause(root_name, root_prefix)
        if name_clause:
            where += name_clause
            params.extend(name_params)

        def _read():
            with _db_connection(db_path) as con:
                rows = con.execute(
                    f"SELECT i.uuid, i.root_uuid, i.root_name, i.filename, i.parent_uuid, i.created_at "
                    f"FROM images i "
                    f"WHERE {where} ORDER BY i.created_at DESC",
                    params,
                ).fetchall()
            return rows

        loop = asyncio.get_event_loop()
        rows = await loop.run_in_executor(None, _read)
        return web.json_response([
            {
                "uuid": r[0],
                "root_uuid": r[1],
                "root_name": r[2],
                "filename": r[3],
                "parent_uuid": r[4],
                "created_at": r[5],
            }
            for r in rows
        ])

    app.add_routes(routes)
    app.router.add_static("/image-manager/js", Path(__file__).parent / "web" / "js")
    # CSS lives outside web/ (WEB_DIRECTORY), which ComfyUI scans for extension modules.
    app.router.add_static("/image-manager/css", Path(__file__).parent / "static" / "css")
    # App scripts extracted from index.html; /image-manager/js is already web/js (tiff-pool etc).
    app.router.add_static("/image-manager/app/js", Path(__file__).parent / "static" / "js")
    return app
