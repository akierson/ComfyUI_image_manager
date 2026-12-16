"""Sidecar JSON read-modify-write (ADR 0010: sidecars are written before the DB commit)."""
import json
from pathlib import Path


def _update_sidecar(abs_path: Path, mutate_fn, log_prefix: str | None = None) -> bool:
    """Read-modify-write a sidecar JSON beside abs_path. mutate_fn receives the
    loaded dict and may mutate it in place or return a replacement dict.
    Returns False if the sidecar doesn't exist or the update failed."""
    sidecar_path = Path(abs_path).with_suffix(".json")
    if not sidecar_path.exists():
        return False
    try:
        meta = json.loads(sidecar_path.read_text())
        result = mutate_fn(meta)
        if result is not None:
            meta = result
        sidecar_path.write_text(json.dumps(meta, indent=2))
        return True
    except Exception as e:
        if log_prefix:
            print(f"[image_manager] {log_prefix}: could not rewrite sidecar {sidecar_path}: {e}")
        return False
