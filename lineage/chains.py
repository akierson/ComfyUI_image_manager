"""Chain-graph mutation: parent links, promote, swap, fork, unfork, unlink and delete."""
import time
from pathlib import Path

from .db import _db_connection
from .sidecar import _update_sidecar


def set_parent(child_uuid: str, parent_uuid: str, db_path: Path, managed_root: Path) -> dict:
    """
    Assign parent_uuid as the parent of child_uuid. Cascades root_uuid
    to all descendants; root_name (the folder) is left untouched. Updates both DB and sidecar JSONs. Returns info about child.
    Raises ValueError on cycle or unknown UUIDs.
    """
    print(f"[set_parent] child={child_uuid} parent={parent_uuid}")
    _t0 = time.monotonic()
    try:
        with _db_connection(db_path) as con:

            def _get(uid):
                return con.execute(
                    "SELECT uuid, parent_uuid, root_uuid, root_name, filename, abs_path, created_at FROM images WHERE uuid = ?",
                    (uid,)
                ).fetchone()

            child_row = _get(child_uuid)
            parent_row = _get(parent_uuid)
            if not child_row:
                raise ValueError(f"child uuid {child_uuid!r} not found")
            if not parent_row:
                raise ValueError(f"parent uuid {parent_uuid!r} not found")

            # Cycle check: walk up from parent, ensure child_uuid never appears.
            # Track seen nodes so a pre-existing DB cycle terminates instead of looping forever.
            cursor = parent_uuid
            seen = set()
            while cursor:
                if cursor in seen:
                    raise ValueError("existing cycle in DB")
                seen.add(cursor)
                if cursor == child_uuid:
                    raise ValueError("cycle detected: parent is a descendant of child")
                row = _get(cursor)
                cursor = row[1] if row else None

            new_root_uuid = parent_row[2]

            # Cascade: collect all descendants of child via BFS
            to_update = [child_uuid]
            queue = [child_uuid]
            while queue:
                cur = queue.pop()
                children = con.execute("SELECT uuid FROM images WHERE parent_uuid = ?", (cur,)).fetchall()
                for (cid,) in children:
                    to_update.append(cid)
                    queue.append(cid)

            # Update child's parent_uuid; cascade root_uuid (not root_name: folders are per-image)
            con.execute(
                "UPDATE images SET parent_uuid = ?, root_uuid = ? WHERE uuid = ?",
                (parent_uuid, new_root_uuid, child_uuid)
            )
            for uid in to_update[1:]:
                con.execute(
                    "UPDATE images SET root_uuid = ? WHERE uuid = ?",
                    (new_root_uuid, uid)
                )

            # Rewrite sidecars before committing — if we crash here, scan_and_import restores correct state
            for uid in to_update:
                row = _get(uid)
                if not row:
                    continue

                def _mutate(meta, uid=uid):
                    if uid == child_uuid:
                        meta["parent_uuid"] = parent_uuid
                    meta["root_uuid"] = new_root_uuid
                    meta["root_name"] = row[3]

                _update_sidecar(Path(row[5]), _mutate, log_prefix="set_parent")

            con.commit()
            existed = child_row[1] is not None
        elapsed = time.monotonic() - _t0
        print(f"[set_parent] done — descendants={len(to_update) - 1} elapsed={elapsed:.3f}s")
        return {
            "child_uuid": child_uuid,
            "parent_uuid": parent_uuid,
            "root_uuid": new_root_uuid,
            "root_name": child_row[3],
            "had_existing_parent": existed,
            "descendants_updated": len(to_update) - 1,
        }
    except Exception as exc:
        elapsed = time.monotonic() - _t0
        print(f"[set_parent] error — {type(exc).__name__}: {exc}")
        raise


