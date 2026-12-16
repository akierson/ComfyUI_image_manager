from aiohttp import web


def register(routes, ctx):
    pkg_dir = ctx.pkg_dir
    dist_dir = ctx.dist_dir

    @routes.get("/image-manager")
    async def index(request):
        built = dist_dir / "index.html"
        if built.exists():
            return web.FileResponse(built)
        html_path = pkg_dir / "web" / "index.html"
        if html_path.exists():
            return web.FileResponse(html_path)
        return web.Response(text="<html><body>Image Manager</body></html>", content_type="text/html")

    @routes.get("/image-manager/legacy")
    async def legacy_index(request):
        return web.FileResponse(pkg_dir / "web" / "index.html")

    @routes.get("/image-manager/app/{tail:.*}")
    async def app_asset(request):
        target = (dist_dir / request.match_info["tail"]).resolve()
        if not target.is_relative_to(dist_dir.resolve()) or not target.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(target)

    @routes.get("/image-manager/favicon.svg")
    async def favicon(request):
        path = pkg_dir / "web" / "favicon.svg"
        return web.FileResponse(path)
