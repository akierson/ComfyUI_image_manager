import asyncio
import json

from aiohttp import web

try:
    from .. import lineage as _lineage
    from .. import embeddings as _embeddings
    from ._common import (
        _link_rows, _tz_offset, _sql_local_date, query_params,
    )
except ImportError:
    import lineage as _lineage
    import embeddings as _embeddings
    from routes._common import (
        _link_rows, _tz_offset, _sql_local_date, query_params,
    )

_db_connection = _lineage._db_connection


def register(routes, ctx):
    db_path = ctx.db_path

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
        # Clusters filter by exact folder name only.
        folder = _lineage.FolderFilter(name=query_params(request).get("root_name"))
        k_scale = max(0.1, min(10.0, float(query_params(request).get("k_scale", "1.0"))))
        with _db_connection(db_path) as con:
            if date_filter or folder.active:
                where = "1=1"
                params = []
                if date_filter:
                    where += f" AND {_sql_local_date('tip.latest', tz_offset)} = ?"
                    params.append(date_filter)
                name_clause, name_params = _lineage.root_name_in_folder_sql(folder, "i.root_name")
                where += name_clause
                params.extend(name_params)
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
        _, generations = ctx.maps_and_generations(all_link_rows, _lineage.build_lineage_maps)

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
