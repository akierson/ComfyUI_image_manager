// The one record of the selected folder (a root_name, used as a stage bucket):
// an exact folder name or a folder prefix.
function _makeFolderFilter(rootName, rootPrefix) {
  return { rootName, rootPrefix };
}

function _folderFilterActive(filter) {
  return Boolean(filter.rootName || filter.rootPrefix);
}

// The folder cue: true when a folder filter is active and the node's folder is
// not in it. An exact name wins over a prefix.
function _treeNodeOutsideFilter(node, filter) {
  if (!_folderFilterActive(filter)) return false;
  const folderName = node.root_name || '';
  if (filter.rootName) return folderName !== filter.rootName;
  return folderName !== filter.rootPrefix && !folderName.startsWith(filter.rootPrefix + '/');
}
