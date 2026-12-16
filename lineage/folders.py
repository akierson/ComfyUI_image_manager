"""Folder (root_name) operations: move chains and images, rename and delete folders."""
import json
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

from .chains import _reroot_children
from .db import _db_connection
from .sidecar import _update_sidecar


@dataclass(frozen=True)
class MoveDestination:
    """Where a move-chains or move-images call sends its images: the folder, and
    the library (database and managed root) that holds them."""
    target_folder: str
    db_path: Path
    managed_root: Path


class _ImageRef(NamedTuple):
    uuid: str
    abs_path: str


class _ImageSelection(NamedTuple):
    """The images one root_name update covers: the DB rows where column == value,
    and those same rows as _ImageRefs."""
    column: str  # only ever a fixed internal literal ("root_uuid" / "uuid")
    value: str
    images: list[_ImageRef]


def _clean_target_folder(target_folder) -> str:
    """Strip target_folder; raise ValueError if it is missing or blank."""
    if not target_folder or not target_folder.strip():
        raise ValueError("target_folder must not be empty")
    return target_folder.strip()


def _assign_root_name(con, selection: _ImageSelection, target_folder: str,
                      *, strict_sidecars: bool) -> None:
    """Set root_name to target_folder on the selected DB rows and their sidecars.
    strict_sidecars=True lets sidecar read/write errors propagate (a missing sidecar
    is skipped); False swallows them via _update_sidecar."""
    for image in selection.images:
        if strict_sidecars:
            sidecar_path = Path(image.abs_path).with_suffix(".json")
            if sidecar_path.exists():
                sidecar = json.loads(sidecar_path.read_text())
                sidecar["root_name"] = target_folder
                sidecar_path.write_text(json.dumps(sidecar, indent=2))
        else:
            _update_sidecar(
                Path(image.abs_path),
                lambda meta: meta.__setitem__("root_name", target_folder),
            )
    con.execute(f"UPDATE images SET root_name = ? WHERE {selection.column} = ?",
                (target_folder, selection.value))


def move_chains(root_uuids: list, destination: MoveDestination) -> dict:
    """Reassign root_name for all images in the given chains; rewrite their sidecar JSONs."""
    target_folder = _clean_target_folder(destination.target_folder)
    with _db_connection(destination.db_path) as con:
        moved = 0
        for root_uuid in root_uuids:
            images = [_ImageRef(*r) for r in con.execute(
                "SELECT uuid, abs_path FROM images WHERE root_uuid = ?", (root_uuid,)
            ).fetchall()]
            _assign_root_name(con, _ImageSelection("root_uuid", root_uuid, images),
                              target_folder, strict_sidecars=True)
            moved += len(images)
        con.commit()
    return {"moved": moved, "target_folder": target_folder}


def move_images(uuids: list, destination: MoveDestination) -> dict:
    """Set root_name for only the given images (DB and sidecar); lineage fields are untouched.

    Raises ValueError (changing nothing) on an empty target, empty uuid list or unknown uuid."""
    target_folder = _clean_target_folder(destination.target_folder)
    uuids = list(dict.fromkeys(uuids or []))
    if not uuids:
        raise ValueError("uuids must not be empty")
    with _db_connection(destination.db_path) as con:
        images = []
        for img_uuid in uuids:
            row = con.execute(
                "SELECT uuid, abs_path FROM images WHERE uuid = ?", (img_uuid,)
            ).fetchone()
            if row is None:
                raise ValueError(f"unknown uuid: {img_uuid}")
            images.append(_ImageRef(*row))
        for image in images:
            _assign_root_name(con, _ImageSelection("uuid", image.uuid, [image]),
                              target_folder, strict_sidecars=False)
        con.commit()
    return {"moved": len(images), "target_folder": target_folder}

