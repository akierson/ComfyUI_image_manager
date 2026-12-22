import importlib
import sys
import types
from pathlib import Path

from aiohttp import web

from api import build_app, _ROUTE_MODULES
from routes._common import RouteContext

ROUTES_DIR = Path(__file__).parent.parent / "routes"


def test_lineage_import_and_db_connection_alias_live_only_in_common():
    for path in ROUTES_DIR.glob("*.py"):
        source = path.read_text()
        expected = 1 if path.name == "_common.py" else 0
        assert source.count("_db_connection = _lineage._db_connection") == expected, path.name
        assert source.count("from .. import lineage as _lineage") == expected, path.name


def test_api_imports_as_a_package_the_way_comfyui_loads_it(monkeypatch):
    package = types.ModuleType("image_manager_pkg")
    package.__path__ = [str(ROUTES_DIR.parent)]
    monkeypatch.setitem(sys.modules, package.__name__, package)
    try:
        api = importlib.import_module(f"{package.__name__}.api")
        assert all(m.__name__.startswith(f"{package.__name__}.routes.") for m in api._ROUTE_MODULES)
    finally:
        for name in [n for n in sys.modules if n.startswith(f"{package.__name__}.")]:
            del sys.modules[name]


def test_every_route_module_registers_into_a_route_table(tmp_path):
    ctx = RouteContext(db_path=tmp_path / "t.db", managed_root=tmp_path,
                       pkg_dir=tmp_path, dist_dir=tmp_path,
                       lineage_maps_with_generations=lambda rows, build: None)
    for module in _ROUTE_MODULES:
        table = web.RouteTableDef()
        module.register(table, ctx)
        assert len(table) > 0, module.__name__


def test_no_two_route_modules_register_the_same_method_and_path(tmp_path):
    ctx = RouteContext(db_path=tmp_path / "t.db", managed_root=tmp_path,
                       pkg_dir=tmp_path, dist_dir=tmp_path,
                       lineage_maps_with_generations=lambda rows, build: None)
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
