"""Saving, importing and scanning images into the managed library."""
import json
import os
import re
import shutil
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import torch
from PIL import Image

try:
    from ..workflow_parser import parse_workflow
except ImportError:
    from workflow_parser import parse_workflow

from .db import _db_connection, _pending_notices
from .sidecar import _update_sidecar


SUPPORTED_IMAGE_EXTENSIONS = {".png", ".webp", ".jpg", ".jpeg", ".tif", ".tiff"}


def _pkg():
    """The lineage package module. Calls to _png_created_at and _now_utc go
    through it so a test patching lineage.<name> intercepts them."""
    return sys.modules[__package__]


def _png_created_at(path: Path) -> str:
    mtime = os.path.getmtime(path)
    return datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat()


def _resolve_prefix(prefix: str) -> str:
    def replace_date(m):
        fmt = m.group(1).replace("yyyy", "%Y").replace("MM", "%m").replace("dd", "%d")
        return datetime.now().strftime(fmt)
    return re.sub(r"%date:([^%]+)%", replace_date, prefix)


def _detect_parent(prompt: dict, db_path: Path):
    managed_nodes = [v for v in prompt.values() if v.get("class_type") == "ManagedLoadImage"]
    input_nodes = [v for v in prompt.values() if v.get("class_type") == "ManagedLoadImageFromInput"]
    all_parent_nodes = managed_nodes + input_nodes

    if len(all_parent_nodes) == 0:
        return None
    if len(all_parent_nodes) > 1:
        print(f"[image_manager] WARNING: {len(all_parent_nodes)} managed load nodes found — saving as root")
        return None

    node = all_parent_nodes[0]
    with _db_connection(db_path) as con:
        if node.get("class_type") == "ManagedLoadImageFromInput":
            original_filename = node["inputs"]["image"]
            row = con.execute(
                "SELECT uuid, root_uuid, root_name FROM images WHERE original_filename = ?",
                (original_filename,)
            ).fetchone()
            if row is None:
                print(f"[image_manager] WARNING: ManagedLoadImageFromInput original_filename '{original_filename}' not in DB — saving as root")
                return None
        else:
            filename = node["inputs"]["image"]
            row = con.execute(
                "SELECT uuid, root_uuid, root_name FROM images WHERE filename = ?", (filename,)
            ).fetchone()
            if row is None:
                print(f"[image_manager] WARNING: ManagedLoadImage filename '{filename}' not in DB — saving as root")
                return None

    return {"uuid": row[0], "root_uuid": row[1], "root_name": row[2]}


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _server_local_date(iso: str) -> str:
    """YYYY-MM-DD of a stored created_at in the server's local timezone.
    Naive timestamps are treated as UTC."""
    try:
        dt = datetime.fromisoformat(iso)
    except ValueError:
        return iso[:10]
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone().strftime("%Y-%m-%d")


def _check_cross_day_merge(root_name: str, today_local: str, db_path: Path) -> None:
    with _db_connection(db_path) as con:
        rows = con.execute(
            "SELECT created_at FROM images WHERE root_name = ?", (root_name,)
        ).fetchall()
    if not rows:
        return
    if any(_server_local_date(r[0]) == today_local for r in rows):
        return
    _pending_notices.append({
        "id": str(uuid.uuid4()),
        "root_name": root_name,
        "merged_count": len(rows),
        "matched_created_at": max(r[0] for r in rows),
    })


