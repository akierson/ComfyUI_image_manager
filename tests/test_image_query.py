import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import image_query as q  # noqa: E402
import lineage  # noqa: E402

FF = lineage.FolderFilter


def test_parse_search_text_and_tags():
    assert q.parse_search("cat #wip #Sky") == ("cat", ["wip", "sky"])


def test_parse_search_empty():
    assert q.parse_search("") == ("", [])
    assert q.parse_search("   ") == ("", [])


def test_parse_search_tags_only():
    assert q.parse_search("#a #B") == ("", ["a", "b"])


def test_parse_search_text_only():
    assert q.parse_search("red cat") == ("red cat", [])


def test_build_filter_empty():
    assert q.build_filter() == ("1=1", [])
    assert q.build_filter(folder=FF()) == ("1=1", [])


def test_build_filter_folder_name_matches_root_name_in_folder_sql():
    frag, params = lineage.root_name_in_folder_sql(FF(name="a/b"), "i.root_name")
    assert q.build_filter(folder=FF(name="a/b")) == (frag[len(" AND "):], params)


def test_build_filter_folder_prefix_matches_root_name_in_folder_sql():
    frag, params = lineage.root_name_in_folder_sql(FF(prefix="a"), "i.root_name")
    assert q.build_filter(folder=FF(prefix="a")) == (frag[len(" AND "):], params)
    assert params == ["a", "a/%"]


def test_build_filter_chain_folder_wraps_in_exists():
    sql, params = q.build_filter(folder=FF(name="a"), chain_folder=True)
    assert sql == "EXISTS (SELECT 1 FROM images m WHERE m.root_uuid = i.uuid AND m.root_name = ?)"
    assert params == ["a"]


def test_build_filter_date_utc():
    assert q.build_filter(date="2026-01-02") == ("date(tip.latest) = ?", ["2026-01-02"])


def test_build_filter_date_with_tz_offset():
    assert q.build_filter(date="2026-01-02", tz_offset_minutes=-300) == (
        "date(tip.latest, '-300 minutes') = ?", ["2026-01-02"])
    assert q.build_filter(date="d", tz_offset_minutes=60)[0] == "date(tip.latest, '+60 minutes') = ?"


def test_build_filter_tags_are_anded():
    sql, params = q.build_filter(tags=["x", "Y"])
    assert sql.count("EXISTS") == 2
    assert " AND " in sql
    assert params == ["%x%", "%y%"]


def test_build_filter_text_or_across_columns():
    sql, params = q.build_filter(text="cat")
    assert sql == (
        "(i.root_name LIKE ? OR i.filename LIKE ? OR i.positive_prompt LIKE ? OR i.loras LIKE ?)"
    )
    assert params == ["%cat%"] * 4


def test_build_filter_combination_order():
    sql, params = q.build_filter(folder=FF(name="r"), date="d", tags=["t"], text="x")
    assert params == ["r", "d", "%t%", "%x%", "%x%", "%x%", "%x%"]
    assert sql.startswith("i.root_name = ? AND date(tip.latest) = ? AND EXISTS")


def _db():
    con = sqlite3.connect(":memory:")
    con.executescript(
        """
        CREATE TABLE images (uuid TEXT, root_name TEXT, filename TEXT,
                             positive_prompt TEXT, loras TEXT);
        CREATE TABLE image_tags (image_uuid TEXT, tag TEXT);
        INSERT INTO images VALUES
          ('1','pets/cats','a.png','a red cat',''),
          ('2','pets/cats','b.png','a blue cat',''),
          ('3','pets/dogs','c.png','a red cat','lora1'),
          ('4','petsx','d.png','a red cat','');
        INSERT INTO image_tags VALUES ('1','wip'),('1','sky'),('2','wip'),('3','sky');
        """
    )
    return con


def _uuids(con, **kw):
    sql, params = q.build_filter(**kw)
    return sorted(r[0] for r in con.execute(f"SELECT i.uuid FROM images i WHERE {sql}", params))


def test_rows_combined_folder_tags_text():
    con = _db()
    assert _uuids(con, folder=FF(name="pets/cats"), tags=["wip", "sky"], text="red") == ["1"]
    assert _uuids(con, folder=FF(name="pets/cats"), tags=["wip"]) == ["1", "2"]
    assert _uuids(con, tags=["sky"], text="red") == ["1", "3"]


def test_rows_prefix_excludes_sibling_with_shared_start():
    assert _uuids(_db(), folder=FF(prefix="pets")) == ["1", "2", "3"]


def test_rows_text_matches_loras():
    assert _uuids(_db(), text="lora1") == ["3"]


def test_rows_exact_tag_is_not_fuzzy():
    assert _uuids(_db(), exact_tag="wip") == ["1", "2"]
    assert _uuids(_db(), exact_tag="wi") == []
    assert _uuids(_db(), exact_tag="") == ["1", "2", "3", "4"]


def _routes_source():
    import inspect
    import api
    return "".join(inspect.getsource(m) for m in api._ROUTE_MODULES)


def test_get_all_images_fetches_image_rows_with_one_query():
    body = _route_source(_routes_source(), "get_all_images")
    assert body.count("_named_rows(") == 1
    assert "image_tags" not in body


def test_py_local_date_utc_and_offsets():
    assert q.py_local_date("2026-01-01T23:30:00+00:00", 0) == "2026-01-01"
    assert q.py_local_date("2026-01-01T23:30:00+00:00", 60) == "2026-01-02"
    assert q.py_local_date("2026-01-01T00:30:00", -60) == "2025-12-31"
    assert q.py_local_date("2026-01-01T10:00:00", 0) == "2026-01-01"
    assert q.py_local_date("garbage-date", 60) == "garbage-da"


def test_sql_local_date_forms():
    assert q.sql_local_date("c", 0) == "date(c)"
    assert q.sql_local_date("c", 90) == "date(c, '+90 minutes')"
    assert q.sql_local_date("c", -60) == "date(c, '-60 minutes')"


def _route_source(src, name):
    start = src.index("    async def %s(" % name)
    nxt = src.find("    @routes.", start)
    return src[start:nxt]


def test_filtered_routes_have_no_inline_filter_sql():
    src = _routes_source()
    for name in ("get_roots", "get_all_images", "get_leaf_strips", "search_images", "cluster_images"):
        body = _route_source(src, name)
        assert "root_name_in_folder_sql" not in body, name
        assert "_sql_local_date" not in body, name
        assert "_py_local_date" not in body, name
        assert "LIKE" not in body, name
