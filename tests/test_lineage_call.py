import pytest
from aiohttp import web

from routes._common import ErrorMap, lineage_call, lineage_call_400


@pytest.mark.asyncio
async def test_success_passes_result_through_with_args_and_kwargs():
    def fn(a, b, c=0):
        return {"sum": a + b + c}

    assert await lineage_call(fn, 1, 2, c=3) == {"sum": 6}


@pytest.mark.asyncio
async def test_value_error_maps_to_400_with_message_as_reason():
    def fn():
        raise ValueError("cycle detected")

    with pytest.raises(web.HTTPBadRequest) as exc:
        await lineage_call(fn)
    assert exc.value.reason == "cycle detected"


@pytest.mark.asyncio
async def test_not_found_value_error_maps_to_404():
    def fn():
        raise ValueError("uuid 'x' not found")

    with pytest.raises(web.HTTPNotFound) as exc:
        await lineage_call(fn)
    assert exc.value.reason == "uuid 'x' not found"


@pytest.mark.asyncio
async def test_not_found_can_be_kept_as_400_for_legacy_routes():
    def fn():
        raise ValueError("uuid 'x' not found")

    with pytest.raises(web.HTTPBadRequest) as exc:
        await lineage_call_400(fn)
    assert exc.value.reason == "uuid 'x' not found"


@pytest.mark.asyncio
async def test_conflict_marker_maps_to_409():
    def fn():
        raise ValueError("folder 'b' already exists")

    with pytest.raises(web.HTTPConflict) as exc:
        await lineage_call(fn, errors=ErrorMap(conflict_marker="already exists"))
    assert exc.value.reason == "folder 'b' already exists"
