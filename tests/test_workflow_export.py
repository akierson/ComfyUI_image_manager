import inspect
import json

import pytest
from PIL import Image as PilImage
from PIL.PngImagePlugin import PngInfo

from workflow_export import NoWorkflowMetadata, build_send_workflow


def _png(tmp_path, workflow=None, name="src.png"):
    path = tmp_path / name
    info = PngInfo()
    if workflow is not None:
        info.add_text("workflow", json.dumps(workflow))
    PilImage.new("RGB", (4, 4)).save(path, pnginfo=info)
    return str(path)


def _types(wf):
    return [n["type"] for n in wf["nodes"]]


def test_save_image_replaced_and_load_injected_and_wired(tmp_path):
    wf = {"nodes": [{"id": 1, "type": "SaveImage", "pos": [300, 10]}], "links": []}
    result = build_send_workflow(_png(tmp_path, wf), "portrait_001.png")
    assert _types(result) == ["ManagedSaveImage", "ManagedLoadImage"]
    load = result["nodes"][1]
    assert load["widgets_values"] == ["portrait_001.png", "image"]
    assert result["links"] == [[1, load["id"], 2, 1, 1, "STRING"]]


def test_managed_save_only_is_wired(tmp_path):
    wf = {"nodes": [{"id": 5, "type": "ManagedSaveImage"}], "links": [[3, 1, 0, 5, 0, "IMAGE"]]}
    result = build_send_workflow(_png(tmp_path, wf), "a.png")
    assert _types(result) == ["ManagedSaveImage", "ManagedLoadImage"]
    assert result["links"][-1] == [4, 6, 2, 5, 1, "STRING"]


def test_no_save_nodes_returned_as_is(tmp_path):
    wf = {"nodes": [{"id": 1, "type": "KSampler"}], "links": []}
    assert build_send_workflow(_png(tmp_path, wf), "a.png") == wf


def test_png_without_workflow_raises(tmp_path):
    with pytest.raises(NoWorkflowMetadata):
        build_send_workflow(_png(tmp_path), "a.png")


def test_route_handlers_contain_no_pil_or_json_loads(tmp_path):
    import api
    src = inspect.getsource(api.build_app)
    start = src.index("async def get_workflow")
    end = src.index('@routes.post("/image-manager/api/import")')
    get_wf = src[start:end]
    start = src.index("async def send_to_comfy")
    end = src.index('@routes.post("/image-manager/api/rebuild")')
    send = src[start:end]
    for body in (get_wf, send):
        assert "PilImage" not in body
        assert "_json" not in body
        assert "json.loads" not in body
    assert not hasattr(api, "_inject_parent_into_workflow")
