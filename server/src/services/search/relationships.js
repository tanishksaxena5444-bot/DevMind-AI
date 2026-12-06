
const path = require('node:path').posix;

const SOURCE_EXTENSIONS = [
  '.js', '.jsx', '.mjs', '.cjs',
  '.ts', '.tsx', '.json', '.py'
];

/** Resolve only repository-local imports against indexed paths. */
function resolveImportTarget(sourceFile, specifier, indexedPaths) {
  if (!sourceFile || !specifier || typeof specifier !== 'string') {
    return null;
  }

  const available = indexedPaths instanceof Set
    ? indexedPaths
    : new Set(indexedPaths || []);

  const candidates = [];

  const add = value => {
    if (value && !candidates.includes(value)) {
      candidates.push(value);
    }
  };

  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const base = path.normalize(
      path.join(path.dirname(sourceFile), specifier)
    );

    add(base);

    if (!path.extname(base)) {
      for (const ext of SOURCE_EXTENSIONS) {
        add(`${base}${ext}`);
      }

      for (const ext of SOURCE_EXTENSIONS) {
        add(path.join(base, `index${ext}`));
      }
    }
  } else if (/^[\w.]+$/.test(specifier) && sourceFile.endsWith('.py')) {
    const modulePath = specifier
      .replace(/^\.+/, '')
      .replace(/\./g, '/');

    if (modulePath) {
      add(`${modulePath}.py`);
      add(path.join(modulePath, '__init__.py'));

      const local = path.normalize(
        path.join(path.dirname(sourceFile), modulePath)
      );

      add(`${local}.py`);
      add(path.join(local, '__init__.py'));
    }
  }

  return candidates.find(candidate => available.has(candidate)) || null;
}

function buildRelatedFileMap(
  seedFiles,
  relationships,
  indexedPaths,
  maxPerSeed = 4
) {
  const available = indexedPaths instanceof Set
    ? indexedPaths
    : new Set(indexedPaths || []);

  const bySource = new Map();

  for (const edge of relationships || []) {
    if (!bySource.has(edge.source_file)) {
      bySource.set(edge.source_file, []);
    }

    bySource.get(edge.source_file).push(edge.target_specifier);
  }

  const result = new Map();

  for (const source of seedFiles || []) {
    const targets = [];

    for (const specifier of bySource.get(source) || []) {
      const target = resolveImportTarget(
        source,
        specifier,
        available
      );

      if (
        target &&
        target !== source &&
        !targets.includes(target)
      ) {
        targets.push(target);
      }

      if (targets.length >= maxPerSeed) break;
    }

    if (targets.length) {
      result.set(source, targets);
    }
  }

  return result;
}

function mergeCandidates(
  primaryRows,
  relatedRows,
  relatedMap,
  maxRelated = 12
) {
  const merged = new Map();

  // Directly retrieved candidates retain their original ranking data.
  for (const row of primaryRows || []) {
    merged.set(row.id, {
      ...row,
      sources: [...(row.sources || [])],
      retrievalOrigin: 'direct'
    });
  }

  let added = 0;

  for (const [sourceFile, targetFiles] of (relatedMap || new Map()).entries()) {
    const source = (primaryRows || []).find(
      row => row.file_path === sourceFile
    );

    if (!source) continue;

    for (const row of relatedRows || []) {
      if (!targetFiles.includes(row.file_path)) continue;
      if (merged.has(row.id) || added >= maxRelated) continue;

      merged.set(row.id, {
        ...row,
        similarity: Number(row.similarity || 0),
        rrf: Math.max(
          0.001,
          Number(source.rrf || 0) * 0.55
        ),
        sources: ['relationship'],
        retrievalOrigin: 'relationship',
        relatedFrom: sourceFile
      });

      added++;
    }

    if (added >= maxRelated) break;
  }

  return [...merged.values()];
}

/**
 * Preserve reranker order within each group, but keep directly
 * retrieved evidence ahead of relationship-only candidates.
 */
function prioritizeDirectCandidates(rows) {
  const direct = [];
  const related = [];

  for (const row of rows || []) {
    const sources = row.sources || [];

    const isRelated = row.retrievalOrigin
      ? row.retrievalOrigin === 'relationship'
      : sources.includes('relationship') &&
        sources.every(source => source === 'relationship');

    if (isRelated) {
      related.push(row);
    } else {
      direct.push(row);
    }
  }

  return [...direct, ...related];
}

module.exports = {
  resolveImportTarget,
  buildRelatedFileMap,
  mergeCandidates,
  prioritizeDirectCandidates
};
