"""Pure lineage graph and folder-filter helpers (no I/O)."""
from dataclasses import dataclass


@dataclass(frozen=True)
class LineageMaps:
    parent_map: dict[str, str | None]
    root_map: dict[str, str]


def build_lineage_maps(rows) -> LineageMaps:
    """Build parent_map and root_map from rows with uuid, parent_uuid and
    root_uuid fields. A parent that is not among the rows is kept as is."""
    parent_map = {r["uuid"]: r["parent_uuid"] for r in rows}
    root_map = {r["uuid"]: r["root_uuid"] for r in rows}
    return LineageMaps(parent_map, root_map)


def build_lineage_maps_unlinking_dangling(rows) -> LineageMaps:
    """Like build_lineage_maps, but a parent that is not among the rows is
    mapped to None."""
    kept = build_lineage_maps(rows)
    parent_map = {u: (p if p in kept.parent_map else None) for u, p in kept.parent_map.items()}
    return LineageMaps(parent_map, kept.root_map)


@dataclass(frozen=True)
class FolderFilter:
    """The selected folder (a root_name, used as a stage bucket): an exact
    folder name and/or a folder prefix."""
    name: str | None = None
    prefix: str | None = None

    @property
    def active(self) -> bool:
        return bool(self.name or self.prefix)


def root_name_in_folder(root_name: str, folder: FolderFilter) -> bool:
    """True when root_name is in folder: equal to folder.name, and equal to
    folder.prefix or below it. With no filter, everything matches."""
    if folder.name and root_name != folder.name:
        return False
    if folder.prefix and root_name != folder.prefix and not root_name.startswith(folder.prefix + "/"):
        return False
    return True


def root_name_in_folder_sql(folder: FolderFilter, column: str) -> tuple[str, list[str]]:
    """The SQL form of the folder rule over column, as an " AND ..." fragment and
    its params. An exact name wins over a prefix. Unlike root_name_in_folder,
    the prefix match uses LIKE (ASCII case-insensitive, _ and % are wildcards)."""
    if folder.name:
        return f" AND {column} = ?", [folder.name]
    if folder.prefix:
        return f" AND ({column} = ? OR {column} LIKE ?)", [folder.prefix, folder.prefix + "/%"]
    return "", []


def compute_generations(parent_map: dict[str, str | None]) -> dict[str, int]:
    """Depth of every uuid in parent_map (0 for roots). Cycle-safe: a walk
    stops when it revisits a uuid."""
    result: dict[str, int] = {}
    for start in parent_map:
        depth = 0
        visited = {start}
        cur = parent_map.get(start)
        while cur is not None and cur not in visited:
            visited.add(cur)
            depth += 1
            cur = parent_map.get(cur)
        result[start] = depth
    return result


def compute_forked_roots(parent_map: dict[str, str | None],
                         root_map: dict[str, str]) -> dict[str, bool]:
    """True for each uuid that is a Root Image with a Cross-Chain Parent."""
    result: dict[str, bool] = {}
    for u in parent_map:
        parent = parent_map[u]
        result[u] = (
            root_map.get(u) == u
            and parent is not None
            and root_map.get(parent) != u
        )
    return result