def save_image(image: torch.Tensor, filename_prefix: str, prompt: dict,
               managed_root: Path, db_path: Path, extra_pnginfo: dict | None = None,
               parent_name: str | None = None) -> dict:
    if parent_name is not None:
        with _db_connection(db_path) as con:
            row = con.execute(
                "SELECT uuid, root_uuid, root_name FROM images WHERE filename = ?", (parent_name,)
            ).fetchone()
        if row is None:
            print(f"[image_manager] WARNING: parent_name '{parent_name}' not in DB — saving as root")
            parent = None
        else:
            parent = {"uuid": row[0], "root_uuid": row[1], "root_name": row[2]}
    else:
        parent = _detect_parent(prompt, db_path)
    img_uuid = str(uuid.uuid4())
    now = _pkg()._now_utc().isoformat()
    date_str = datetime.now().strftime("%Y-%m-%d")

    if parent:
        parent_uuid = parent["uuid"]
        root_uuid = parent["root_uuid"]
        root_name = parent["root_name"]
    else:
        parent_uuid = None
        root_uuid = img_uuid
        root_name = _resolve_prefix(filename_prefix)
        _check_cross_day_merge(root_name, _server_local_date(now), db_path)

    folder = Path(managed_root) / root_name
    folder.mkdir(parents=True, exist_ok=True)

    existing = len(list(folder.glob("*.png")))
    fname = f"{filename_prefix}_{existing + 1:05d}_.png"
    abs_path = folder / fname
    rel_path = str(Path(root_name) / fname)

    # Save PNG
    arr = (image[0].cpu().numpy() * 255).clip(0, 255).astype(np.uint8)
    pil_img = Image.fromarray(arr)
    from PIL.PngImagePlugin import PngInfo
    info = PngInfo()
    info.add_text("lineage_id", img_uuid)
    info.add_text("parent_id", parent_uuid or "")
    if prompt:
        info.add_text("prompt", json.dumps(prompt))
    if extra_pnginfo:
        for k, v in extra_pnginfo.items():
            info.add_text(k, json.dumps(v))
    pil_img.save(abs_path, pnginfo=info, compress_level=4)

    # Write sidecar
    sidecar = {
        "uuid": img_uuid,
        "parent_uuid": parent_uuid,
        "root_uuid": root_uuid,
        "root_name": root_name,
        "created_at": now,
        "filename": rel_path,
    }
    abs_path.with_suffix(".json").write_text(json.dumps(sidecar, indent=2))

    # Extract prompt metadata so it's searchable immediately
    positive_prompt = None
    loras = None
    if prompt:
        parsed = parse_workflow(prompt)
        positive_prompt = parsed.get("positive_prompt")
        lora_list = parsed.get("loras")
        if lora_list:
            loras = ", ".join(l["name"] for l in lora_list)

    # Upsert SQLite
    with _db_connection(db_path) as con:
        con.execute(
            "INSERT OR REPLACE INTO images (uuid, parent_uuid, root_uuid, root_name, filename, abs_path, created_at, positive_prompt, loras) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (img_uuid, parent_uuid, root_uuid, root_name, rel_path, str(abs_path), now, positive_prompt, loras)
        )
        con.commit()

    return {"uuid": img_uuid, "parent_uuid": parent_uuid, "root_uuid": root_uuid,
            "abs_path": str(abs_path), "filename": rel_path}


def import_image(pil_img: "Image.Image", original_filename: str,
                 managed_root: Path, db_path: Path) -> dict:
    """Import an external image as a root managed image."""
    img_uuid = str(uuid.uuid4())
    stem = Path(original_filename).stem
    root_name = stem

    folder = Path(managed_root) / root_name
    folder.mkdir(parents=True, exist_ok=True)

    existing = len(list(folder.glob("*.png")))
    fname = f"{stem}_{existing + 1:05d}_.png"
    abs_path = folder / fname
    rel_path = str(Path(root_name) / fname)

    from PIL.PngImagePlugin import PngInfo
    info = PngInfo()
    info.add_text("lineage_id", img_uuid)
    info.add_text("parent_id", "")
    pil_img.convert("RGB").save(abs_path, pnginfo=info)

    created_at = _pkg()._png_created_at(abs_path)

    sidecar = {
        "uuid": img_uuid,
        "parent_uuid": None,
        "root_uuid": img_uuid,
        "root_name": root_name,
        "created_at": created_at,
        "filename": rel_path,
    }
    abs_path.with_suffix(".json").write_text(json.dumps(sidecar, indent=2))

    with _db_connection(db_path) as con:
        con.execute(
            "INSERT OR REPLACE INTO images (uuid, parent_uuid, root_uuid, root_name, filename, abs_path, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (img_uuid, None, img_uuid, root_name, rel_path, str(abs_path), created_at)
        )
        con.commit()

    return {"uuid": img_uuid, "filename": rel_path, "abs_path": str(abs_path)}


