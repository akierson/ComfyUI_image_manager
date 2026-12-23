import contextlib
import json
import os
import re
import sqlite3
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import pytest
import torch

from lineage import save_image, load_image, init_db, import_image, import_from_input, scan_and_import, _png_created_at, rename_folder, delete_folder, set_parent, _db_connection, get_pending_notices, dismiss_notice, move_chains, _create_missing_sidecars


@pytest.fixture
def workspace(tmp_path):
    db_path = tmp_path / "image_manager.db"
    init_db(db_path)
    return {"root": tmp_path, "db": db_path}


@pytest.fixture(autouse=True)
def clear_pending_notices():
    get_pending_notices().clear()
    yield
    get_pending_notices().clear()


def make_image_tensor(h=8, w=8):
    return torch.zeros(1, h, w, 3)


# --- flat filesystem layout (no date prefix) ---

def test_save_image_path_has_no_date_prefix(workspace):
    img = make_image_tensor()
    result = save_image(img, "portraits", {}, workspace["root"], workspace["db"])

    abs_path = Path(result["abs_path"])
    rel = abs_path.relative_to(workspace["root"])
    parts = rel.parts
    import re
    assert not re.match(r'\d{4}-\d{2}-\d{2}$', parts[0]), \
        f"Expected flat path but got date prefix: {rel}"
    assert parts[0] == "portraits"


def test_import_image_path_has_no_date_prefix(workspace):
    from PIL import Image as PilImage
    pil_img = PilImage.new("RGB", (4, 4))
    result = import_image(pil_img, "photo.png", workspace["root"], workspace["db"])

    abs_path = Path(result["abs_path"])
    rel = abs_path.relative_to(workspace["root"])
    parts = rel.parts
    import re
    assert not re.match(r'\d{4}-\d{2}-\d{2}$', parts[0]), \
        f"Expected flat path but got date prefix: {rel}"
    assert parts[0] == "photo"


def test_import_from_input_path_has_no_date_prefix(workspace, tmp_path):
    input_dir = tmp_path / "input"
    input_dir.mkdir()
    src = _make_input_file(input_dir, "base.jpg")
    result = import_from_input(src, workspace["root"], workspace["db"])

    abs_path = Path(result["abs_path"])
    rel = abs_path.relative_to(workspace["root"])
    parts = rel.parts
    import re
    assert not re.match(r'\d{4}-\d{2}-\d{2}$', parts[0]), \
        f"Expected flat path but got date prefix: {rel}"
    assert parts[0] == "base"


# --- root save ---

def test_root_save_writes_sidecar_with_null_parent(workspace):
    img = make_image_tensor()
    prompt = {}  # no ManagedLoadImage nodes

    result = save_image(img, "test", prompt, workspace["root"], workspace["db"])

    sidecar_path = Path(result["abs_path"]).with_suffix(".json")
    meta = json.loads(sidecar_path.read_text())
    assert meta["parent_uuid"] is None
    assert meta["uuid"] == result["uuid"]


# --- child save ---

def test_child_save_inherits_parent_uuid(workspace):
    root_img = make_image_tensor()
    root_result = save_image(root_img, "root", {}, workspace["root"], workspace["db"])

    child_prompt = {
        "1": {"class_type": "ManagedLoadImage", "inputs": {"image": root_result["filename"]}}
    }
    child_img = make_image_tensor()
    child_result = save_image(child_img, "child", child_prompt, workspace["root"], workspace["db"])

    assert child_result["parent_uuid"] == root_result["uuid"]
    assert child_result["root_uuid"] == root_result["uuid"]


# --- PNG metadata chunks ---

def test_saved_png_contains_lineage_chunks(workspace):
    img = make_image_tensor()
    result = save_image(img, "chunky", {}, workspace["root"], workspace["db"])

    from PIL import Image as PilImage
    pil = PilImage.open(result["abs_path"])
    assert pil.text.get("lineage_id") == result["uuid"]
    assert pil.text.get("parent_id") == ""


def test_child_png_contains_parent_id_chunk(workspace):
    img = make_image_tensor()
    root = save_image(img, "root", {}, workspace["root"], workspace["db"])
    child_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": root["filename"]}}}
    child = save_image(img, "child", child_prompt, workspace["root"], workspace["db"])

    from PIL import Image as PilImage
    pil = PilImage.open(child["abs_path"])
    assert pil.text.get("parent_id") == root["uuid"]


# --- parent detection edge cases ---

def test_unknown_managed_load_filename_saves_as_root(workspace):
    img = make_image_tensor()
    prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": "nonexistent/file.png"}}}
    result = save_image(img, "fallback", prompt, workspace["root"], workspace["db"])
    assert result["parent_uuid"] is None
    assert result["root_uuid"] == result["uuid"]


def test_multiple_managed_load_nodes_saves_as_root(workspace):
    img = make_image_tensor()
    root_a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    root_b = save_image(img, "b", {}, workspace["root"], workspace["db"])
    prompt = {
        "1": {"class_type": "ManagedLoadImage", "inputs": {"image": root_a["filename"]}},
        "2": {"class_type": "ManagedLoadImage", "inputs": {"image": root_b["filename"]}},
    }
    result = save_image(img, "multi", prompt, workspace["root"], workspace["db"])
    assert result["parent_uuid"] is None


# --- batch siblings ---

def test_batch_siblings_share_parent_uuid(workspace):
    root_img = make_image_tensor()
    root = save_image(root_img, "root", {}, workspace["root"], workspace["db"])
    child_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": root["filename"]}}}

    batch = torch.zeros(3, 8, 8, 3)
    results = [save_image(batch[i:i+1], "sibling", child_prompt, workspace["root"], workspace["db"]) for i in range(3)]

    parent_uuids = {r["parent_uuid"] for r in results}
    assert parent_uuids == {root["uuid"]}
    uuids = [r["uuid"] for r in results]
    assert len(set(uuids)) == 3  # all distinct


# --- sidecar completeness ---

def test_sidecar_has_all_required_fields(workspace):
    img = make_image_tensor()
    result = save_image(img, "complete", {}, workspace["root"], workspace["db"])

    import json
    meta = json.loads(Path(result["abs_path"]).with_suffix(".json").read_text())
    for field in ("uuid", "parent_uuid", "root_uuid", "root_name", "created_at", "filename"):
        assert field in meta, f"sidecar missing field: {field}"
    assert meta["root_uuid"] == meta["uuid"]  # root points to itself
    assert meta["root_name"] == "complete"
    assert meta["filename"] == result["filename"]


# --- extra_pnginfo / workflow chunk ---

def test_extra_pnginfo_written_as_png_text_chunks(workspace):
    img = make_image_tensor()
    workflow = {"nodes": [{"id": 1, "type": "KSampler"}]}
    result = save_image(img, "wf", {}, workspace["root"], workspace["db"],
                        extra_pnginfo={"workflow": workflow})

    from PIL import Image as PilImage
    pil = PilImage.open(result["abs_path"])
    assert "workflow" in pil.text
    assert json.loads(pil.text["workflow"]) == workflow


def test_extra_pnginfo_none_leaves_behavior_unchanged(workspace):
    img = make_image_tensor()
    result = save_image(img, "no_wf", {}, workspace["root"], workspace["db"],
                        extra_pnginfo=None)

    from PIL import Image as PilImage
    pil = PilImage.open(result["abs_path"])
    assert "workflow" not in pil.text
    assert "lineage_id" in pil.text


# --- load ---

def test_load_returns_image_and_mask(workspace):
    img = make_image_tensor()
    result = save_image(img, "load_test", {}, workspace["root"], workspace["db"])

    image_tensor, mask_tensor = load_image(result["filename"], workspace["root"])

    assert image_tensor.shape[-1] == 3
    assert len(mask_tensor.shape) == 3


# --- _png_created_at ---

def test_png_created_at_returns_file_mtime_as_iso_utc(tmp_path):
    f = tmp_path / "test.png"
    f.write_bytes(b"fake")
    known_mtime = 1_700_000_000.0  # 2023-11-14T22:13:20+00:00
    os.utime(f, (known_mtime, known_mtime))

    result = _png_created_at(f)

    expected = datetime.fromtimestamp(known_mtime, tz=timezone.utc).isoformat()
    assert result == expected


