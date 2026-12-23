"""Direct tests for lineage.apply_sidecar_updates (batch sidecar rewrite)."""
import json
from pathlib import Path
from typing import NamedTuple

import lineage


class _Row(NamedTuple):
    uuid: str
    abs_path: str


def _make_row(tmp_path, uid, content=None):
    png = tmp_path / f"{uid}.png"
    png.with_suffix(".json").write_text(json.dumps({"uuid": uid}) if content is None else content)
    return _Row(uid, str(png))


def _read(row):
    return json.loads(Path(row.abs_path).with_suffix(".json").read_text())


def _set_name(row):
    return lambda meta: meta.__setitem__("root_name", f"chain-{row.uuid}")


def test_apply_sidecar_updates_rewrites_every_row(tmp_path):
    rows = [_make_row(tmp_path, uid) for uid in ("a", "b", "c")]

    updated = lineage.apply_sidecar_updates(rows, _set_name)

    assert updated == 3
    assert [_read(r) for r in rows] == [
        {"uuid": uid, "root_name": f"chain-{uid}"} for uid in ("a", "b", "c")
    ]


def test_apply_sidecar_updates_logs_a_failed_row_and_continues(tmp_path, capsys):
    rows = [
        _make_row(tmp_path, "a"),
        _make_row(tmp_path, "broken", content="{not json"),
        _make_row(tmp_path, "c"),
    ]

    updated = lineage.apply_sidecar_updates(rows, _set_name, log_prefix="fork_chain")

    assert updated == 2
    assert _read(rows[0])["root_name"] == "chain-a"
    assert _read(rows[2])["root_name"] == "chain-c"
    out = capsys.readouterr().out
    assert "[image_manager] fork_chain: could not rewrite sidecar" in out
    assert "broken.json" in out


def test_apply_sidecar_updates_skips_a_missing_sidecar_silently(tmp_path, capsys):
    missing = _Row("gone", str(tmp_path / "gone.png"))
    rows = [missing, _make_row(tmp_path, "b")]

    updated = lineage.apply_sidecar_updates(rows, _set_name, log_prefix="fork_chain")

    assert updated == 1
    assert not (tmp_path / "gone.json").exists()
    assert capsys.readouterr().out == ""