def import_from_input(source_path: Path, managed_root: Path, db_path: Path) -> dict:
    """Copy an input/ file into managed folder as a root image, deduplicating by original_filename."""
    original_filename = source_path.name
    with _db_connection(db_path) as con:
        row = con.execute(
            "SELECT uuid, filename, abs_path FROM images WHERE original_filename = ?",
            (original_filename,)
        ).fetchone()
    if row:
        return {"uuid": row[0], "filename": row[1], "abs_path": row[2], "original_filename": original_filename}

    img_uuid = str(uuid.uuid4())
    stem = Path(original_filename).stem
    root_name = stem

    folder = Path(managed_root) / root_name
    folder.mkdir(parents=True, exist_ok=True)

    existing = len(list(folder.glob("*.png")))
    fname = f"{stem}_{existing + 1:05d}_.png"
    abs_path = folder / fname
    rel_path = str(Path(root_name) / fname)

    pil_img = Image.open(source_path).convert("RGB")
    from PIL.PngImagePlugin import PngInfo
    info = PngInfo()
    info.add_text("lineage_id", img_uuid)
    info.add_text("parent_id", "")
    pil_img.save(abs_path, pnginfo=info)

    created_at = _pkg()._png_created_at(abs_path)

    sidecar = {
        "uuid": img_uuid,
        "parent_uuid": None,
        "root_uuid": img_uuid,
        "root_name": root_name,
        "created_at": created_at,
        "filename": rel_path,
        "original_filename": original_filename,
    }
    abs_path.with_suffix(".json").write_text(json.dumps(sidecar, indent=2))

    with _db_connection(db_path) as con:
        con.execute(
            "INSERT OR REPLACE INTO images "
            "(uuid, parent_uuid, root_uuid, root_name, filename, abs_path, created_at, original_filename) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (img_uuid, None, img_uuid, root_name, rel_path, str(abs_path), created_at, original_filename)
        )
        con.commit()

    return {"uuid": img_uuid, "filename": rel_path, "abs_path": str(abs_path), "original_filename": original_filename}


def _create_missing_sidecars(managed_root: Path) -> int:
    """Write sidecar JSONs for any supported image files in managed_root that don't have one. Returns count created."""
    count = 0
    for img_path in Path(managed_root).rglob("*"):
        if img_path.suffix.lower() not in SUPPORTED_IMAGE_EXTENSIONS:
            continue
        sidecar_path = img_path.with_suffix(".json")
        if sidecar_path.exists():
            continue
        try:
            img_uuid = str(uuid.uuid4())
            parts = img_path.relative_to(managed_root).parts
            if len(parts) < 2:
                root_name = img_path.stem
            elif re.match(r'\d{4}-\d{2}-\d{2}$', parts[0]):
                inner = parts[1:-1]
                root_name = "/".join(inner) if inner else img_path.stem
            else:
                root_name = "/".join(parts[:-1])
            try:
                created_at = _pkg()._png_created_at(img_path)
            except OSError:
                created_at = datetime.now(timezone.utc).isoformat()

            rel_path = str(img_path.relative_to(managed_root))
            sidecar = {
                "uuid": img_uuid,
                "parent_uuid": None,
                "root_uuid": img_uuid,
                "root_name": root_name,
                "created_at": created_at,
                "filename": rel_path,
            }
            sidecar_path.write_text(json.dumps(sidecar, indent=2))
            count += 1
        except Exception as e:
            print(f"[image_manager] _create_missing_sidecars: skipping {img_path}: {e}")
    return count