# --- import_image mtime ---

def test_import_image_created_at_matches_file_mtime(workspace, tmp_path):
    from PIL import Image as PilImage
    from unittest.mock import patch

    pil_img = PilImage.new("RGB", (4, 4))
    known_mtime_str = "2023-01-15T10:30:00+00:00"

    with patch("lineage._png_created_at", return_value=known_mtime_str):
        result = import_image(pil_img, "photo.png", workspace["root"], workspace["db"])

    sidecar = json.loads(Path(result["abs_path"]).with_suffix(".json").read_text())
    assert sidecar["created_at"] == known_mtime_str

    import sqlite3
    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT created_at FROM images WHERE uuid = ?", (result["uuid"],)).fetchone()
    con.close()
    assert row[0] == known_mtime_str


# --- import_folder flat layout ---

def test_import_folder_flat_path_no_date_prefix(workspace, tmp_path):
    from lineage import import_folder
    from PIL import Image as PilImage
    import re

    src = tmp_path / "source"
    src.mkdir()
    subdir = src / "portraits"
    subdir.mkdir()
    img_path = subdir / "photo.png"
    PilImage.new("RGB", (4, 4)).save(img_path)

    list(import_folder(src, workspace["root"], workspace["db"]))

    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT abs_path, root_name FROM images LIMIT 1").fetchone()
    con.close()

    abs_path = Path(row[0])
    rel = abs_path.relative_to(workspace["root"])
    assert not re.match(r'\d{4}-\d{2}-\d{2}$', rel.parts[0]), \
        f"Expected flat path but got date prefix: {rel}"
    assert row[1] == "portraits"


def test_import_folder_old_layout_source_strips_date(workspace, tmp_path):
    """Importing a source folder that has an old YYYY-MM-DD prefix strips the date."""
    from lineage import import_folder
    from PIL import Image as PilImage
    import re

    src = tmp_path / "source"
    (src / "2022-03-15" / "mychain").mkdir(parents=True)
    img_path = src / "2022-03-15" / "mychain" / "photo.png"
    PilImage.new("RGB", (4, 4)).save(img_path)

    list(import_folder(src, workspace["root"], workspace["db"]))

    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT abs_path, root_name FROM images LIMIT 1").fetchone()
    con.close()

    abs_path = Path(row[0])
    rel = abs_path.relative_to(workspace["root"])
    assert not re.match(r'\d{4}-\d{2}-\d{2}$', rel.parts[0]), \
        f"Expected flat path but got date prefix: {rel}"
    assert row[1] == "mychain"


# --- import_folder mtime ---

def test_import_folder_created_at_matches_file_mtime(workspace, tmp_path):
    from lineage import import_folder
    from unittest.mock import patch
    from PIL import Image as PilImage

    src = tmp_path / "source"
    src.mkdir()
    img_path = src / "photo.png"
    PilImage.new("RGB", (4, 4)).save(img_path)

    known_mtime_str = "2022-06-01T08:00:00+00:00"

    with patch("lineage._png_created_at", return_value=known_mtime_str):
        list(import_folder(src, workspace["root"], workspace["db"]))

    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT created_at FROM images LIMIT 1").fetchone()
    con.close()
    assert row[0] == known_mtime_str


# --- _create_missing_sidecars mtime ---

def test_create_missing_sidecars_old_layout_derives_root_name(workspace):
    """Old-layout path YYYY-MM-DD/root_name/file.png → root_name correctly derived."""
    from lineage import _create_missing_sidecars
    from PIL import Image as PilImage

    folder = workspace["root"] / "2023-01-01" / "mychain"
    folder.mkdir(parents=True)
    img_path = folder / "img_00001_.png"
    PilImage.new("RGB", (4, 4)).save(img_path)

    _create_missing_sidecars(workspace["root"])

    sidecar = json.loads(img_path.with_suffix(".json").read_text())
    assert sidecar["root_name"] == "mychain"


def test_create_missing_sidecars_new_layout_multilevel_root_name(workspace):
    """New-layout path portraits/session_a/file.png → root_name = portraits/session_a."""
    from lineage import _create_missing_sidecars
    from PIL import Image as PilImage

    folder = workspace["root"] / "portraits" / "session_a"
    folder.mkdir(parents=True)
    img_path = folder / "img_00001_.png"
    PilImage.new("RGB", (4, 4)).save(img_path)

    _create_missing_sidecars(workspace["root"])

    sidecar = json.loads(img_path.with_suffix(".json").read_text())
    assert sidecar["root_name"] == "portraits/session_a"


def test_create_missing_sidecars_uses_file_mtime(workspace):
    from lineage import _create_missing_sidecars
    from unittest.mock import patch
    from PIL import Image as PilImage

    folder = workspace["root"] / "2023-01-01" / "mychain"
    folder.mkdir(parents=True)
    img_path = folder / "img_00001_.png"
    PilImage.new("RGB", (4, 4)).save(img_path)

    known_mtime_str = "2020-03-10T12:00:00+00:00"

    with patch("lineage._png_created_at", return_value=known_mtime_str):
        count = _create_missing_sidecars(workspace["root"])

    assert count == 1
    sidecar = json.loads(img_path.with_suffix(".json").read_text())
    assert sidecar["created_at"] == known_mtime_str


def test_create_missing_sidecars_falls_back_to_now_on_stat_failure(workspace):
    from lineage import _create_missing_sidecars
    from unittest.mock import patch
    from PIL import Image as PilImage

    folder = workspace["root"] / "2023-01-01" / "mychain"
    folder.mkdir(parents=True)
    img_path = folder / "img_00001_.png"
    PilImage.new("RGB", (4, 4)).save(img_path)

    with patch("lineage._png_created_at", side_effect=OSError("no stat")):
        count = _create_missing_sidecars(workspace["root"])

    assert count == 1
    sidecar = json.loads(img_path.with_suffix(".json").read_text())
    # created_at should be set to something (fallback datetime.now())
    assert sidecar["created_at"]
    dt = datetime.fromisoformat(sidecar["created_at"])
    assert dt.tzinfo is not None


def test_scan_nested_dir_produces_both_parent_and_child_root_names(workspace):
    """Images at parent/ and parent/child/ produce separate root_name rows in DB."""
    from PIL import Image as PilImage

    (workspace["root"] / "people").mkdir()
    PilImage.new("RGB", (4, 4)).save(workspace["root"] / "people" / "direct.png")

    (workspace["root"] / "people" / "alice").mkdir()
    PilImage.new("RGB", (4, 4)).save(workspace["root"] / "people" / "alice" / "child.png")

    _create_missing_sidecars(workspace["root"])
    scan_and_import(workspace["root"], workspace["db"])

    con = sqlite3.connect(workspace["db"])
    root_names = {r[0] for r in con.execute("SELECT root_name FROM images").fetchall()}
    con.close()
    assert "people" in root_names
    assert "people/alice" in root_names


# --- save_image unchanged ---

def test_save_image_created_at_is_not_file_mtime(workspace):
    """save_image uses datetime.now(), not file mtime — generated images stay unchanged."""
    from unittest.mock import patch

    img = torch.zeros(1, 8, 8, 3)
    sentinel = "1999-01-01T00:00:00+00:00"

    # Even if _png_created_at would return a sentinel, save_image must NOT call it
    with patch("lineage._png_created_at", return_value=sentinel) as mock_mtime:
        result = save_image(img, "test", {}, workspace["root"], workspace["db"])
        mock_mtime.assert_not_called()

    sidecar = json.loads(Path(result["abs_path"]).with_suffix(".json").read_text())
    assert sidecar["created_at"] != sentinel


# --- scan_and_import mtime backfill ---

def _make_sidecar_png(managed_root, uuid_str, root_name, created_at_str):
    """Write a minimal PNG + sidecar pair into managed_root for testing."""
    from PIL import Image as PilImage
    folder = managed_root / "2020-01-01" / root_name
    folder.mkdir(parents=True, exist_ok=True)
    png_path = folder / "img_00001_.png"
    PilImage.new("RGB", (2, 2)).save(png_path)
    rel = str(png_path.relative_to(managed_root))
    sidecar = {
        "uuid": uuid_str,
        "parent_uuid": None,
        "root_uuid": uuid_str,
        "root_name": root_name,
        "created_at": created_at_str,
        "filename": rel,
    }
    png_path.with_suffix(".json").write_text(json.dumps(sidecar, indent=2))
    return png_path


