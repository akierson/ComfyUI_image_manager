import subprocess
import sys
from pathlib import Path


def reveal_in_file_manager(path) -> None:
    """Open the platform file manager at `path` (selecting it where supported).

    Linux has no portable "select file" flag, so the containing folder is opened.
    Raises OSError if the launcher cannot be started.
    """
    path = Path(path)
    if sys.platform == "darwin":
        cmd = ["open", "-R", str(path)]
    elif sys.platform.startswith("win"):
        cmd = ["explorer", "/select," + str(path)]
    else:
        cmd = ["xdg-open", str(path.parent)]
    subprocess.Popen(cmd)