def scan_and_import(managed_root: Path, db_path: Path) -> int:
    """Scan managed_root for sidecar JSONs and repopulate the DB. Returns count inserted."""
    count = 0
    with _db_connection(db_path) as con:
        found_uuids = []
        for sidecar_path in Path(managed_root).rglob("*.json"):
            try:
                meta = json.loads(sidecar_path.read_text())
                # Find the matching image file (any supported extension)
                abs_img = None
                filename = meta.get("filename", "")
                stored_ext = Path(filename).suffix.lower() if filename else ""
                if stored_ext in SUPPORTED_IMAGE_EXTENSIONS:
                    candidate = sidecar_path.with_suffix(stored_ext)
                    if candidate.exists():
                        abs_img = candidate
                if abs_img is None:
                    for ext in SUPPORTED_IMAGE_EXTENSIONS:
                        candidate = sidecar_path.with_suffix(ext)
                        if candidate.exists():
                            abs_img = candidate
                            break
                if abs_img is None:
                    continue
                created_at = meta["created_at"]
                try:
                    mtime_str = _pkg()._png_created_at(abs_img)
                    sidecar_dt = datetime.fromisoformat(created_at)
                    mtime_dt = datetime.fromisoformat(mtime_str)
                    if abs((mtime_dt - sidecar_dt).total_seconds()) > 1:
                        created_at = mtime_str
                        meta["created_at"] = mtime_str
                        sidecar_path.write_text(json.dumps(meta, indent=2))
                except Exception:
                    pass
                positive_prompt = None
                loras = None
                try:
                    pil = Image.open(abs_img)
                    prompt_json = pil.info.get("prompt") if hasattr(pil, "info") else None
                    if prompt_json:
                        parsed = parse_workflow(json.loads(prompt_json))
                        pp = parsed.get("positive_prompt")
                        if isinstance(pp, list):
                            pp = " ".join(str(x) for x in pp)
                        positive_prompt = pp
                        lora_list = parsed.get("loras")
                        if lora_list:
                            loras = ", ".join(l["name"] for l in lora_list)
                except (Exception, SystemExit):
                    pass
                original_filename = meta.get("original_filename")
                con.execute(
                    "INSERT INTO images (uuid, parent_uuid, root_uuid, root_name, filename, abs_path, created_at, positive_prompt, original_filename, loras) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) "
                    "ON CONFLICT(uuid) DO UPDATE SET "
                    "  parent_uuid = excluded.parent_uuid, "
                    "  root_uuid = excluded.root_uuid, "
                    "  root_name = excluded.root_name, "
                    "  filename = excluded.filename, "
                    "  abs_path = excluded.abs_path, "
                    "  created_at = excluded.created_at, "
                    "  positive_prompt = excluded.positive_prompt, "
                    "  original_filename = excluded.original_filename, "
                    "  loras = excluded.loras",
                    (meta["uuid"], meta.get("parent_uuid"), meta["root_uuid"],
                     meta["root_name"], meta["filename"], str(abs_img), created_at, positive_prompt, original_filename, loras)
                )
                found_uuids.append(meta["uuid"])
                count += 1
            except Exception as e:
                print(f"[image_manager] scan_and_import: skipping {sidecar_path}: {e}")
        if found_uuids:
            placeholders = ",".join("?" * len(found_uuids))
            con.execute(f"DELETE FROM images WHERE uuid NOT IN ({placeholders})", found_uuids)
        else:
            con.execute("DELETE FROM images")

        # Cycle repair: walk each image's parent chain; null the link that closes a cycle
        all_rows = con.execute("SELECT uuid, parent_uuid, abs_path FROM images").fetchall()
        parent_map = {r[0]: r[1] for r in all_rows}
        abs_path_map = {r[0]: r[2] for r in all_rows}
        uuid_set = set(parent_map.keys())
        globally_seen = set()  # nodes already confirmed acyclic, don't re-walk
        repaired = []
        for start in list(uuid_set):
            if start in globally_seen:
                continue
            path = []
            path_set = set()
            cur = start
            while cur and cur in uuid_set:
                if cur in globally_seen:
                    globally_seen.update(path)
                    break
                if cur in path_set:
                    # cur closes a cycle — null its parent link
                    con.execute("UPDATE images SET parent_uuid = NULL WHERE uuid = ?", (cur,))
                    parent_map[cur] = None  # prevent re-detection
                    repaired.append(cur)
                    globally_seen.update(path)
                    abs_png = abs_path_map.get(cur)
                    if abs_png:
                        _update_sidecar(Path(abs_png), lambda meta: meta.update(parent_uuid=None))
                    break
                path.append(cur)
                path_set.add(cur)
                cur = parent_map.get(cur)
            else:
                globally_seen.update(path)

        if repaired:
            print(f"[image_manager] scan_and_import: cycle detected and repaired — {repaired}")

        con.commit()
    return count


