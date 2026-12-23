"""Lineage tracking for managed images, split by responsibility.

Every public name (and the private names other modules and tests use) is
re-exported here so `import lineage` keeps working unchanged.
"""
import sqlite3  # noqa: F401  (tests patch lineage.sqlite3.connect; same module object db.py uses)

from .chains import (
    _reroot_children,
    delete_images,
    fork_chain,
    promote_child,
    set_parent,
    swap_adjacent,
    unfork_chain,
    unlink_parent,
)
from .db import (
    _db_connection,
    _pending_notices,
    dismiss_notice,
    get_pending_notices,
    init_db,
)
from .folders import (
    MoveDestination,
    _ImageRef,
    _ImageSelection,
    _assign_root_name,
    _clean_target_folder,
    delete_folder,
    move_chains,
    move_images,
    rename_folder,
)
from .graph import (
    FolderFilter,
    LineageMaps,
    build_lineage_maps,
    build_lineage_maps_unlinking_dangling,
    compute_forked_roots,
    compute_generations,
    root_name_in_folder,
    root_name_in_folder_sql,
)
from .ingest import (
    SUPPORTED_IMAGE_EXTENSIONS,
    _check_cross_day_merge,
    _create_missing_sidecars,
    _detect_parent,
    _now_utc,
    _png_created_at,
    _resolve_prefix,
    _server_local_date,
    import_folder,
    import_from_input,
    import_image,
    load_image,
    save_image,
    scan_and_import,
)
from .sidecar import _update_sidecar, apply_sidecar_updates