def promote_child(parent_uuid: str, promoted_uuid: str, db_path: Path, managed_root: Path) -> dict:
    """
    Promote promoted_uuid above parent_uuid to fix a chronological order violation.

    Result topology:
      A → promoted → P → (other children of P)
                  ↘ (promoted's existing descendants, unchanged)

    If P was the root (no A), promoted becomes the new root and root_uuid is
    updated for the entire chain.
    """
    with _db_connection(db_path) as con:

        def _get(uid):
            return con.execute(
                "SELECT uuid, parent_uuid, root_uuid, root_name, filename, abs_path FROM images WHERE uuid = ?",
                (uid,)
            ).fetchone()

        p_row = _get(parent_uuid)
        promoted_row = _get(promoted_uuid)
        if not p_row:
            raise ValueError(f"parent uuid {parent_uuid!r} not found")
        if not promoted_row:
            raise ValueError(f"promoted uuid {promoted_uuid!r} not found")
        if promoted_row[1] != parent_uuid:
            raise ValueError(f"{promoted_uuid!r} is not a direct child of {parent_uuid!r}")

        a_uuid = p_row[1]  # P's former parent (may be None)
        old_root_uuid = p_row[2]

        other_children = [
            r[0] for r in con.execute(
                "SELECT uuid FROM images WHERE parent_uuid = ? AND uuid != ?",
                (parent_uuid, promoted_uuid)
            ).fetchall()
        ]

        # promoted takes P's former parent
        con.execute(
            "UPDATE images SET parent_uuid = ? WHERE uuid = ?",
            (a_uuid, promoted_uuid)
        )
        # P becomes a child of promoted
        con.execute(
            "UPDATE images SET parent_uuid = ? WHERE uuid = ?",
            (promoted_uuid, parent_uuid)
        )
        # Other children of P are re-parented to promoted
        if other_children:
            con.executemany(
                "UPDATE images SET parent_uuid = ? WHERE uuid = ?",
                [(promoted_uuid, uid) for uid in other_children]
            )
        # If P was the root, promoted is the new root — cascade root_uuid
        chain_root_changed = a_uuid is None
        new_root_uuid = promoted_uuid if chain_root_changed else old_root_uuid
        if chain_root_changed:
            # BFS from promoted to update root_uuid for all chain images
            queue = [promoted_uuid]
            visited = []
            while queue:
                cur = queue.pop()
                visited.append(cur)
                children = con.execute(
                    "SELECT uuid FROM images WHERE parent_uuid = ?", (cur,)
                ).fetchall()
                queue.extend(c[0] for c in children)
            con.executemany(
                "UPDATE images SET root_uuid = ? WHERE uuid = ?",
                [(new_root_uuid, uid) for uid in visited]
            )

        # Rewrite sidecars before committing — reads uncommitted state from open connection
        affected = [promoted_uuid, parent_uuid] + other_children
        if chain_root_changed:
            affected = list(visited)

        images_updated = 0
        for uid in affected:
            row = _get(uid)
            if not row:
                continue

            def _mutate(meta, uid=uid):
                fresh = _get(uid)
                meta["parent_uuid"] = fresh[1]
                meta["root_uuid"] = fresh[2]
                meta["root_name"] = fresh[3]

            if _update_sidecar(Path(row[5]), _mutate, log_prefix="promote_child"):
                images_updated += 1

        con.commit()
    return {
        "promoted_uuid": promoted_uuid,
        "former_parent_uuid": a_uuid,
        "chain_root_changed": chain_root_changed,
        "new_root_uuid": new_root_uuid,
        "images_updated": images_updated,
    }


def swap_adjacent(uuid_a: str, uuid_b: str, db_path: Path, managed_root: Path) -> None:
    """
    Swap two adjacent images where B is currently A's direct child.
    After the swap: B takes A's former position (inherits A's parent or becomes root),
    and A becomes B's child.
    All sidecar writes precede the single DB commit.
    """
    with _db_connection(db_path) as con:

        def _get(uid):
            return con.execute(
                "SELECT uuid, parent_uuid, root_uuid, root_name, filename, abs_path FROM images WHERE uuid = ?",
                (uid,)
            ).fetchone()

        a_row = _get(uuid_a)
        b_row = _get(uuid_b)
        if not a_row:
            raise ValueError(f"uuid_a {uuid_a!r} not found")
        if not b_row:
            raise ValueError(f"uuid_b {uuid_b!r} not found")

        a_parent = a_row[1]  # may be None if A is root

        # B takes A's former parent slot; A becomes B's child
        con.execute("UPDATE images SET parent_uuid = ? WHERE uuid = ?", (a_parent, uuid_b))
        con.execute("UPDATE images SET parent_uuid = ? WHERE uuid = ?", (uuid_b, uuid_a))

        if a_parent is None:
            # B is now the root: cascade root_uuid = B.uuid to entire chain via BFS from B
            new_root_uuid = uuid_b
            queue = [uuid_b]
            all_nodes = []
            while queue:
                cur = queue.pop()
                all_nodes.append(cur)
                for (cid,) in con.execute("SELECT uuid FROM images WHERE parent_uuid = ?", (cur,)).fetchall():
                    queue.append(cid)
            con.executemany(
                "UPDATE images SET root_uuid = ? WHERE uuid = ?",
                [(new_root_uuid, uid) for uid in all_nodes]
            )
            to_rewrite = all_nodes
        else:
            # Root unchanged — only A and B's parent pointers changed
            to_rewrite = [uuid_a, uuid_b]

        # Write all sidecars before the single commit
        for uid in to_rewrite:
            row = _get(uid)
            if not row:
                continue

            def _mutate(meta, row=row):
                meta["parent_uuid"] = row[1]
                meta["root_uuid"] = row[2]
                meta["root_name"] = row[3]

            _update_sidecar(Path(row[5]), _mutate, log_prefix="swap_adjacent")

        con.commit()


