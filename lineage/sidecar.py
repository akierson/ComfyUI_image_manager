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


def apply_sidecar_updates(rows, mutate_factory, log_prefix: str | None = None) -> int:
    """Rewrite the sidecar of every row (anything with an abs_path attribute).
    mutate_factory(row) returns that row's mutate_fn for _update_sidecar. A row
    that fails is logged under log_prefix and the rest are still rewritten.
    Returns the number of sidecars rewritten. Call before the DB commit (ADR 0010)."""
    return sum(
        _update_sidecar(Path(row.abs_path), mutate_factory(row), log_prefix=log_prefix)
        for row in rows
    )
