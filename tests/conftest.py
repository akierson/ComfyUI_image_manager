import os
import sys
from pathlib import Path

# Package dir must be first so local nodes.py wins over ComfyUI's nodes.py
_pkg_dir = Path(__file__).parent.parent
if str(_pkg_dir) not in sys.path:
    sys.path.insert(0, str(_pkg_dir))

# Make the helper importable regardless of rootdir/import mode
_tests_dir = str(Path(__file__).parent)
if _tests_dir not in sys.path:
    sys.path.insert(0, _tests_dir)

from comfyui_root import resolve_comfyui_root  # noqa: E402

# Add ComfyUI root so `folder_paths` is importable in tests
_comfyui_root = resolve_comfyui_root(_pkg_dir, os.environ, Path.home())
if _comfyui_root is not None and str(_comfyui_root) not in sys.path:
    sys.path.append(str(_comfyui_root))