def fork_chain(img_uuid: str, target_root_name: str, db_path: Path, managed_root: Path) -> dict:
    """
    Fork img_uuid and all its descendants into a new chain named target_root_name.
    The forked image's root_uuid becomes its own uuid; parent_uuid is preserved.
    Updates both DB and sidecar JSONs.
    Raises ValueError if target matches current chain or a cycle is detected.
    """
    with _db_connection(db_path) as con:

        def _get(uid):
            return con.execute(
                "SELECT uuid, parent_uuid, root_uuid, root_name, filename, abs_path FROM images WHERE uuid = ?",
                (uid,)
            ).fetchone()

        row = _get(img_uuid)
        if not row:
            raise ValueError(f"uuid {img_uuid!r} not found")

        if row[3] == target_root_name and row[2] == img_uuid:
            raise ValueError(f"image is already in chain {target_root_name!r}")

        # Collect forked image + all descendants via BFS
        to_update = [img_uuid]
        queue = [img_uuid]
        while queue:
            cur = queue.pop()
            for (cid,) in con.execute("SELECT uuid FROM images WHERE parent_uuid = ?", (cur,)).fetchall():
                to_update.append(cid)
                queue.append(cid)

        # Cycle check: target chain must not already exist as a descendant of img_uuid
        descendant_set = set(to_update[1:])
        for uid in descendant_set:
            r = _get(uid)
            if r and r[3] == target_root_name and r[2] == uid:
                raise ValueError(f"cycle detected: {target_root_name!r} is a descendant chain of the forked image")

        new_root_uuid = img_uuid

        for uid in to_update:
            con.execute(
                "UPDATE images SET root_uuid = ?, root_name = ? WHERE uuid = ?",
                (new_root_uuid, target_root_name, uid)
            )

        # Rewrite sidecars before committing — if we crash here, scan_and_import restores correct state
        for uid in to_update:
            r = _get(uid)
            if not r:
                continue

            def _mutate(meta):
                meta["root_uuid"] = new_root_uuid
                meta["root_name"] = target_root_name

            _update_sidecar(Path(r[5]), _mutate, log_prefix="fork_chain")

        con.commit()
    return {
        "forked_count": len(to_update),
        "new_root_uuid": new_root_uuid,
        "root_name": target_root_name,
    }


def unfork_chain(img_uuid: str, db_path: Path, managed_root: Path) -> dict:
    """
    Rejoin a forked chain root (and its same-chain descendants) back to the
    origin chain of its cross-chain parent. Inverse of fork_chain.
    Raises ValueError if img_uuid is not a genuine forked chain root.
    """
    with _db_connection(db_path) as con:

        def _get(uid):
            return con.execute(
                "SELECT uuid, parent_uuid, root_uuid, root_name, filename, abs_path FROM images WHERE uuid = ?",
                (uid,)
            ).fetchone()

        row = _get(img_uuid)
        if not row:
            raise ValueError(f"uuid {img_uuid!r} not found")

        _, parent_uuid, root_uuid, _, _, _ = row
        if root_uuid != img_uuid:
            raise ValueError(f"image {img_uuid!r} is not a chain root")
        if not parent_uuid:
            raise ValueError(f"image {img_uuid!r} has no parent to rejoin")

        parent_row = _get(parent_uuid)
        if not parent_row:
            raise ValueError(f"parent {parent_uuid!r} not found")
        target_root_uuid = parent_row[2]
        if target_root_uuid == img_uuid:
            raise ValueError(f"image {img_uuid!r} has no cross-chain parent to rejoin")

        # Collect forked root + all same-chain descendants via BFS
        to_update = [img_uuid]
        queue = [img_uuid]
        while queue:
            cur = queue.pop()
            for (cid,) in con.execute(
                "SELECT uuid FROM images WHERE parent_uuid = ? AND root_uuid = ?", (cur, img_uuid)
            ).fetchall():
                to_update.append(cid)
                queue.append(cid)

        for uid in to_update:
            con.execute(
                "UPDATE images SET root_uuid = ? WHERE uuid = ?",
                (target_root_uuid, uid)
            )

        # Rewrite sidecars before committing — if we crash here, scan_and_import restores correct state
        for uid in to_update:
            r = _get(uid)
            if not r:
                continue

            def _mutate(meta):
                meta["root_uuid"] = target_root_uuid

            _update_sidecar(Path(r[5]), _mutate, log_prefix="unfork_chain")

        con.commit()
    return {
        "unforked_count": len(to_update),
        "root_uuid": target_root_uuid,
        "root_name": row[3],
    }


