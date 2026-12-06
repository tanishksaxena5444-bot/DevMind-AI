const SKIP = /(^|\/)(node_modules|\.git|dist|build|coverage|vendor|\.next)(\/|$)|\.(png|jpe?g|gif|svg|ico|pdf|zip|lock)$/i;
const ALLOWED = /\.(js|jsx|ts|tsx|py|java|go|rs|cpp|c|h|hpp|cs|php|rb|swift|kt|sql|md|json|yml|yaml|html|css|scss)$/i;

function filePriority(filePath) {
  if (/^(README|package\.json|pyproject|pom\.xml|Cargo\.toml|go\.mod)|^(src|app|server|client)\//i.test(filePath)) return 0;
  if (/test|spec|docs/i.test(filePath)) return 2;
  return 1;
}

/** Return every supported source file, prioritizing project entry points first. */
function selectIndexableFiles(treeEntries) {
  return (Array.isArray(treeEntries) ? treeEntries : [])
    .filter(file => file?.type === 'blob' && Number(file.size || 0) <= 500000 && !SKIP.test(file.path || '') && ALLOWED.test(file.path || ''))
    .sort((a, b) => filePriority(a.path) - filePriority(b.path) || a.path.localeCompare(b.path));
}

module.exports = { selectIndexableFiles, filePriority };
