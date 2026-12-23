"""Result sets of /all-images for each filter combination, over a fixed seed."""
import sqlite3

import pytest

from api import build_app
from lineage import init_db

# uuid, root_name, created_at, parent_uuid, root_uuid
_IMAGES = [
    ("r1", "pets/cats", "2020-01-01 00:00:00", None, "r1"),
    ("c1", "pets/cats", "2020-01-10 00:00:00", "r1", "r1"),
    ("r2", "pets/dogs", "2020-01-10 12:00:00", None, "r2"),
    ("r3", "petsx", "2020-01-01 12:00:00", None, "r3"),
    ("r4", "other", "2020-01-10 23:30:00", None, "r4"),
    # A child filed in another folder than its root.
    ("c4", "pets/cats", "2020-01-10 23:45:00", "r4", "r4"),
    # A forked root: it heads its own chain but keeps its parent, so a date never selects it.
    ("f1", "pets/birds", "2020-01-10 05:00:00", "r2", "f1"),
]
_TAGS = [("r1", "wip"), ("c1", "wip"), ("r2", "wip"), ("r3", "WIP"), ("r4", "wipe")]


@pytest.fixture
def workspace(tmp_path):
    db_path = tmp_path / "image_manager.db"
    init_db(db_path)
    con = sqlite3.connect(db_path)
    for uuid, root_name, created_at, parent, root in _IMAGES:
        con.execute(
            "INSERT INTO images (uuid, root_name, filename, abs_path, created_at, parent_uuid, root_uuid) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (uuid, root_name, f"{uuid}.png", str(tmp_path / f"{uuid}.png"), created_at, parent, root),
        )
    con.executemany("INSERT INTO image_tags (image_uuid, tag) VALUES (?, ?)", _TAGS)
    con.commit()
    con.close()
    return {"root": tmp_path, "db": db_path}


@pytest.fixture
def uuids(workspace, aiohttp_client):
    async def fetch(query=""):
        client = await aiohttp_client(build_app(workspace["root"], workspace["db"]))
        resp = await client.get(f"/image-manager/api/all-images{query}")
        assert resp.status == 200
        return [d["uuid"] for d in await resp.json()]
    return fetch


@pytest.mark.asyncio
async def test_no_filter_returns_every_image(uuids):
    assert await uuids() == ["r1", "c1", "r2", "r3", "r4", "c4", "f1"]


@pytest.mark.asyncio
@pytest.mark.parametrize("query,expected", [
    ("?root_name=pets/cats", ["c4", "c1", "r1"]),
    ("?root_prefix=pets", ["c4", "r2", "f1", "c1", "r1"]),
])
async def test_folder_only_matches_each_row_newest_first(uuids, query, expected):
    assert await uuids(query) == expected


@pytest.mark.asyncio
@pytest.mark.parametrize("query,expected", [
    ("?date=2020-01-10", ["r1", "r2", "r4"]),
    ("?date=2020-01-10&root_name=pets/cats", ["r1"]),
    ("?date=2020-01-10&root_prefix=pets", ["r1", "r2"]),
    ("?date=2020-01-11&tz_offset_minutes=60", ["r4"]),
    ("?date=1999-01-01&root_prefix=pets", []),
])
async def test_date_matches_chain_tip_of_roots_only(uuids, query, expected):
    assert sorted(await uuids(query)) == expected


@pytest.mark.asyncio
@pytest.mark.parametrize("query,expected", [
    ("?tag=wip", ["r1", "c1", "r2"]),
    ("?tag=wi", []),
    ("?tag=wip&root_name=pets/cats", ["c1", "r1"]),
    ("?tag=wip&date=2020-01-10", ["r1", "r2"]),
])
async def test_tag_is_an_exact_match(uuids, query, expected):
    got = await uuids(query)
    assert (sorted(got) if "date" in query else got) == expected