def test_scan_and_import_backfills_stale_created_at(workspace):
    """Sidecar with import-time timestamp is corrected to file mtime during scan."""
    import uuid as uuidlib
    from unittest.mock import patch

    img_uuid = str(uuidlib.uuid4())
    stale_ts = "2023-01-01T00:00:00+00:00"
    corrected_ts = "2019-06-15T08:00:00+00:00"

    png_path = _make_sidecar_png(workspace["root"], img_uuid, "mychain", stale_ts)

    with patch("lineage._png_created_at", return_value=corrected_ts):
        scan_and_import(workspace["root"], workspace["db"])

    # DB should have corrected timestamp
    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT created_at FROM images WHERE uuid = ?", (img_uuid,)).fetchone()
    con.close()
    assert row[0] == corrected_ts

    # Sidecar should be rewritten
    sidecar = json.loads(png_path.with_suffix(".json").read_text())
    assert sidecar["created_at"] == corrected_ts


def test_scan_and_import_does_not_rewrite_near_match(workspace):
    """Images where sidecar created_at and mtime differ by < 1s are not rewritten."""
    import uuid as uuidlib
    from unittest.mock import patch

    img_uuid = str(uuidlib.uuid4())
    ts = "2024-03-01T12:00:00+00:00"
    # mtime is 0.5s later — within tolerance
    close_ts = "2024-03-01T12:00:00.500000+00:00"

    png_path = _make_sidecar_png(workspace["root"], img_uuid, "close", ts)
    original_sidecar_content = png_path.with_suffix(".json").read_text()

    with patch("lineage._png_created_at", return_value=close_ts):
        scan_and_import(workspace["root"], workspace["db"])

    # Sidecar should NOT be rewritten
    assert png_path.with_suffix(".json").read_text() == original_sidecar_content

    # DB records the sidecar value (not the mtime value)
    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT created_at FROM images WHERE uuid = ?", (img_uuid,)).fetchone()
    con.close()
    assert row[0] == ts


def test_scan_and_import_does_not_rewrite_freshly_saved_images(workspace):
    """Images saved via save_image have created_at ≈ mtime — scan must not rewrite them."""
    img = torch.zeros(1, 8, 8, 3)
    result = save_image(img, "fresh", {}, workspace["root"], workspace["db"])

    png_path = Path(result["abs_path"])
    original_sidecar = png_path.with_suffix(".json").read_text()
    original_created_at = json.loads(original_sidecar)["created_at"]

    # scan_and_import using real mtime (not mocked) — mtime ≈ datetime.now()
    scan_and_import(workspace["root"], workspace["db"])

    # Sidecar should be unchanged
    assert png_path.with_suffix(".json").read_text() == original_sidecar

    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT created_at FROM images WHERE uuid = ?", (result["uuid"],)).fetchone()
    con.close()
    assert row[0] == original_created_at


# --- rename_folder ---

def test_rename_folder_updates_root_name_in_db(workspace):
    img = make_image_tensor()
    result = save_image(img, "oldname", {}, workspace["root"], workspace["db"])
    child_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": result["filename"]}}}
    save_image(img, "child", child_prompt, workspace["root"], workspace["db"])

    rename_folder("oldname", "newname", workspace["db"], workspace["root"])

    con = sqlite3.connect(workspace["db"])
    rows = con.execute("SELECT root_name FROM images WHERE root_uuid = ?", (result["uuid"],)).fetchall()
    con.close()
    assert all(r[0] == "newname" for r in rows)
    assert len(rows) == 2


def test_rename_folder_rewrites_sidecars(workspace):
    img = make_image_tensor()
    result = save_image(img, "oldname", {}, workspace["root"], workspace["db"])
    sidecar_path = Path(result["abs_path"]).with_suffix(".json")

    rename_folder("oldname", "newname", workspace["db"], workspace["root"])

    meta = json.loads(sidecar_path.read_text())
    assert meta["root_name"] == "newname"


def test_rename_folder_rejects_empty_name(workspace):
    img = make_image_tensor()
    save_image(img, "myfolder", {}, workspace["root"], workspace["db"])

    with pytest.raises(ValueError, match="empty"):
        rename_folder("myfolder", "  ", workspace["db"], workspace["root"])


def test_rename_folder_rejects_duplicate_name(workspace):
    img = make_image_tensor()
    save_image(img, "folder_a", {}, workspace["root"], workspace["db"])
    save_image(img, "folder_b", {}, workspace["root"], workspace["db"])

    with pytest.raises(ValueError, match="already exists"):
        rename_folder("folder_a", "folder_b", workspace["db"], workspace["root"])


def test_rename_folder_duplicate_leaves_db_and_sidecar_unchanged(workspace):
    img = make_image_tensor()
    result_a = save_image(img, "folder_a", {}, workspace["root"], workspace["db"])
    save_image(img, "folder_b", {}, workspace["root"], workspace["db"])

    sidecar_path = Path(result_a["abs_path"]).with_suffix(".json")
    sidecar_before = sidecar_path.read_text()

    with pytest.raises(ValueError):
        rename_folder("folder_a", "folder_b", workspace["db"], workspace["root"])

    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT root_name FROM images WHERE uuid = ?", (result_a["uuid"],)).fetchone()
    con.close()
    assert row[0] == "folder_a"
    assert sidecar_path.read_text() == sidecar_before


def test_rename_folder_rolls_back_db_on_sidecar_error(workspace):
    from unittest.mock import patch

    img = make_image_tensor()
    result = save_image(img, "myname", {}, workspace["root"], workspace["db"])

    with patch("pathlib.Path.write_text", side_effect=OSError("disk full")):
        with pytest.raises(ValueError, match="sidecar write failed"):
            rename_folder("myname", "othername", workspace["db"], workspace["root"])

    # DB must be unchanged
    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT root_name FROM images WHERE uuid = ?", (result["uuid"],)).fetchone()
    con.close()
    assert row[0] == "myname"


def test_rename_folder_merge_true_no_collision_behaves_like_normal_rename(workspace):
    img = make_image_tensor()
    save_image(img, "oldname", {}, workspace["root"], workspace["db"])

    rename_folder("oldname", "newname", workspace["db"], workspace["root"], merge=True)

    con = sqlite3.connect(workspace["db"])
    rows = con.execute("SELECT root_name FROM images").fetchall()
    con.close()
    assert all(r[0] == "newname" for r in rows)


def test_rename_folder_merge_true_succeeds_on_collision(workspace):
    img = make_image_tensor()
    save_image(img, "folder_a", {}, workspace["root"], workspace["db"])
    save_image(img, "folder_b", {}, workspace["root"], workspace["db"])

    rename_folder("folder_a", "folder_b", workspace["db"], workspace["root"], merge=True)

    con = sqlite3.connect(workspace["db"])
    rows = con.execute("SELECT root_name FROM images").fetchall()
    con.close()
    assert all(r[0] == "folder_b" for r in rows)
    assert len(rows) == 2


def test_rename_folder_merge_true_updates_sidecars_on_collision(workspace):
    img = make_image_tensor()
    result_a = save_image(img, "folder_a", {}, workspace["root"], workspace["db"])
    save_image(img, "folder_b", {}, workspace["root"], workspace["db"])

    rename_folder("folder_a", "folder_b", workspace["db"], workspace["root"], merge=True)

    sidecar = json.loads(Path(result_a["abs_path"]).with_suffix(".json").read_text())
    assert sidecar["root_name"] == "folder_b"

    con = sqlite3.connect(workspace["db"])
    remaining = con.execute("SELECT root_name FROM images WHERE root_name = 'folder_a'").fetchall()
    con.close()
    assert remaining == []


# --- cross-day auto-merge notices ---

def test_save_into_existing_root_with_same_day_images_produces_no_notice(workspace):
    img = make_image_tensor()
    save_image(img, "portraits", {}, workspace["root"], workspace["db"])

    save_image(img, "portraits", {}, workspace["root"], workspace["db"])

    assert get_pending_notices() == []


