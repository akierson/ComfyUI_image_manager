"""Build the workflow graph pushed to ComfyUI by Send to Comfy."""
import json

from PIL import Image as PilImage


class NoWorkflowMetadata(Exception):
    """The PNG carries no embedded ComfyUI workflow."""


def build_send_workflow(abs_path: str, filename: str) -> dict:
    pil = PilImage.open(abs_path)
    raw_workflow = pil.text.get("workflow") if hasattr(pil, "text") else None
    if not raw_workflow:
        raise NoWorkflowMetadata("No workflow metadata in PNG")
    workflow = json.loads(raw_workflow)
    return _inject_parent_into_workflow(workflow, filename)


def _inject_parent_into_workflow(workflow: dict, filename: str) -> dict:
    nodes = workflow.get("nodes", [])
    save_nodes = [n for n in nodes if n.get("type") == "SaveImage"]
    if not save_nodes:
        save_nodes = [n for n in nodes if n.get("type") == "ManagedSaveImage"]
    if not save_nodes:
        return workflow

    for node in save_nodes:
        if node.get("type") == "SaveImage":
            node["type"] = "ManagedSaveImage"
            node.setdefault("properties", {})["Node name for S&R"] = "ManagedSaveImage"

    new_id = max(int(n["id"]) for n in nodes) + 1
    first_save_pos = save_nodes[0].get("pos", [220, 0])
    load_node = {
        "id": new_id,
        "type": "ManagedLoadImage",
        "widgets_values": [filename, "image"],
        "pos": [first_save_pos[0] - 220, first_save_pos[1]],
    }
    nodes.append(load_node)

    links = workflow.setdefault("links", [])
    next_link_id = (max(link[0] for link in links) + 1) if links else 1
    for save_node in save_nodes:
        links.append([next_link_id, new_id, 2, save_node["id"], 1, "STRING"])
        next_link_id += 1

    return workflow