def rename_folder(old_name: str, new_name: str, db_path: Path, managed_root: Path, merge: bool = False) -> dict:
    """Rename all images with root_name=old_name to new_name. Updates DB and sidecar JSONs.
    Raises ValueError if new_name is empty, equals old_name, or (unless merge=True) already in use."""
    new_name = new_name.strip()
    if not new_name:
        raise ValueError("new_name must not be empty")
    if new_name == old_name:
        raise ValueError("new_name must differ from old_name")

    with _db_connection(db_path) as con:
        # Check old_name exists
        count = con.execute(
            "SELECT COUNT(*) FROM images WHERE root_name = ?", (old_name,)
        ).fetchone()[0]
        if count == 0:
            raise ValueError(f"folder {old_name!r} not found")

        # Check new_name is not already in use
        conflict = con.execute(
            "SELECT COUNT(*) FROM images WHERE root_name = ?", (new_name,)
        ).fetchone()[0]
        if conflict > 0 and not merge:
            raise ValueError(f"folder {new_name!r} already exists")

        rows = con.execute(
            "SELECT uuid, abs_path FROM images WHERE root_name = ?", (old_name,)
        ).fetchall()

        # Rewrite sidecars first; roll back DB on any failure
        updated_sidecars = []
        try:
            for img_uuid, abs_path_str in rows:
                sidecar_path = Path(abs_path_str).with_suffix(".json")
                if sidecar_path.exists():
                    meta = json.loads(sidecar_path.read_text())
                    meta["root_name"] = new_name
                    sidecar_path.write_text(json.dumps(meta, indent=2))
                    updated_sidecars.append((sidecar_path, old_name))
        except Exception as e:
            # Roll back written sidecars
            for sidecar_path, orig_name in updated_sidecars:
                try:
                    meta = json.loads(sidecar_path.read_text())
                    meta["root_name"] = orig_name
                    sidecar_path.write_text(json.dumps(meta, indent=2))
                except Exception as rollback_err:
                    print(f"[image_manager] rename_folder: could not roll back sidecar {sidecar_path}: {rollback_err}")
            raise ValueError(f"sidecar write failed, rolled back: {e}") from e

        con.execute(
            "UPDATE images SET root_name = ? WHERE root_name = ?", (new_name, old_name)
        )
        con.commit()

    return {"renamed": count, "old_name": old_name, "new_name": new_name}


def delete_folder(root_name: str, db_path: Path, dry_run: bool = False,
                  also_deleting: list[str] | None = None) -> dict:
    """Delete all images with root_name. With dry_run=True, returns count without deleting,
    plus orphaned_children: surviving images whose parent is deleted (each becomes a chain
    root). also_deleting lists further folders deleted in the same operation (group delete);
    they are treated as deleted when counting orphans.
    Raises ValueError if folder not found."""
    with _db_connection(db_path) as con:
        rows = con.execute(
            "SELECT uuid, abs_path FROM images WHERE root_name = ?", (root_name,)
        ).fetchall()
        if not rows:
            raise ValueError(f"folder {root_name!r} not found")
        count = len(rows)
        if dry_run:
            folders = [root_name, *(also_deleting or [])]
            marks = ",".join("?" * len(folders))
            orphaned = con.execute(
                f"SELECT COUNT(*) FROM images c JOIN images p ON c.parent_uuid = p.uuid "
                f"WHERE p.root_name IN ({marks}) AND c.root_name NOT IN ({marks})",
                folders + folders,
            ).fetchone()[0]
            return {"count": count, "dry_run": True, "orphaned_children": orphaned}

        for img_uuid, abs_path_str in rows:
            abs_path = Path(abs_path_str)
            sidecar = abs_path.with_suffix(".json")
            # Children (possibly in other folders) must not be left pointing at a removed image
            _reroot_children(con, img_uuid)
            con.execute("DELETE FROM images WHERE uuid = ?", (img_uuid,))
            if abs_path.exists():
                abs_path.unlink()
            if sidecar.exists():
                sidecar.unlink()
        con.commit()

    return {"deleted": count, "root_name": root_name}