def test_save_into_existing_root_with_only_earlier_day_images_adds_notice(workspace):
    img = make_image_tensor()
    first = save_image(img, "portraits", {}, workspace["root"], workspace["db"])
    con = sqlite3.connect(workspace["db"])
    con.execute(
        "UPDATE images SET created_at = ? WHERE uuid = ?",
        ("2020-01-01T00:00:00+00:00", first["uuid"]),
    )
    con.commit()
    con.close()

    result = save_image(img, "portraits", {}, workspace["root"], workspace["db"])

    assert Path(result["abs_path"]).exists()
    notices = get_pending_notices()
    assert len(notices) == 1
    assert notices[0]["root_name"] == "portraits"
    assert notices[0]["merged_count"] == 1
    assert notices[0]["matched_created_at"] == "2020-01-01T00:00:00+00:00"


def test_dismiss_notice_removes_it(workspace):
    img = make_image_tensor()
    first = save_image(img, "portraits", {}, workspace["root"], workspace["db"])
    con = sqlite3.connect(workspace["db"])
    con.execute(
        "UPDATE images SET created_at = ? WHERE uuid = ?",
        ("2020-01-01T00:00:00+00:00", first["uuid"]),
    )
    con.commit()
    con.close()
    save_image(img, "portraits", {}, workspace["root"], workspace["db"])
    notice_id = get_pending_notices()[0]["id"]

    dismiss_notice(notice_id)

    assert get_pending_notices() == []


# --- delete_folder ---

def test_delete_folder_dry_run_returns_count_without_deleting(workspace):
    img = make_image_tensor()
    result1 = save_image(img, "target", {}, workspace["root"], workspace["db"])
    child_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": result1["filename"]}}}
    save_image(img, "child", child_prompt, workspace["root"], workspace["db"])

    response = delete_folder("target", workspace["db"], dry_run=True)

    assert response["count"] == 2
    assert response["dry_run"] is True
    # Nothing deleted
    con = sqlite3.connect(workspace["db"])
    count = con.execute("SELECT COUNT(*) FROM images WHERE root_name = 'target'").fetchone()[0]
    con.close()
    assert count == 2


def test_delete_folder_removes_files_sidecars_and_db_records(workspace):
    img = make_image_tensor()
    result = save_image(img, "delfolder", {}, workspace["root"], workspace["db"])
    abs_path = Path(result["abs_path"])
    sidecar = abs_path.with_suffix(".json")

    delete_folder("delfolder", workspace["db"])

    assert not abs_path.exists()
    assert not sidecar.exists()
    con = sqlite3.connect(workspace["db"])
    count = con.execute("SELECT COUNT(*) FROM images WHERE root_name = 'delfolder'").fetchone()[0]
    con.close()
    assert count == 0


def test_delete_folder_raises_for_nonexistent_folder(workspace):
    with pytest.raises(ValueError, match="not found"):
        delete_folder("no_such_folder", workspace["db"])


# --- linking guards ---

def test_scan_and_import_restores_db_from_sidecars_after_partial_write(workspace):
    """After crash between sidecar write and DB commit, scan_and_import makes DB match sidecars."""
    img = make_image_tensor()
    a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    b = save_image(img, "b", {}, workspace["root"], workspace["db"])
    # Simulate set_parent writing B's sidecar to point at A before crashing — DB still shows B as root.
    b_sidecar_path = Path(b["abs_path"]).with_suffix(".json")
    meta = json.loads(b_sidecar_path.read_text())
    meta["parent_uuid"] = a["uuid"]
    meta["root_uuid"] = a["uuid"]
    meta["root_name"] = "a"
    b_sidecar_path.write_text(json.dumps(meta, indent=2))
    # DB still says B has no parent
    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT parent_uuid FROM images WHERE uuid = ?", (b["uuid"],)).fetchone()
    con.close()
    assert row[0] is None
    # scan_and_import rebuilds DB from sidecars
    scan_and_import(workspace["root"], workspace["db"])
    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT parent_uuid FROM images WHERE uuid = ?", (b["uuid"],)).fetchone()
    con.close()
    assert row[0] == a["uuid"]


def test_set_parent_writes_sidecar_before_db_commit(workspace):
    """Sidecar reflects new parent even if the DB commit crashes — write order: sidecar first."""
    img = make_image_tensor()
    a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    b = save_image(img, "b", {}, workspace["root"], workspace["db"])
    b_sidecar = Path(b["abs_path"]).with_suffix(".json")

    _real_connect = sqlite3.connect

    class _CommitFailing:
        """Delegates everything to the real connection but raises on commit."""
        def __init__(self, path, *args, **kwargs):
            self._c = _real_connect(path, *args, **kwargs)
        def __getattr__(self, name):
            return getattr(self._c, name)
        def commit(self):
            raise RuntimeError("simulated crash before commit")
        def close(self):
            self._c.close()

    with pytest.raises(RuntimeError):
        with patch("lineage.sqlite3.connect", side_effect=_CommitFailing):
            set_parent(b["uuid"], a["uuid"], workspace["db"], workspace["root"])

    meta = json.loads(b_sidecar.read_text())
    assert meta["parent_uuid"] == a["uuid"]


def test_promote_child_writes_sidecar_before_db_commit(workspace):
    """promote_child writes sidecars before committing."""
    from lineage import promote_child
    img = make_image_tensor()
    parent = save_image(img, "parent", {}, workspace["root"], workspace["db"])
    child_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": parent["filename"]}}}
    child = save_image(img, "child", child_prompt, workspace["root"], workspace["db"])
    parent_sidecar = Path(parent["abs_path"]).with_suffix(".json")
    child_sidecar = Path(child["abs_path"]).with_suffix(".json")

    _real_connect = sqlite3.connect

    class _CommitFailing:
        def __init__(self, path, *args, **kwargs):
            self._c = _real_connect(path, *args, **kwargs)
        def __getattr__(self, name):
            return getattr(self._c, name)
        def commit(self):
            raise RuntimeError("simulated crash before commit")
        def close(self):
            self._c.close()

    with pytest.raises(RuntimeError):
        with patch("lineage.sqlite3.connect", side_effect=_CommitFailing):
            promote_child(parent["uuid"], child["uuid"], workspace["db"], workspace["root"])

    # Child sidecar should reflect new parent relationship (child promoted above parent)
    child_meta = json.loads(child_sidecar.read_text())
    assert child_meta["parent_uuid"] != parent["uuid"]  # child no longer under parent


def test_fork_chain_writes_sidecar_before_db_commit(workspace):
    """fork_chain writes sidecars before committing."""
    from lineage import fork_chain
    img = make_image_tensor()
    root = save_image(img, "original", {}, workspace["root"], workspace["db"])
    root_sidecar = Path(root["abs_path"]).with_suffix(".json")

    _real_connect = sqlite3.connect

    class _CommitFailing:
        def __init__(self, path, *args, **kwargs):
            self._c = _real_connect(path, *args, **kwargs)
        def __getattr__(self, name):
            return getattr(self._c, name)
        def commit(self):
            raise RuntimeError("simulated crash before commit")
        def close(self):
            self._c.close()

    with pytest.raises(RuntimeError):
        with patch("lineage.sqlite3.connect", side_effect=_CommitFailing):
            fork_chain(root["uuid"], "forked", workspace["db"], workspace["root"])

    meta = json.loads(root_sidecar.read_text())
    assert meta["root_name"] == "forked"


