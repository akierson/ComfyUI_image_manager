"""Build management for the Vue + PrimeVue frontend (frontend/ -> dist/)."""
import subprocess
from pathlib import Path

_SKIP_DIRS = {"node_modules"}


def _source_files(frontend_dir: Path):
    for p in frontend_dir.rglob("*"):
        if p.is_file() and not (_SKIP_DIRS & set(p.relative_to(frontend_dir).parts)):
            yield p


def build_needed(frontend_dir: Path, dist_dir: Path) -> bool:
    """True when the built output is missing or older than any frontend source file."""
    index = Path(dist_dir) / "index.html"
    if not index.exists():
        return True
    built = index.stat().st_mtime
    return any(p.stat().st_mtime > built for p in _source_files(Path(frontend_dir)))


def _run_npm_build(cmd, cwd):
    subprocess.run(cmd, cwd=cwd, check=True, timeout=600)


def ensure_built(frontend_dir: Path, dist_dir: Path, runner=_run_npm_build) -> bool:
    """Build the frontend if missing or stale. Returns True only if a build ran successfully.

    Never raises: the server falls back to the legacy page when no build exists.
    """
    frontend_dir = Path(frontend_dir)
    if not (frontend_dir / "package.json").exists() or not build_needed(frontend_dir, dist_dir):
        return False
    try:
        if not (frontend_dir / "node_modules").exists():
            runner(["npm", "install", "--no-audit", "--no-fund"], frontend_dir)
        runner(["npm", "run", "build"], frontend_dir)
        return True
    except Exception as e:
        print(f"[image_manager] WARNING: frontend build failed: {e}")
        return False
