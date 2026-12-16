import json
import re
from pathlib import Path

import pytest

from lineage import init_db, scan_and_import, _db_connection
import tags


@pytest.fixture
def db_path(tmp_path):
    p = tmp_path / "image_manager.db"
    init_db(p)
    return p


def test_normalize_trims_and_lowercases():
    assert tags.normalize("  Cat ") == "cat"


@pytest.mark.parametrize("bad", ["", "   ", "\t\n"])
def test_normalize_rejects_empty(bad):
    with pytest.raises(ValueError):
        tags.normalize(bad)


def test_add_tag_is_idempotent_and_sorted(db_path):
    tags.add_tag(db_path, "u1", "zebra")
    tags.add_tag(db_path, "u1", "Cat")
    result = tags.add_tag(db_path, "u1", "cat")
    assert result == ["cat", "zebra"]


def test_remove_tag_is_case_insensitive(db_path):
    tags.add_tag(db_path, "u1", "cat")
    tags.add_tag(db_path, "u1", "dog")
    assert tags.remove_tag(db_path, "u1", "Cat") == ["dog"]


def test_remove_tag_rejects_empty(db_path):
    with pytest.raises(ValueError):
        tags.remove_tag(db_path, "u1", "  ")


def test_tags_for_uses_connection(db_path):
    tags.add_tag(db_path, "u1", "b")
    tags.add_tag(db_path, "u1", "a")
    with _db_connection(db_path) as con:
        assert tags.tags_for(con, "u1") == ["a", "b"]
        assert tags.tags_for(con, "missing") == []


def test_list_tags_orders_by_count_desc_then_name(db_path):
    tags.add_tag(db_path, "u1", "b")
    tags.add_tag(db_path, "u2", "b")
    tags.add_tag(db_path, "u1", "z")
    tags.add_tag(db_path, "u1", "a")
    assert tags.list_tags(db_path) == [("b", 2), ("a", 1), ("z", 1)]


def test_tags_persist_after_scan_and_import_rebuilds_images(tmp_path, db_path):
    from PIL import Image as PilImage
    root = tmp_path / "managed"
    folder = root / "portraits"
    folder.mkdir(parents=True)
    png = folder / "img_00001_.png"
    PilImage.new("RGB", (2, 2)).save(png)
    uid = "11111111-1111-1111-1111-111111111111"
    png.with_suffix(".json").write_text(json.dumps({
        "uuid": uid, "parent_uuid": None, "root_uuid": uid,
        "root_name": "portraits", "created_at": "2020-01-01T00:00:00",
        "filename": str(png.relative_to(root)),
    }))
    assert scan_and_import(root, db_path) == 1
    tags.add_tag(db_path, uid, "keeper")
    # wipe the images table, then rebuild from sidecars
    with _db_connection(db_path) as con:
        con.execute("DELETE FROM images")
        con.commit()
    assert scan_and_import(root, db_path) == 1
    with _db_connection(db_path) as con:
        assert tags.tags_for(con, uid) == ["keeper"]


def test_api_has_no_direct_image_tags_sql_outside_filters():
    src = "\n".join(p.read_text() for p in [Path(__file__).parent.parent / "api.py", *sorted((Path(__file__).parent.parent / "routes").glob("*.py"))]).splitlines()
    offenders = [
        line for line in src
        if "image_tags" in line
        and not re.search(r"JOIN image_tags|SELECT image_uuid FROM image_tags|SELECT 1 FROM image_tags", line)
    ]
    assert offenders == []
