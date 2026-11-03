from pathlib import Path


def resolve_comfyui_root(pkg_dir, env, home):
    """Find the ComfyUI root that provides `folder_paths`.

    Order: $COMFYUI_ROOT, ~/ComfyUI, then the custom_nodes layout
    (<root>/custom_nodes/<pkg>). Returns None if none contains folder_paths.py.
    """
    candidates = []
    if env.get("COMFYUI_ROOT"):
        candidates.append(Path(env["COMFYUI_ROOT"]))
    candidates.append(Path(home) / "ComfyUI")
    candidates.append(Path(pkg_dir).parent.parent)
    for c in candidates:
        if (c / "folder_paths.py").is_file():
            return c
    return None