def test_swap_adjacent_single_commit_sidecars_first(workspace):
    """swap_adjacent issues exactly one DB commit; sidecar writes precede it."""
    from lineage import swap_adjacent
    img = make_image_tensor()
    a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    child_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": a["filename"]}}}
    b = save_image(img, "b", child_prompt, workspace["root"], workspace["db"])
    a_sidecar = Path(a["abs_path"]).with_suffix(".json")
    b_sidecar = Path(b["abs_path"]).with_suffix(".json")

    _real_connect = sqlite3.connect
    commit_count = [0]

    class _CountingCommit:
        def __init__(self, path, *args, **kwargs):
            self._c = _real_connect(path, *args, **kwargs)
        def __getattr__(self, name):
            return getattr(self._c, name)
        def commit(self):
            commit_count[0] += 1
            self._c.commit()
        def close(self):
            self._c.close()

    with patch("lineage.sqlite3.connect", side_effect=_CountingCommit):
        swap_adjacent(a["uuid"], b["uuid"], workspace["db"], workspace["root"])

    assert commit_count[0] == 1, f"expected 1 commit, got {commit_count[0]}"
    # After swap: B should now be the root (B.parent = None), A under B
    b_meta = json.loads(b_sidecar.read_text())
    a_meta = json.loads(a_sidecar.read_text())
    assert b_meta["parent_uuid"] is None
    assert a_meta["parent_uuid"] == b["uuid"]


def test_scan_and_import_repairs_sidecar_cycle(workspace, capsys):
    """scan_and_import detects a cycle in sidecars, nulls the closing link, and emits a warning."""
    img = make_image_tensor()
    a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    b = save_image(img, "b", {}, workspace["root"], workspace["db"])
    # Inject A→B→A cycle directly into sidecars (simulating corrupted state)
    a_sidecar = Path(a["abs_path"]).with_suffix(".json")
    b_sidecar = Path(b["abs_path"]).with_suffix(".json")
    a_meta = json.loads(a_sidecar.read_text())
    b_meta = json.loads(b_sidecar.read_text())
    a_meta["parent_uuid"] = b["uuid"]
    b_meta["parent_uuid"] = a["uuid"]
    a_sidecar.write_text(json.dumps(a_meta, indent=2))
    b_sidecar.write_text(json.dumps(b_meta, indent=2))

    scan_and_import(workspace["root"], workspace["db"])

    # DB must be cycle-free: exactly one image has parent_uuid nulled
    con = sqlite3.connect(workspace["db"])
    rows = con.execute("SELECT uuid, parent_uuid FROM images").fetchall()
    con.close()
    parent_map = {r[0]: r[1] for r in rows}
    # Walk both: neither chain should loop
    for start_uuid in [a["uuid"], b["uuid"]]:
        seen = set()
        cur = start_uuid
        while cur:
            assert cur not in seen, f"cycle still present starting from {start_uuid}"
            seen.add(cur)
            cur = parent_map.get(cur)

    # Warning was printed
    captured = capsys.readouterr()
    assert "cycle detected" in captured.out.lower() or "cycle" in captured.out.lower()


def test_scan_and_import_repairs_sidecar_cycle_rewrites_sidecar(workspace):
    """The cycle-closing image's sidecar is rewritten to null parent_uuid."""
    img = make_image_tensor()
    a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    b = save_image(img, "b", {}, workspace["root"], workspace["db"])
    a_sidecar = Path(a["abs_path"]).with_suffix(".json")
    b_sidecar = Path(b["abs_path"]).with_suffix(".json")
    a_meta = json.loads(a_sidecar.read_text())
    b_meta = json.loads(b_sidecar.read_text())
    a_meta["parent_uuid"] = b["uuid"]
    b_meta["parent_uuid"] = a["uuid"]
    a_sidecar.write_text(json.dumps(a_meta, indent=2))
    b_sidecar.write_text(json.dumps(b_meta, indent=2))

    scan_and_import(workspace["root"], workspace["db"])

    # The cycle-closing image must have null parent_uuid in its sidecar
    a_result = json.loads(a_sidecar.read_text())
    b_result = json.loads(b_sidecar.read_text())
    null_count = sum(1 for m in [a_result, b_result] if m["parent_uuid"] is None)
    assert null_count >= 1, "cycle-closing sidecar was not rewritten"


def test_set_parent_raises_on_existing_db_cycle(workspace):
    """A synthetic DB cycle terminates with ValueError rather than hanging."""
    img = make_image_tensor()
    a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    b = save_image(img, "b", {}, workspace["root"], workspace["db"])
    c = save_image(img, "c", {}, workspace["root"], workspace["db"])
    # Inject A→B→A cycle directly into DB (bypassing normal guards)
    con = sqlite3.connect(workspace["db"])
    con.execute("UPDATE images SET parent_uuid = ? WHERE uuid = ?", (b["uuid"], a["uuid"]))
    con.execute("UPDATE images SET parent_uuid = ? WHERE uuid = ?", (a["uuid"], b["uuid"]))
    con.commit()
    con.close()
    with pytest.raises(ValueError, match="existing cycle"):
        set_parent(c["uuid"], a["uuid"], workspace["db"], workspace["root"])


# --- linking operation logging ---

def test_set_parent_logs_entry_and_completion(workspace, capsys):
    """set_parent prints an entry line and a completion line with descendant count and elapsed."""
    img = make_image_tensor()
    a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    b = save_image(img, "b", {}, workspace["root"], workspace["db"])

    set_parent(b["uuid"], a["uuid"], workspace["db"], workspace["root"])

    out = capsys.readouterr().out
    assert f"child={b['uuid']}" in out
    assert f"parent={a['uuid']}" in out
    assert "descendants=" in out
    assert "elapsed=" in out


def test_set_parent_logs_error_on_failure(workspace, capsys):
    """set_parent prints an entry line and an error line when it raises."""
    img = make_image_tensor()
    a = save_image(img, "a", {}, workspace["root"], workspace["db"])
    b = save_image(img, "b", {}, workspace["root"], workspace["db"])
    # Inject cycle so set_parent raises
    con = sqlite3.connect(workspace["db"])
    con.execute("UPDATE images SET parent_uuid = ? WHERE uuid = ?", (b["uuid"], a["uuid"]))
    con.execute("UPDATE images SET parent_uuid = ? WHERE uuid = ?", (a["uuid"], b["uuid"]))
    con.commit()
    con.close()

    with pytest.raises(ValueError):
        set_parent(b["uuid"], a["uuid"], workspace["db"], workspace["root"])

    out = capsys.readouterr().out
    assert "[set_parent]" in out


# --- search / positive_prompt ---

def test_init_db_creates_positive_prompt_column(tmp_path):
    db_path = tmp_path / "test.db"
    init_db(db_path)
    con = sqlite3.connect(db_path)
    cols = {row[1] for row in con.execute("PRAGMA table_info(images)")}
    con.close()
    assert "positive_prompt" in cols


