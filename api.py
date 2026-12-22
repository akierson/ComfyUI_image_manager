import re
from pathlib import Path

from aiohttp import web

try:
    from . import lineage as _lineage
    from .routes._common import (
        RouteContext, _lineage_maps_with_generations,
        query_params,  # noqa: F401 (query_params re-exported)
    )
    from .routes import static, images, image_detail, chains, folders, tags, clustering, comfy
except ImportError:
    import lineage as _lineage
    from routes._common import (
        RouteContext, _lineage_maps_with_generations,
        query_params,  # noqa: F401 (query_params re-exported)
    )
    from routes import static, images, image_detail, chains, folders, tags, clustering, comfy

_db_connection = _lineage._db_connection
_maps_and_generations = _lineage_maps_with_generations

_ROUTE_MODULES = (static, images, image_detail, chains, folders, tags, clustering, comfy)


def route_path_from_pattern(pattern: str) -> str:
    """Turn a resource's regex pattern back into an aiohttp route path (unescape literals, restore {name:regex})."""
    path = re.sub(r"\\(.)", r"\1", pattern)
    return re.sub(r"\(\?P<(\w+)>([^)]*)\)", lambda m: "{%s:%s}" % (m.group(1), m.group(2)), path)


def mount_routes(api_app: web.Application, target_app: web.Application) -> None:
    """Add each route of api_app to target_app individually (no subapp path prefix).

    Dynamic resources are re-added from their regex pattern, because `canonical`
    drops custom regexes such as `{tail:.*}` and would stop matching nested paths.
    """
    for resource in api_app.router.resources():
        info = resource.get_info()
        if isinstance(resource, web.StaticResource):
            target_app.router.add_static(resource.canonical, info["directory"])
            continue
        path = resource.canonical
        pattern = info.get("pattern")
        if pattern is not None:
            path = route_path_from_pattern(pattern.pattern)
        for route in resource:
            target_app.router.add_route(route.method, path, route.handler)


def build_app(managed_root: Path, db_path: Path, ws_send=None, dist_dir: Path | None = None) -> web.Application:
    pkg_dir = Path(__file__).parent
    app = web.Application()
    routes = web.RouteTableDef()
    ctx = RouteContext(
        db_path=db_path,
        managed_root=managed_root,
        ws_send=ws_send,
        pkg_dir=pkg_dir,
        dist_dir=Path(dist_dir) if dist_dir is not None else pkg_dir / "dist",
        # Looked up at call time so tests can patch api._maps_and_generations.
        lineage_maps_with_generations=lambda rows, build_maps: _maps_and_generations(rows, build_maps),
    )
    for module in _ROUTE_MODULES:
        module.register(routes, ctx)
    app.add_routes(routes)
    app.router.add_static("/image-manager/js", pkg_dir / "web" / "js")
    # CSS lives outside web/ (WEB_DIRECTORY), which ComfyUI scans for extension modules.
    app.router.add_static("/image-manager/css", pkg_dir / "static" / "css")
    # App scripts extracted from index.html; /image-manager/js is already web/js (tiff-pool etc).
    app.router.add_static("/image-manager/app/js", pkg_dir / "static" / "js")
    return app
