from aiohttp import web

try:
    from .. import tags as _tags
    from ._common import lineage_call
except ImportError:
    import tags as _tags
    from routes._common import lineage_call


def register(routes, ctx):
    db_path = ctx.db_path

    @routes.get("/image-manager/api/tags")
    async def list_tags(request):
        rows = _tags.list_tags(db_path)
        return web.json_response([{"tag": tag, "count": count} for tag, count in rows])

    @routes.put("/image-manager/api/tags/{uuid}")
    async def add_tag(request):
        img_uuid = request.match_info["uuid"]
        body = await request.json()
        tags = await lineage_call(
            _tags.add_tag, db_path, img_uuid, body.get("tag", ""), not_found_status=400
        )
        return web.json_response({"tags": tags})

    @routes.delete("/image-manager/api/tags/{uuid}/{tag}")
    async def remove_tag(request):
        img_uuid = request.match_info["uuid"]
        tags = await lineage_call(
            _tags.remove_tag, db_path, img_uuid, request.match_info["tag"], not_found_status=400
        )
        return web.json_response({"tags": tags})
