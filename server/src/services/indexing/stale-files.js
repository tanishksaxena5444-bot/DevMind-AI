/**
 * Reconcile prior indexed paths against the latest Git tree.
 * - Removed/ineligible paths can be deleted when the tree is complete.
 * - Changed files that fail refresh are retained but marked stale so their
 *   previous revision is recoverable without being used for retrieval.
 * - Missing paths in a truncated tree are left untouched.
 */
function reconcileStaleFilePaths(existingRows, candidateShas, treeBlobPaths, treeTruncated, successfulPaths) {
  const remove = [];
  const markStale = [];
  for (const row of existingRows) {
    const currentSha = candidateShas.get(row.file_path);
    const knownInTree = treeBlobPaths.has(row.file_path);
    const noLongerEligible = !currentSha && knownInTree;
    const deletedFromCompleteTree = !currentSha && !knownInTree && !treeTruncated;
    const storedShas = row.shas || [];
    const revisionIsStale = Boolean(currentSha) && (storedShas.length === 0 || storedShas.some(sha => sha !== currentSha));
    if (noLongerEligible || deletedFromCompleteTree) remove.push(row.file_path);
    else if (revisionIsStale && !successfulPaths.has(row.file_path)) markStale.push(row.file_path);
  }
  return { remove, markStale };
}

module.exports = { reconcileStaleFilePaths };