def import_folder(source_path: Path, managed_root: Path, db_path: Path):
    """Move all image files from source_path into managed_root. Yields (status, msg) tuples.

    Folder structure mapping:
    - source/img.png                     → managed_root/<stem>/img.png
    - source/subdir/img.png              → managed_root/subdir/img.png
    - source/a/b/img.png                 → managed_root/a/b/img.png
    - source/YYYY-MM-DD/rootname/img.png → managed_root/rootname/img.png (date stripped)
    Files whose destination already exists are skipped silently.
    """
    EXTS = {'.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tiff', '.tif'}
    image_files = sorted(p for p in source_path.rglob('*') if p.suffix.lower() in EXTS and p.is_file())

    if not image_files:
        yield ('done', 'No image files found')
        return

    imported = 0
    skipped = 0

    with _db_connection(db_path) as con:
        for img_path in image_files:
            rel = img_path.relative_to(source_path)
            parts = rel.parts

            if len(parts) >= 2 and re.match(r'\d{4}-\d{2}-\d{2}$', parts[0]):
                inner = parts[1:-1]
                root_name = "/".join(inner) if inner else img_path.stem
            elif len(parts) >= 2:
                root_name = "/".join(parts[:-1])
            else:
                root_name = img_path.stem

            dest_folder = Path(managed_root) / root_name
            dest_folder.mkdir(parents=True, exist_ok=True)
            dest_path = dest_folder / img_path.name

            if dest_path.exists():
                skipped += 1
                yield ('skip', str(rel))
                continue

            shutil.move(str(img_path), str(dest_path))

            img_uuid = str(uuid.uuid4())
            created_at = _pkg()._png_created_at(dest_path)
            rel_managed = str(dest_path.relative_to(managed_root))

            sidecar = {
                "uuid": img_uuid,
                "parent_uuid": None,
                "root_uuid": img_uuid,
                "root_name": root_name,
                "created_at": created_at,
                "filename": rel_managed,
            }
            dest_path.with_suffix('.json').write_text(json.dumps(sidecar, indent=2))

            con.execute(
                "INSERT OR REPLACE INTO images (uuid, parent_uuid, root_uuid, root_name, filename, abs_path, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (img_uuid, None, img_uuid, root_name, rel_managed, str(dest_path), created_at)
            )
            con.commit()
            imported += 1
            yield ('ok', str(rel))

    yield ('done', f"imported: {imported}, skipped: {skipped}")


def load_image(filename: str, managed_root: Path):
    abs_path = Path(managed_root) / filename
    pil_img = Image.open(abs_path).convert("RGBA")
    arr = np.array(pil_img).astype(np.float32) / 255.0
    image = torch.from_numpy(arr[:, :, :3]).unsqueeze(0)
    mask = torch.from_numpy(1.0 - arr[:, :, 3]).unsqueeze(0)
    return image, mask
