from aiohttp import web

from api import build_app, _ROUTE_MODULES
from routes._common import RouteContext


def test_every_route_module_registers_into_a_route_table(tmp_path):
    ctx = RouteContext(db_path=tmp_path / "t.db", managed_root=tmp_path,
                       pkg_dir=tmp_path, dist_dir=tmp_path,
                       maps_and_generations=lambda rows, build: None)
    for module in _ROUTE_MODULES:
        table = web.RouteTableDef()
        module.register(table, ctx)
        assert len(table) > 0, module.__name__


def test_no_two_route_modules_register_the_same_method_and_path(tmp_path):
    ctx = RouteContext(db_path=tmp_path / "t.db", managed_root=tmp_path,
                       pkg_dir=tmp_path, dist_dir=tmp_path,
                       maps_and_generations=lambda rows, build: None)
    seen = []
    for module in _ROUTE_MODULES:
        table = web.RouteTableDef()
        module.register(table, ctx)
        seen.extend((r.method, r.path) for r in table)
    assert len(seen) == len(set(seen))


def test_build_app_serves_the_full_route_set(tmp_path):
    app = build_app(tmp_path, tmp_path / "t.db")
    paths = {r.get_info().get("path") or r.get_info().get("formatter") for r in app.router.resources()}
    for expected in ("/image-manager", "/image-manager/api/roots", "/image-manager/api/tags",
                     "/image-manager/api/cluster", "/image-manager/api/send-to-comfy/{uuid}",
                     "/image-manager/api/promote-child", "/image-manager/api/folders/{root_name}"):
        assert expected in paths
