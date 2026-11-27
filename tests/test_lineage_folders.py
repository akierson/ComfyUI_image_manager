"""Lineage operations must not cascade root_name (ADR 0024: folders are per-image)."""
import json
import sqlite3
from pathlib import Path

import pytest
import torch

from lineage import (
    init_db, save_image, set_parent, promote_child, swap_adjacent,
    fork_chain, unfork_chain, unlink_parent, delete_folder, scan_and_import, rename_folder,
)


@pytest.fixture
def ws(tmp_path):
    db = tmp_path / "image_manager.db"
    init_db(db)
    return {"root": tmp_path, "db": db}


def _img():
    return torch.zeros(1, 8, 8, 3)


def _root(ws, prefix):
    return save_image(_img(), prefix, {}, ws["root"], ws["db"])


def _child(ws, parent, prefix="child"):
    prompt = {"1": {"class_type": "ManagedLoadImage", "inputs": {"image": parent["filename"]}}}
    return save_image(_img(), prefix, prompt, ws["root"], ws["db"])


def _set_folder(ws, res, name):
    """Give one image its own folder label (DB + sidecar), as a per-image move would."""
    con = sqlite3.connect(ws["db"])
    con.execute("UPDATE images SET root_name = ? WHERE uuid = ?", (name, res["uuid"]))
    con.commit()
    con.close()
    sc = Path(res["abs_path"]).with_suffix(".json")
    meta = json.loads(sc.read_text())
    meta["root_name"] = name
    sc.write_text(json.dumps(meta, indent=2))


def _row(ws, res):
    con = sqlite3.connect(ws["db"])
    r = con.execute(
        "SELECT parent_uuid, root_uuid, root_name FROM images WHERE uuid = ?", (res["uuid"],)
    ).fetchone()
    con.close()
    return r


def _side(res):
    return json.loads(Path(res["abs_path"]).with_suffix(".json").read_text())


def _assert_agree(ws, *results):
    for res in results:
        parent, root, name = _row(ws, res)
        s = _side(res)
        assert (s["parent_uuid"], s["root_uuid"], s["root_name"]) == (parent, root, name)


def test_set_parent_keeps_child_folder_and_descendant_folders(ws):
    a = _root(ws, "iterate one")
    b = _root(ws, "good")
    c = _child(ws, b, "funny")
    _set_folder(ws, c, "funny")

    set_parent(b["uuid"], a["uuid"], ws["db"], ws["root"])

    assert _row(ws, b) == (a["uuid"], a["uuid"], "good")
    assert _row(ws, c) == (b["uuid"], a["uuid"], "funny")
    _assert_agree(ws, a, b, c)


def test_promote_child_leaves_root_names(ws):
    p = _root(ws, "p")
    ch = _child(ws, p)
    _set_folder(ws, ch, "elsewhere")

    promote_child(p["uuid"], ch["uuid"], ws["db"], ws["root"])

    assert _row(ws, p) == (ch["uuid"], ch["uuid"], "p")
    assert _row(ws, ch) == (None, ch["uuid"], "elsewhere")
    _assert_agree(ws, p, ch)


def test_swap_adjacent_leaves_root_names(ws):
    a = _root(ws, "a")
    b = _child(ws, a)
    _set_folder(ws, b, "other")

    swap_adjacent(a["uuid"], b["uuid"], ws["db"], ws["root"])

    assert _row(ws, a) == (b["uuid"], b["uuid"], "a")
    assert _row(ws, b) == (None, b["uuid"], "other")
    _assert_agree(ws, a, b)


def test_unlink_parent_keeps_nested_root_names_and_new_root_uuid(ws):
    root = _root(ws, "r")
    _set_folder(ws, root, "portraits/session_a")
    child = _child(ws, root)
    grand = _child(ws, child, "g")
    _set_folder(ws, grand, "portraits/session_b")

    result = unlink_parent(child["uuid"], ws["db"], ws["root"])

    assert _row(ws, child) == (None, child["uuid"], "portraits/session_a")
    assert _row(ws, grand) == (child["uuid"], child["uuid"], "portraits/session_b")
    assert result["new_root_name"] == "portraits/session_a"
    _assert_agree(ws, root, child, grand)


def test_unfork_rejoins_root_uuid_only(ws):
    origin = _root(ws, "origin")
    child = _child(ws, origin)
    fork_chain(child["uuid"], "forked", ws["db"], ws["root"])

    unfork_chain(child["uuid"], ws["db"], ws["root"])

    assert _row(ws, child) == (origin["uuid"], origin["uuid"], "forked")
    _assert_agree(ws, origin, child)


def test_fork_applies_name_to_subtree(ws):
    root = _root(ws, "orig")
    child = _child(ws, root)
    grand = _child(ws, child, "g")

    fork_chain(child["uuid"], "new", ws["db"], ws["root"])

    assert _row(ws, child) == (root["uuid"], child["uuid"], "new")
    assert _row(ws, grand) == (child["uuid"], child["uuid"], "new")
    assert _row(ws, root)[2] == "orig"
    _assert_agree(ws, root, child, grand)


def test_fork_allowed_when_name_matches_but_root_uuid_differs(ws):
    root = _root(ws, "same")
    child = _child(ws, root)
    assert _row(ws, child)[2] == "same"

    fork_chain(child["uuid"], "same", ws["db"], ws["root"])

    assert _row(ws, child)[1] == child["uuid"]


