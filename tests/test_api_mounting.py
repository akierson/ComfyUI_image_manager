import sys
from pathlib import Path

from aiohttp import web
from aiohttp.test_utils import make_mocked_request

sys.path.insert(0, str(Path(__file__).parent.parent))
from api import build_app, mount_routes, query_params, route_path_from_pattern


def test_query_params_reads_single_and_repeated_values():
    request = make_mocked_request("GET", "/x?root_name=a%2Fb&also=1&also=2")
    assert query_params(request).get("root_name") == "a/b"
    assert query_params(request).get("missing", "d") == "d"
    assert query_params(request).getall("also", []) == ["1", "2"]


def test_route_path_from_pattern_unescapes_literals():
    assert route_path_from_pattern(r"/image-manager/a\.b") == "/image-manager/a.b"


def test_route_path_from_pattern_restores_named_groups():
    assert route_path_from_pattern(r"/image-manager/app/(?P<tail>.*)") == "/image-manager/app/{tail:.*}"


def test_build_app_returns_application(tmp_path):
    app = build_app(tmp_path, tmp_path / "t.db")
    assert isinstance(app, web.Application)


def test_mount_routes_copies_routes_to_target(tmp_path):
    api_app = build_app(tmp_path, tmp_path / "t.db")
    target = web.Application()
    mount_routes(api_app, target)
    paths = {r.get_info().get("path") or r.get_info().get("formatter") for r in target.router.resources()}
    assert "/image-manager" in paths
