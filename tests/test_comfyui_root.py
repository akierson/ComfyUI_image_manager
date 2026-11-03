from pathlib import Path

from comfyui_root import resolve_comfyui_root


def _mk(path: Path) -> Path:
    path.mkdir(parents=True)
    (path / "folder_paths.py").write_text("")
    return path


def test_env_var_wins(tmp_path):
    env_root = _mk(tmp_path / "env")
    _mk(tmp_path / "home" / "ComfyUI")
    got = resolve_comfyui_root(tmp_path / "pkg", {"COMFYUI_ROOT": str(env_root)}, tmp_path / "home")
    assert got == env_root


def test_home_comfyui_when_no_env(tmp_path):
    home_root = _mk(tmp_path / "home" / "ComfyUI")
    got = resolve_comfyui_root(tmp_path / "pkg", {}, tmp_path / "home")
    assert got == home_root


def test_custom_nodes_layout_fallback(tmp_path):
    root = _mk(tmp_path / "ComfyUI")
    pkg = root / "custom_nodes" / "pkg"
    pkg.mkdir(parents=True)
    got = resolve_comfyui_root(pkg, {}, tmp_path / "home")
    assert got == root


def test_none_when_nothing_found(tmp_path):
    assert resolve_comfyui_root(tmp_path / "pkg", {}, tmp_path / "home") is None