def _reroot_children(con, img_uuid: str) -> None:
    """Orphan direct children of img_uuid: make each its own root and cascade the new root_uuid
    to their subtrees, rewriting their sidecars. Leaves every root_name untouched."""
    children = con.execute(
        "SELECT uuid FROM images WHERE parent_uuid = ?", (img_uuid,)
    ).fetchall()
    for (child_uuid,) in children:
        to_update = [child_uuid]
        queue = [child_uuid]
        while queue:
            cur = queue.pop()
            desc = con.execute(
                "SELECT uuid FROM images WHERE parent_uuid = ?", (cur,)
            ).fetchall()
            for (did,) in desc:
                to_update.append(did)
                queue.append(did)
        con.execute(
            "UPDATE images SET parent_uuid = NULL, root_uuid = ? WHERE uuid = ?",
            (child_uuid, child_uuid)
        )
        for desc_uuid in to_update[1:]:
            con.execute(
                "UPDATE images SET root_uuid = ? WHERE uuid = ?",
                (child_uuid, desc_uuid)
            )
        for uid in to_update:
            r = con.execute("SELECT abs_path FROM images WHERE uuid = ?", (uid,)).fetchone()
            if not r:
                continue

            def _mutate(meta, uid=uid, child_uuid=child_uuid):
                if uid == child_uuid:
                    meta["parent_uuid"] = None
                meta["root_uuid"] = child_uuid

            _update_sidecar(Path(r[0]), _mutate)


def delete_images(uuids: list, db_path: Path) -> dict:
    """Delete images by UUID: removes files, sidecars, DB records. Orphans direct children."""
    deleted = 0
    with _db_connection(db_path) as con:
        for img_uuid in uuids:
            row = con.execute(
                "SELECT abs_path, root_name FROM images WHERE uuid = ?", (img_uuid,)
            ).fetchone()
            if not row:
                continue
            abs_path = Path(row[0])
            sidecar = abs_path.with_suffix(".json")
            _reroot_children(con, img_uuid)
            con.execute("DELETE FROM images WHERE uuid = ?", (img_uuid,))
            if abs_path.exists():
                abs_path.unlink()
            if sidecar.exists():
                sidecar.unlink()
            deleted += 1
        con.commit()
    return {"deleted": deleted}


def unlink_parent(child_uuid: str, db_path: Path, managed_root: Path) -> dict:
    """
    Sever the parent link of child_uuid. The child becomes a new root; all its
    descendants cascade to the new root_uuid.
    No root_name is changed: every image keeps its own folder. Updates DB and sidecars.
    Raises ValueError if child_uuid is not found or has no parent.
    """
    with _db_connection(db_path) as con:
        row = con.execute(
            "SELECT uuid, parent_uuid, root_uuid, root_name, filename, abs_path FROM images WHERE uuid = ?",
            (child_uuid,)
        ).fetchone()
        if not row:
            raise ValueError(f"child uuid {child_uuid!r} not found")
        if row[1] is None:
            raise ValueError(f"child uuid {child_uuid!r} has no parent (already a root)")

        new_root_uuid = child_uuid
        new_root_name = row[3]  # the child keeps its own folder

        # Collect child + all descendants via BFS
        to_update = [child_uuid]
        queue = [child_uuid]
        while queue:
            cur = queue.pop()
            for (cid,) in con.execute("SELECT uuid FROM images WHERE parent_uuid = ?", (cur,)).fetchall():
                to_update.append(cid)
                queue.append(cid)

        # Update DB
        con.execute(
            "UPDATE images SET parent_uuid = NULL, root_uuid = ? WHERE uuid = ?",
            (new_root_uuid, child_uuid)
        )
        for uid in to_update[1:]:
            con.execute(
                "UPDATE images SET root_uuid = ? WHERE uuid = ?",
                (new_root_uuid, uid)
            )

        # Rewrite sidecars before committing
        for uid in to_update:
            r = con.execute(
                "SELECT abs_path FROM images WHERE uuid = ?", (uid,)
            ).fetchone()
            if not r:
                continue

            def _mutate(meta, uid=uid):
                if uid == child_uuid:
                    meta["parent_uuid"] = None
                meta["root_uuid"] = new_root_uuid

            _update_sidecar(Path(r[0]), _mutate, log_prefix="unlink_parent")

        con.commit()

    return {
        "child_uuid": child_uuid,
        "new_root_uuid": new_root_uuid,
        "new_root_name": new_root_name,
    }