def test_scan_and_import_stores_positive_prompt_from_workflow_chunk(workspace):
    """scan_and_import reads the workflow PNG text chunk and stores positive_prompt in SQLite."""
    from PIL import Image as PilImage
    from PIL.PngImagePlugin import PngInfo

    prompt = {
        "1": {"class_type": "CLIPTextEncode", "inputs": {"text": "a red dragon"}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": "blurry"}},
        "3": {
            "class_type": "KSampler",
            "inputs": {
                "positive": [1, 0],
                "negative": [2, 0],
                "steps": 20,
                "cfg": 7.0,
                "sampler_name": "euler",
                "scheduler": "normal",
                "seed": 42,
                "denoise": 1.0,
            },
        },
    }

    # Write a PNG with a workflow (prompt) text chunk and a matching sidecar
    img_uuid = "aaaaaaaa-0000-0000-0000-000000000001"
    date_dir = workspace["root"] / "2024-01-01" / "dragon"
    date_dir.mkdir(parents=True)
    png_path = date_dir / "dragon_00001_.png"
    info = PngInfo()
    info.add_text("lineage_id", img_uuid)
    info.add_text("parent_id", "")
    info.add_text("prompt", json.dumps(prompt))
    PilImage.new("RGB", (8, 8)).save(png_path, pnginfo=info)

    import json as _json
    rel = str(Path("2024-01-01") / "dragon" / "dragon_00001_.png")
    sidecar = {
        "uuid": img_uuid,
        "parent_uuid": None,
        "root_uuid": img_uuid,
        "root_name": "dragon",
        "created_at": "2024-01-01T00:00:00+00:00",
        "filename": rel,
    }
    png_path.with_suffix(".json").write_text(_json.dumps(sidecar))

    scan_and_import(workspace["root"], workspace["db"])

    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT positive_prompt FROM images WHERE uuid = ?", (img_uuid,)).fetchone()
    con.close()
    assert row is not None
    assert row[0] == "a red dragon"


# --- ManagedLoadImageFromInput / import_from_input ---

def test_init_db_creates_original_filename_column(tmp_path):
    db_path = tmp_path / "test.db"
    init_db(db_path)
    con = sqlite3.connect(db_path)
    cols = {row[1] for row in con.execute("PRAGMA table_info(images)")}
    con.close()
    assert "original_filename" in cols


def _make_input_file(input_dir: Path, name: str = "portrait.jpg") -> Path:
    from PIL import Image as PilImage
    p = input_dir / name
    PilImage.new("RGB", (4, 4)).save(p)
    return p


def test_import_from_input_copies_file_writes_sidecar_and_db(workspace, tmp_path):
    input_dir = tmp_path / "input"
    input_dir.mkdir()
    src = _make_input_file(input_dir)

    result = import_from_input(src, workspace["root"], workspace["db"])

    # File was copied into managed folder
    assert Path(result["abs_path"]).exists()
    # Sidecar has original_filename
    sidecar = json.loads(Path(result["abs_path"]).with_suffix(".json").read_text())
    assert sidecar["original_filename"] == "portrait.jpg"
    # DB row exists with original_filename
    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT original_filename FROM images WHERE uuid = ?", (result["uuid"],)).fetchone()
    con.close()
    assert row[0] == "portrait.jpg"


def test_import_from_input_dedup_returns_existing_record(workspace, tmp_path):
    input_dir = tmp_path / "input"
    input_dir.mkdir()
    src = _make_input_file(input_dir)

    first = import_from_input(src, workspace["root"], workspace["db"])
    second = import_from_input(src, workspace["root"], workspace["db"])

    assert second["uuid"] == first["uuid"]
    con = sqlite3.connect(workspace["db"])
    count = con.execute("SELECT COUNT(*) FROM images WHERE original_filename = 'portrait.jpg'").fetchone()[0]
    con.close()
    assert count == 1


def test_detect_parent_resolves_managed_load_image_from_input(workspace, tmp_path):
    input_dir = tmp_path / "input"
    input_dir.mkdir()
    src = _make_input_file(input_dir, "base.jpg")
    imported = import_from_input(src, workspace["root"], workspace["db"])

    prompt = {
        "1": {
            "class_type": "ManagedLoadImageFromInput",
            "inputs": {"image": "base.jpg"},
        }
    }
    img = make_image_tensor()
    result = save_image(img, "out", prompt, workspace["root"], workspace["db"])

    assert result["parent_uuid"] == imported["uuid"]
    assert result["root_uuid"] == imported["uuid"]


def test_import_from_input_original_file_unmodified(workspace, tmp_path):
    input_dir = tmp_path / "input"
    input_dir.mkdir()
    src = _make_input_file(input_dir)
    original_bytes = src.read_bytes()

    import_from_input(src, workspace["root"], workspace["db"])

    assert src.read_bytes() == original_bytes


def test_scan_and_import_restores_original_filename_and_dedup_still_works(workspace, tmp_path):
    input_dir = tmp_path / "input"
    input_dir.mkdir()
    src = _make_input_file(input_dir, "scene.jpg")
    first = import_from_input(src, workspace["root"], workspace["db"])

    # Wipe the DB to simulate a restart, then rebuild from sidecars
    con = sqlite3.connect(workspace["db"])
    con.execute("DELETE FROM images")
    con.commit()
    con.close()

    scan_and_import(workspace["root"], workspace["db"])

    # original_filename restored in DB
    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT original_filename FROM images WHERE uuid = ?", (first["uuid"],)).fetchone()
    con.close()
    assert row[0] == "scene.jpg"

    # Dedup still works: second import after rebuild returns same uuid
    second = import_from_input(src, workspace["root"], workspace["db"])
    assert second["uuid"] == first["uuid"]
    con = sqlite3.connect(workspace["db"])
    count = con.execute("SELECT COUNT(*) FROM images WHERE original_filename = 'scene.jpg'").fetchone()[0]
    con.close()
    assert count == 1


def test_init_db_uses_wal_journal_mode(tmp_path):
    db_path = tmp_path / "test.db"
    init_db(db_path)
    con = sqlite3.connect(db_path)
    mode = con.execute("PRAGMA journal_mode").fetchone()[0]
    con.close()
    assert mode == "wal"


def test_init_db_executes_synchronous_normal_pragma(tmp_path):
    db_path = tmp_path / "test.db"
    executed = []
    _real_connect = sqlite3.connect

    class _SpyConn(sqlite3.Connection):
        def execute(self, sql, *args, **kwargs):
            executed.append(sql.strip())
            return super().execute(sql, *args, **kwargs)

    def spy_connect(path, *args, **kwargs):
        return _SpyConn(path, *args, **kwargs)

    with patch("lineage.sqlite3.connect", side_effect=spy_connect):
        init_db(db_path)

    assert any("synchronous" in s.lower() and "normal" in s.lower() for s in executed)


def test_init_db_adds_original_filename_to_existing_db(tmp_path):
    db_path = tmp_path / "test.db"
    # Create DB without the column
    con = sqlite3.connect(db_path)
    con.execute("""CREATE TABLE images (
        uuid TEXT PRIMARY KEY,
        parent_uuid TEXT,
        root_uuid TEXT NOT NULL,
        root_name TEXT NOT NULL,
        filename TEXT NOT NULL,
        abs_path TEXT NOT NULL,
        created_at TEXT NOT NULL
    )""")
    con.commit()
    con.close()
    # init_db should migrate it
    init_db(db_path)
    con = sqlite3.connect(db_path)
    cols = {row[1] for row in con.execute("PRAGMA table_info(images)")}
    con.close()
    assert "original_filename" in cols


# --- _db_connection helper ---

def test_db_connection_yields_usable_connection_and_closes_on_exit(tmp_path):
    db_path = tmp_path / "test.db"
    init_db(db_path)

    with _db_connection(db_path) as con:
        rows = con.execute("SELECT COUNT(*) FROM images").fetchall()
        assert rows == [(0,)]

    with pytest.raises(sqlite3.ProgrammingError):
        con.execute("SELECT 1")


def test_db_connection_closes_on_exception(tmp_path):
    db_path = tmp_path / "test.db"
    init_db(db_path)

    leaked_con = None
    with pytest.raises(ValueError):
        with _db_connection(db_path) as con:
            leaked_con = con
            raise ValueError("boom")

    with pytest.raises(sqlite3.ProgrammingError):
        leaked_con.execute("SELECT 1")


# --- image_tags table ---

def test_init_db_creates_image_tags_table(tmp_path):
    db_path = tmp_path / "test.db"
    init_db(db_path)
    con = sqlite3.connect(db_path)
    cols = {row[1] for row in con.execute("PRAGMA table_info(image_tags)")}
    con.close()
    assert cols == {"image_uuid", "tag"}


def test_scan_and_import_does_not_drop_image_tags(workspace):
    """Tags reference uuid, which is stable across the sidecar-derived DB wipe."""
    import uuid as uuidlib

    img_uuid = str(uuidlib.uuid4())
    _make_sidecar_png(workspace["root"], img_uuid, "tagged", "2020-01-01T00:00:00+00:00")

    con = sqlite3.connect(workspace["db"])
    con.execute("INSERT INTO image_tags (image_uuid, tag) VALUES (?, ?)", (img_uuid, "favorite"))
    con.commit()
    con.close()

    scan_and_import(workspace["root"], workspace["db"])

    con = sqlite3.connect(workspace["db"])
    row = con.execute("SELECT tag FROM image_tags WHERE image_uuid = ?", (img_uuid,)).fetchone()
    con.close()
    assert row == ("favorite",)


# --- move_chains ---

def _destination(workspace, target_folder):
    from lineage import MoveDestination
    return MoveDestination(target_folder, workspace["db"], workspace["root"])


@pytest.mark.parametrize("name", ["move_chains", "move_images"])
def test_move_functions_share_target_cleaning_and_root_name_update(name):
    import inspect
    import re
    import lineage
    source = inspect.getsource(getattr(lineage, name))
    assert "_clean_target_folder(" in source
    assert "_assign_root_name(" in source
    assert not re.search(r"UPDATE\b[^;]*?\broot_name\b", source, re.IGNORECASE | re.DOTALL)


@pytest.mark.parametrize("name", ["move_chains", "move_images"])
def test_move_functions_take_ids_and_one_destination_record(name):
    import dataclasses
    import inspect
    import lineage
    assert len(inspect.signature(getattr(lineage, name)).parameters) == 2
    fields = [f.name for f in dataclasses.fields(lineage.MoveDestination)]
    assert fields == ["target_folder", "db_path", "managed_root"]


def test_move_chains_non_root_uuid_moves_nothing(workspace):
    img = torch.zeros(1, 8, 8, 3)
    root = save_image(img, "folder", {}, workspace["root"], workspace["db"])
    child_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": root["filename"]}}}
    child = save_image(img, "folder", child_prompt, workspace["root"], workspace["db"])

    result = move_chains([child["uuid"]], _destination(workspace, "new_folder"))

    assert result["moved"] == 0
    with _db_connection(workspace["db"]) as con:
        names = {r[0] for r in con.execute("SELECT root_name FROM images").fetchall()}
    assert names == {"folder"}


def test_move_chains_root_uuid_moves_entire_chain(workspace):
    img = torch.zeros(1, 8, 8, 3)
    root = save_image(img, "old_folder", {}, workspace["root"], workspace["db"])
    child_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": root["filename"]}}}
    child = save_image(img, "old_folder", child_prompt, workspace["root"], workspace["db"])
    grandchild_prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": child["filename"]}}}
    grandchild = save_image(img, "old_folder", grandchild_prompt, workspace["root"], workspace["db"])

    result = move_chains([root["uuid"]], _destination(workspace, "new_folder"))

    assert result["moved"] == 3
    with _db_connection(workspace["db"]) as con:
        names = {r[0] for r in con.execute("SELECT root_name FROM images").fetchall()}
    assert names == {"new_folder"}


# --- move_images ---

def _three_chain(workspace):
    img = torch.zeros(1, 8, 8, 3)
    root = save_image(img, "iterate", {}, workspace["root"], workspace["db"])
    p1 = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": root["filename"]}}}
    child = save_image(img, "iterate", p1, workspace["root"], workspace["db"])
    p2 = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": child["filename"]}}}
    grand = save_image(img, "iterate", p2, workspace["root"], workspace["db"])
    return root, child, grand


def test_move_images_mid_chain_leaves_chain_mates_and_lineage(workspace):
    from lineage import move_images
    root, child, grand = _three_chain(workspace)
    with _db_connection(workspace["db"]) as con:
        before = con.execute("SELECT uuid, parent_uuid, root_uuid FROM images ORDER BY uuid").fetchall()

    result = move_images([child["uuid"]], _destination(workspace, "good"))

    assert result["moved"] == 1
    with _db_connection(workspace["db"]) as con:
        names = dict(con.execute("SELECT uuid, root_name FROM images").fetchall())
        after = con.execute("SELECT uuid, parent_uuid, root_uuid FROM images ORDER BY uuid").fetchall()
    assert names[child["uuid"]] == "good"
    assert names[root["uuid"]] == "iterate"
    assert names[grand["uuid"]] == "iterate"
    assert before == after


def test_move_images_sidecar_agrees_with_db(workspace):
    from lineage import move_images
    root, child, grand = _three_chain(workspace)
    move_images([child["uuid"], grand["uuid"]], _destination(workspace, "good"))
    with _db_connection(workspace["db"]) as con:
        rows = con.execute("SELECT uuid, abs_path, root_name FROM images").fetchall()
    for uid, abs_path, name in rows:
        sidecar = json.loads(Path(abs_path).with_suffix(".json").read_text())
        assert sidecar["root_name"] == name
    assert {r[2] for r in rows} == {"iterate", "good"}


def test_move_images_unknown_uuid_raises_and_changes_nothing(workspace):
    from lineage import move_images
    root, child, grand = _three_chain(workspace)
    with pytest.raises(ValueError):
        move_images([child["uuid"], "no-such-uuid"], _destination(workspace, "good"))
    with _db_connection(workspace["db"]) as con:
        names = {r[0] for r in con.execute("SELECT root_name FROM images").fetchall()}
    assert names == {"iterate"}


@pytest.mark.parametrize("target", ["", "   "])
def test_move_images_empty_target_raises_and_changes_nothing(workspace, target):
    from lineage import move_images
    root, child, grand = _three_chain(workspace)
    with pytest.raises(ValueError):
        move_images([child["uuid"]], _destination(workspace, target))
    with _db_connection(workspace["db"]) as con:
        names = {r[0] for r in con.execute("SELECT root_name FROM images").fetchall()}
    assert names == {"iterate"}


def test_move_images_last_image_out_removes_folder(workspace):
    from lineage import move_images
    img = torch.zeros(1, 8, 8, 3)
    only = save_image(img, "solo", {}, workspace["root"], workspace["db"])
    move_images([only["uuid"]], _destination(workspace, "elsewhere"))
    with _db_connection(workspace["db"]) as con:
        folders = {r[0] for r in con.execute("SELECT DISTINCT root_name FROM images").fetchall()}
    assert folders == {"elsewhere"}


# --- cross-day check uses the server's local date ---

def _save_with_existing_created_at(workspace, monkeypatch, existing_created_at, now):
    import time
    monkeypatch.setenv("TZ", "America/New_York")
    time.tzset()
    img = make_image_tensor()
    first = save_image(img, "portraits", {}, workspace["root"], workspace["db"])
    with _db_connection(workspace["db"]) as con:
        con.execute("UPDATE images SET created_at = ? WHERE uuid = ?", (existing_created_at, first["uuid"]))
        con.commit()
    # "Now" is 2026-06-04 20:00 New York local (2026-06-05 00:00 UTC).
    monkeypatch.setattr("lineage._now_utc", lambda: now)
    save_image(img, "portraits", {}, workspace["root"], workspace["db"])


def test_same_local_day_different_utc_day_produces_no_notice(workspace, monkeypatch):
    import time
    try:
        # 2026-06-04 12:00 local, UTC date is also 06-04; "now" UTC date is 06-05.
        _save_with_existing_created_at(workspace, monkeypatch, "2026-06-04T16:00:00+00:00",
                                        datetime(2026, 6, 5, 0, 0, tzinfo=timezone.utc))
        assert get_pending_notices() == []
    finally:
        monkeypatch.undo()
        time.tzset()


def test_save_on_different_local_day_still_adds_notice(workspace, monkeypatch):
    import time
    try:
        # existing is 2026-06-04 23:00 local (UTC date 06-05); now is 06-05 01:00 local (UTC 06-05)
        _save_with_existing_created_at(workspace, monkeypatch, "2026-06-05T03:00:00+00:00",
                                        datetime(2026, 6, 5, 5, 0, tzinfo=timezone.utc))
        assert len(get_pending_notices()) == 1
    finally:
        monkeypatch.undo()
        time.tzset()


# --- compute_generations / compute_forked_roots (pure) ---

def test_compute_generations_multi_level_chain():
    from lineage import compute_generations
    parent_map = {"a": None, "b": "a", "c": "b", "d": "c"}
    assert compute_generations(parent_map) == {"a": 0, "b": 1, "c": 2, "d": 3}


def test_compute_generations_root_is_depth_zero():
    from lineage import compute_generations
    assert compute_generations({"solo": None}) == {"solo": 0}


def test_compute_generations_parent_missing_from_map():
    from lineage import compute_generations
    assert compute_generations({"b": "ghost"}) == {"b": 1}


def test_compute_generations_cycle_terminates():
    from lineage import compute_generations
    result = compute_generations({"a": "b", "b": "a", "c": "a"})
    assert set(result) == {"a", "b", "c"}
    assert all(isinstance(v, int) for v in result.values())


def test_compute_forked_roots_ordinary_root():
    from lineage import compute_forked_roots
    assert compute_forked_roots({"r": None}, {"r": "r"}) == {"r": False}


def test_compute_forked_roots_normal_child():
    from lineage import compute_forked_roots
    result = compute_forked_roots({"r": None, "c": "r"}, {"r": "r", "c": "r"})
    assert result["c"] is False


def test_compute_forked_roots_genuine_forked_root():
    from lineage import compute_forked_roots
    parent_map = {"r1": None, "f": "r1"}
    root_map = {"r1": "r1", "f": "f"}
    assert compute_forked_roots(parent_map, root_map) == {"r1": False, "f": True}


def test_compute_forked_roots_parent_absent_from_root_map():
    from lineage import compute_forked_roots
    assert compute_forked_roots({"f": "ghost"}, {"f": "f"}) == {"f": True}


# --- build_lineage_maps (pure) ---

def _link(uuid, parent, root):
    return {"uuid": uuid, "parent_uuid": parent, "root_uuid": root}


def test_build_lineage_maps_normal_chain():
    from lineage import build_lineage_maps
    rows = [_link("a", None, "a"), _link("b", "a", "a"), _link("c", "b", "a")]
    maps = build_lineage_maps(rows)
    assert maps.parent_map == {"a": None, "b": "a", "c": "b"}
    assert maps.root_map == {"a": "a", "b": "a", "c": "a"}


def test_build_lineage_maps_keeps_dangling_parent_as_is():
    from lineage import build_lineage_maps
    maps = build_lineage_maps([_link("b", "ghost", "b")])
    assert maps.parent_map == {"b": "ghost"}


def test_build_lineage_maps_unlinking_dangling_maps_dangling_parent_to_none():
    from lineage import build_lineage_maps_unlinking_dangling
    rows = [_link("a", None, "a"), _link("b", "a", "a"), _link("c", "ghost", "c")]
    lineage_maps = build_lineage_maps_unlinking_dangling(rows)
    assert lineage_maps.parent_map == {"a": None, "b": "a", "c": None}
    assert lineage_maps.root_map == {"a": "a", "b": "a", "c": "c"}


class TestRootNameInFolder:
    def test_exact_name(self):
        from lineage import FolderFilter, root_name_in_folder
        assert root_name_in_folder("a", FolderFilter(name="a"))
        assert not root_name_in_folder("a/b", FolderFilter(name="a"))

    def test_prefix_includes_subfolders_not_siblings(self):
        from lineage import FolderFilter, root_name_in_folder
        assert root_name_in_folder("a", FolderFilter(prefix="a"))
        assert root_name_in_folder("a/b", FolderFilter(prefix="a"))
        assert not root_name_in_folder("ab", FolderFilter(prefix="a"))

    def test_no_filter_matches_everything(self):
        from lineage import FolderFilter, root_name_in_folder
        assert root_name_in_folder("x", FolderFilter())
        assert not FolderFilter().active


class TestRootNameInFolderSql:
    def test_exact_name_wins_over_prefix(self):
        from lineage import FolderFilter, root_name_in_folder_sql
        assert root_name_in_folder_sql(FolderFilter("a", "b"), "i.root_name") == (
            " AND i.root_name = ?", ["a"])

    def test_prefix_matches_folder_and_subfolders(self):
        from lineage import FolderFilter, root_name_in_folder_sql
        assert root_name_in_folder_sql(FolderFilter(prefix="a"), "root_name") == (
            " AND (root_name = ? OR root_name LIKE ?)", ["a", "a/%"])

    def test_no_filter_adds_nothing(self):
        from lineage import FolderFilter, root_name_in_folder_sql
        assert root_name_in_folder_sql(FolderFilter(), "root_name") == ("", [])


FOLDER_SAMPLE_NAMES = ["a", "a/b", "a/b/c", "ab", "b", "b/a", ""]


def _names_selected_by_sql(folder, names):
    from lineage import root_name_in_folder_sql
    clause, params = root_name_in_folder_sql(folder, "root_name")
    with contextlib.closing(sqlite3.connect(":memory:")) as con:
        con.execute("CREATE TABLE images (root_name TEXT)")
        con.executemany("INSERT INTO images VALUES (?)", [(n,) for n in names])
        return [r[0] for r in con.execute(
            "SELECT root_name FROM images WHERE 1=1" + clause + " ORDER BY rowid", params)]


def _names_selected_by_python(folder, names):
    from lineage import root_name_in_folder
    return [n for n in names if root_name_in_folder(n, folder)]


class TestRootNameInFolderParity:
    """The Python and SQL forms of the folder rule agree on the same names."""

    @pytest.mark.parametrize("name, prefix, expected", [
        ("a", None, ["a"]),
        (None, "a", ["a", "a/b", "a/b/c"]),
        (None, "a/b/c", ["a/b/c"]),
        (None, "a/b", ["a/b", "a/b/c"]),
        (None, None, FOLDER_SAMPLE_NAMES),
        ("a/b", "a", ["a/b"]),
        ("a", "a", ["a"]),
    ], ids=["exact", "prefix", "prefix-equal", "nested", "no-filter",
            "name-inside-prefix", "name-equals-prefix"])
    def test_both_forms_select_the_same_rows(self, name, prefix, expected):
        from lineage import FolderFilter
        folder = FolderFilter(name, prefix)
        assert _names_selected_by_python(folder, FOLDER_SAMPLE_NAMES) == expected
        assert _names_selected_by_sql(folder, FOLDER_SAMPLE_NAMES) == expected

    @pytest.mark.parametrize("prefix, name", [
        ("a_c", "abc/x"), ("a%c", "abbc/x"), ("a", "A/x"),
    ], ids=["underscore", "percent", "case"])
    def test_only_sql_treats_prefix_as_a_like_pattern(self, prefix, name):
        from lineage import FolderFilter
        folder = FolderFilter(prefix=prefix)
        assert _names_selected_by_python(folder, [name]) == []
        assert _names_selected_by_sql(folder, [name]) == [name]

    def test_only_python_applies_prefix_to_an_exact_name_outside_it(self):
        # The UI never sends both; a request with both root_name and root_prefix can.
        from lineage import FolderFilter
        folder = FolderFilter("b", "a")
        assert _names_selected_by_python(folder, ["b"]) == []
        assert _names_selected_by_sql(folder, ["b"]) == ["b"]


class TestApiFolderMembershipSource:
    """api.py and routes/ leave every folder-membership rule to lineage.py."""

    api_source = "\n".join(p.read_text() for p in [Path(__file__).parent.parent / "api.py", *sorted((Path(__file__).parent.parent / "routes").glob("*.py"))])

    def test_no_inline_comparison_or_sql_fragment(self):
        # Free-text search lives in image_query.py; no root_name SQL is left inline.
        sql = re.findall(r"[\w.]*root_name\s*(?:=|!=|<>|LIKE\b|IN\b)\s*[?('{].*", self.api_source)
        assert sql == []
        assert not re.search(r"\{col\}\s*(=|LIKE)", self.api_source)
        assert not re.search(r"startswith\([^)\n]*\"/\"", self.api_source)
        assert not re.search(r"root_name[\"\]]*\s*(==|!=)", self.api_source)

    def test_no_wrapper_or_loose_name_pair_remains(self):
        for old in ("_name_filter_clause", "def in_folder", "name_filter", "prefix_filter", "root_prefix\")\n        if"):
            assert old not in self.api_source, old

    def test_folder_is_one_object_created_once_and_passed_to_the_predicates(self):
        REQUEST_AND_CLUSTER_FOLDER_FILTERS = 2  # request helper, exact-only clusters
        HANDLERS_READING_REQUEST_FOLDER = 4
        PYTHON_PREDICATE_CALLS = 2
        assert self.api_source.count("_lineage.FolderFilter(") == REQUEST_AND_CLUSTER_FOLDER_FILTERS
        assert len(re.findall(r"= _folder_filter\(request\)", self.api_source)) == HANDLERS_READING_REQUEST_FOLDER
        assert len(re.findall(r"_lineage\.root_name_in_folder\(\w+\[\"root_name\"\], folder\)", self.api_source)) == PYTHON_PREDICATE_CALLS
        # The folder SQL is built in image_query.py only
        assert len(re.findall(r"_lineage\.root_name_in_folder_sql\(\s*folder,", self.api_source)) == 0
        iq = (Path(__file__).parent.parent / "image_query.py").read_text()
        assert len(re.findall(r"_lineage\.root_name_in_folder_sql\(\s*folder,", iq)) == 2
