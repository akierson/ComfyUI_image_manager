import os
import sys
from pathlib import Path

import pytest
import pytest_asyncio

sys.path.insert(0, str(Path(__file__).parent.parent))

from api import build_app
from webapp import build_needed, ensure_built


@pytest.fixture
def dist(tmp_path):
    d = tmp_path / "dist"
    (d / "assets").mkdir(parents=True)
    (d / "index.html").write_text("<html><body>VUE-SHELL</body></html>")
    (d / "assets" / "app.js").write_text("console.log('app')")
    return d


@pytest_asyncio.fixture
async def client(tmp_path, dist, aiohttp_client):
    root = tmp_path / "root"
    root.mkdir()
    app = build_app(root, tmp_path / "t.db", dist_dir=dist)
    return await aiohttp_client(app)


@pytest.mark.asyncio
async def test_manager_route_serves_built_vue_app(client):
    r = await client.get("/image-manager")
    assert r.status == 200
    assert "VUE-SHELL" in await r.text()


@pytest.mark.asyncio
async def test_built_assets_are_served(client):
    r = await client.get("/image-manager/app/assets/app.js")
    assert r.status == 200
    assert "console.log" in await r.text()


@pytest.mark.asyncio
async def test_asset_path_traversal_rejected(client):
    r = await client.get("/image-manager/app/..%2F..%2Fsecret")
    assert r.status in (403, 404)


@pytest.mark.asyncio
async def test_legacy_page_still_served(client):
    r = await client.get("/image-manager/legacy")
    assert r.status == 200
    assert "<title>Image Manager</title>" in await r.text()


@pytest.mark.asyncio
async def test_route_falls_back_to_legacy_when_not_built(tmp_path, aiohttp_client):
    root = tmp_path / "root"
    root.mkdir()
    app = build_app(root, tmp_path / "t.db", dist_dir=tmp_path / "missing")
    c = await aiohttp_client(app)
    r = await c.get("/image-manager")
    assert r.status == 200
    assert "<title>Image Manager</title>" in await r.text()


def _frontend(tmp_path):
    f = tmp_path / "frontend"
    (f / "src").mkdir(parents=True)
    (f / "src" / "App.vue").write_text("x")
    (f / "package.json").write_text("{}")
    return f


def test_build_needed_when_output_missing(tmp_path):
    assert build_needed(_frontend(tmp_path), tmp_path / "dist")


def test_build_needed_when_output_stale(tmp_path, dist):
    f = _frontend(tmp_path)
    os.utime(dist / "index.html", (1000, 1000))
    assert build_needed(f, dist)


def test_build_not_needed_when_fresh(tmp_path, dist):
    f = _frontend(tmp_path)
    for p in f.rglob("*"):
        os.utime(p, (1000, 1000))
    assert not build_needed(f, dist)


def test_ensure_built_triggers_build_when_missing(tmp_path):
    calls = []
    ran = ensure_built(_frontend(tmp_path), tmp_path / "dist", runner=lambda cmd, cwd: calls.append((cmd, cwd)))
    assert ran and calls[-1][0] == ["npm", "run", "build"]


def test_ensure_built_skips_when_fresh(tmp_path, dist):
    f = _frontend(tmp_path)
    for p in f.rglob("*"):
        os.utime(p, (1000, 1000))
    calls = []
    assert not ensure_built(f, dist, runner=lambda cmd, cwd: calls.append(cmd))
    assert calls == []


def test_ensure_built_never_raises_on_build_failure(tmp_path):
    def boom(cmd, cwd):
        raise RuntimeError("no npm")
    assert ensure_built(_frontend(tmp_path), tmp_path / "dist", runner=boom) is False
