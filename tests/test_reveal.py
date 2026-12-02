from pathlib import Path
from unittest.mock import patch

import pytest
import torch

import file_manager
from lineage import init_db, save_image
from api import build_app


def _command(platform, path):
    with patch.object(file_manager.sys, "platform", platform), \
            patch.object(file_manager.subprocess, "Popen") as popen:
        file_manager.reveal_in_file_manager(path)
    popen.assert_called_once()
    return popen.call_args[0][0]


def test_linux_opens_parent_directory_with_xdg_open():
    assert _command("linux", Path("/a/b/img.png")) == ["xdg-open", str(Path("/a/b"))]


def test_macos_uses_open_reveal():
    assert _command("darwin", Path("/a/b/img.png")) == ["open", "-R", str(Path("/a/b/img.png"))]


def test_windows_uses_explorer_select():
    assert _command("win32", Path("/a/b/img.png")) == [
        "explorer", "/select," + str(Path("/a/b/img.png"))
    ]


@pytest.fixture
def workspace(tmp_path):
    db_path = tmp_path / "image_manager.db"
    init_db(db_path)
    return {"root": tmp_path, "db": db_path}


async def _client(workspace, aiohttp_client):
    return await aiohttp_client(build_app(workspace["root"], workspace["db"]))


@pytest.mark.asyncio
async def test_reveal_unknown_uuid_404_and_no_launch(workspace, aiohttp_client):
    client = await _client(workspace, aiohttp_client)
    with patch("file_manager.reveal_in_file_manager") as launch:
        resp = await client.post("/image-manager/api/reveal/nope")
    assert resp.status == 404
    launch.assert_not_called()


@pytest.mark.asyncio
async def test_reveal_missing_file_404_and_no_launch(workspace, aiohttp_client):
    info = save_image(torch.zeros(1, 8, 8, 3), "p", {}, workspace["root"], workspace["db"])
    client = await _client(workspace, aiohttp_client)
    import sqlite3
    con = sqlite3.connect(workspace["db"])
    path = con.execute("SELECT abs_path FROM images WHERE uuid=?", (info["uuid"],)).fetchone()[0]
    con.close()
    Path(path).unlink()
    with patch("file_manager.reveal_in_file_manager") as launch:
        resp = await client.post(f"/image-manager/api/reveal/{info['uuid']}")
    assert resp.status == 404
    launch.assert_not_called()


@pytest.mark.asyncio
async def test_reveal_valid_uuid_calls_launcher_with_abs_path(workspace, aiohttp_client):
    info = save_image(torch.zeros(1, 8, 8, 3), "p", {}, workspace["root"], workspace["db"])
    client = await _client(workspace, aiohttp_client)
    import sqlite3
    con = sqlite3.connect(workspace["db"])
    path = con.execute("SELECT abs_path FROM images WHERE uuid=?", (info["uuid"],)).fetchone()[0]
    con.close()
    with patch("file_manager.reveal_in_file_manager") as launch:
        resp = await client.post(f"/image-manager/api/reveal/{info['uuid']}")
    assert resp.status == 200
    assert await resp.json() == {"ok": True}
    launch.assert_called_once_with(Path(path))


@pytest.mark.asyncio
async def test_reveal_launcher_failure_returns_500(workspace, aiohttp_client):
    info = save_image(torch.zeros(1, 8, 8, 3), "p", {}, workspace["root"], workspace["db"])
    client = await _client(workspace, aiohttp_client)
    with patch("file_manager.reveal_in_file_manager", side_effect=OSError("no xdg-open")):
        resp = await client.post(f"/image-manager/api/reveal/{info['uuid']}")
    assert resp.status == 500
    assert "no xdg-open" in (await resp.json())["reason"]
