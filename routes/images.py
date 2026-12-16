import asyncio
import re

from aiohttp import web

try:
    from .. import lineage as _lineage
    from ._common import (
        _named_rows, _column_list, _link_rows, _folder_filter, _tz_offset,
        _sql_local_date, _py_local_date, query_params,
        _ROOT_CARD_COLUMNS, _NODE_COLUMNS, _IMAGE_COLUMNS,
    )
except ImportError:
    import lineage as _lineage
    from routes._common import (
        _named_rows, _column_list, _link_rows, _folder_filter, _tz_offset,
        _sql_local_date, _py_local_date, query_params,
        _ROOT_CARD_COLUMNS, _NODE_COLUMNS, _IMAGE_COLUMNS,
    )

_db_connection = _lineage._db_connection


def register(routes, ctx):
    db_path = ctx.db_path

    @routes.get("/image-manager/api/roots")
    async def get_roots(request):
        date_filter = query_params(request).get("date")
        tz_offset = _tz_offset(request)
        folder = _folder_filter(request)
        tag_filter = query_params(request).get("tag")

        def _read():
            where = "i.parent_uuid IS NULL"
            params = []
            if date_filter:
                where += f" AND {_sql_local_date('tip.latest', tz_offset)} = ?"
                params.append(date_filter)
            # A chain card matches when ANY image of the chain is in the folder.
            name_clause, name_params = _lineage.root_name_in_folder_sql(folder, "m.root_name")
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
                folder_clause, folder_params = _lineage.root_name_in_folder_sql(folder, "root_name")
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
        folder = _folder_filter(request)
        orphan_filter = query_params(request).get("orphan", "").lower() == "true"
        tag_filter = query_params(request).get("tag")

        def _read():
            with _db_connection(db_path) as con:
                if date_filter:
                    params = []
                    where = f"i.parent_uuid IS NULL AND {_sql_local_date('tip.latest', tz_offset)} = ?"
                    params.append(date_filter)
                    name_clause, name_params = _lineage.root_name_in_folder_sql(folder, "i.root_name")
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
                elif folder.active:
                    name_clause, name_params = _lineage.root_name_in_folder_sql(folder, "root_name")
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

        all_lineage, generations = ctx.maps_and_generations(all_rows, _lineage.build_lineage_maps)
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

    @routes.get("/image-manager/api/leaf-strips")
    async def get_leaf_strips(request):
        date_filter = query_params(request).get("date")
        tz_offset = _tz_offset(request)
        folder = _folder_filter(request)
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
            if folder.active and not any(
                    _lineage.root_name_in_folder(i["root_name"], folder) for i in strip):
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
                             "in_folder": _lineage.root_name_in_folder(i["root_name"], folder)}
                            for i in strip],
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
            _, gens = ctx.maps_and_generations(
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

    @routes.get("/image-manager/api/search")
    async def search_images(request):
        q = query_params(request).get("q", "").strip()
        folder = _folder_filter(request)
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
        name_clause, name_params = _lineage.root_name_in_folder_sql(folder, "i.root_name")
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