def test_fork_rejects_image_already_its_own_root_in_target_folder(ws):
    root = _root(ws, "same")
    with pytest.raises(ValueError, match="already in chain"):
        fork_chain(root["uuid"], "same", ws["db"], ws["root"])


def test_delete_folder_reroots_children_in_other_folders(ws):
    a = _root(ws, "doomed")
    b = _child(ws, a)
    _set_folder(ws, b, "keep")
    c = _child(ws, b, "c")
    _set_folder(ws, c, "keep2")

    delete_folder("doomed", ws["db"])

    assert _row(ws, b) == (None, b["uuid"], "keep")
    assert _row(ws, c) == (b["uuid"], b["uuid"], "keep2")
    _assert_agree(ws, b, c)


def test_new_child_saved_from_parent_lands_in_parent_folder(ws):
    p = _root(ws, "parentfolder")
    _set_folder(ws, p, "chosen")
    c = _child(ws, p, "ignored_prefix")
    assert _row(ws, c)[2] == "chosen"


def test_scan_preserves_divergent_folders_in_one_chain(ws):
    a = _root(ws, "a")
    b = _child(ws, a)
    _set_folder(ws, b, "other")

    scan_and_import(ws["root"], ws["db"])

    assert _row(ws, a) == (None, a["uuid"], "a")
    assert _row(ws, b) == (a["uuid"], a["uuid"], "other")


def _lineage_rows(ws):
    con = sqlite3.connect(ws["db"])
    rows = con.execute("SELECT uuid, parent_uuid, root_uuid FROM images ORDER BY uuid").fetchall()
    con.close()
    return rows


def test_dry_run_counts_orphaned_children_outside_folder(ws):
    a = _root(ws, "doomed")
    b = _child(ws, a)
    _set_folder(ws, b, "keep")
    c = _child(ws, a, "c2")
    _set_folder(ws, c, "keep")
    d = _child(ws, b, "d")  # grandchild: parent survives, not counted
    _set_folder(ws, d, "keep")

    result = delete_folder("doomed", ws["db"], dry_run=True)

    assert result["orphaned_children"] == 2
    assert result["count"] == 1


def test_dry_run_orphaned_children_zero_when_no_outside_children(ws):
    a = _root(ws, "solo")
    _child(ws, a)  # inherits folder "solo"

    result = delete_folder("solo", ws["db"], dry_run=True)

    assert result["orphaned_children"] == 0


def test_dry_run_group_counts_over_union_of_leaf_folders(ws):
    a = _root(ws, "gone")
    _set_folder(ws, a, "grp/one")
    b = _child(ws, a)
    _set_folder(ws, b, "grp/two")  # deleted in same operation
    c = _child(ws, b, "c")
    _set_folder(ws, c, "outside")

    single = delete_folder("grp/one", ws["db"], dry_run=True)
    union = delete_folder("grp/one", ws["db"], dry_run=True, also_deleting=["grp/two"])

    assert single["orphaned_children"] == 1  # b is outside "grp/one"
    assert union["orphaned_children"] == 1  # only c; b is deleted too
    assert union["count"] == 1


def test_rename_and_merge_leave_lineage_untouched(ws):
    a = _root(ws, "src")
    b = _child(ws, a)
    _set_folder(ws, b, "other")
    t = _root(ws, "target")
    before = _lineage_rows(ws)

    rename_folder("src", "renamed", ws["db"], ws["root"])
    assert _lineage_rows(ws) == before

    rename_folder("renamed", "target", ws["db"], ws["root"], merge=True)
    assert _lineage_rows(ws) == before
    assert _row(ws, a)[2] == "target"
    assert _row(ws, t)[2] == "target"


def _two_in_folder(ws, name="src"):
    a = _root(ws, "one")
    b = _root(ws, "two")
    _set_folder(ws, a, name)
    _set_folder(ws, b, name)
    return a, b


def test_rename_folder_logs_failed_sidecar_rollback(ws, monkeypatch, capsys):
    _two_in_folder(ws)
    real = Path.write_text
    written = []

    def flaky(self, *args, **kwargs):
        if not written:
            written.append(self)
            return real(self, *args, **kwargs)
        raise OSError("disk full")

    monkeypatch.setattr(Path, "write_text", flaky)
    with pytest.raises(ValueError) as exc:
        rename_folder("src", "renamed", ws["db"], ws["root"])
    assert str(exc.value).startswith("sidecar write failed, rolled back:")
    out = capsys.readouterr().out
    assert f"[image_manager] rename_folder: could not roll back sidecar {written[0]}: disk full" in out


def test_rename_folder_successful_rollback_prints_no_failure(ws, monkeypatch, capsys):
    a, b = _two_in_folder(ws)
    real = Path.write_text
    calls = []

    def flaky(self, *args, **kwargs):
        calls.append(self)
        if len(calls) == 2:
            raise OSError("disk full")
        return real(self, *args, **kwargs)

    monkeypatch.setattr(Path, "write_text", flaky)
    with pytest.raises(ValueError, match="sidecar write failed, rolled back"):
        rename_folder("src", "renamed", ws["db"], ws["root"])
    assert "could not roll back" not in capsys.readouterr().out
    assert _side(a)["root_name"] == "src"
    assert _side(b)["root_name"] == "src"
