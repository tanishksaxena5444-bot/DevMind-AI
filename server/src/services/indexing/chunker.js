const DEFAULT_CHUNK_SIZE = Number(process.env.CHUNK_SIZE || 120);
const DEFAULT_CHUNK_OVERLAP = Number(process.env.CHUNK_OVERLAP || 10);

const LANGUAGE_BY_EXT = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  ts: 'typescript', tsx: 'typescript', py: 'python', java: 'java', go: 'go',
  rs: 'rust', cpp: 'cpp', cc: 'cpp', c: 'c', h: 'c', hpp: 'cpp', cs: 'csharp',
  php: 'php', rb: 'ruby', swift: 'swift', kt: 'kotlin', sql: 'sql', md: 'markdown',
  json: 'json', yml: 'yaml', yaml: 'yaml', html: 'html', css: 'css', scss: 'scss'
};

function languageFor(filePath = '') {
  const ext = filePath.split('.').pop()?.toLowerCase();
  return LANGUAGE_BY_EXT[ext] || 'text';
}

function findSymbols(filePath, lines) {
  const language = languageFor(filePath);
  const symbols = [];
  const patterns = language === 'python'
    ? [/^\s*(?:async\s+)?def\s+([\w$]+)/, /^\s*class\s+([\w$]+)/]
    : [
      /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([\w$]+)/,
      /^\s*(?:export\s+)?(?:default\s+)?interface\s+([\w$]+)/,
      /^\s*(?:export\s+)?(?:default\s+)?type\s+([\w$]+)/,
      /^\s*(?:export\s+)?(?:async\s+)?function\s+\*?([\w$]+)/,
      /^\s*(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>/,
      /^\s*(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*class\b/,
      /^\s*(?:public|private|protected|static|async|override|\s)+\s*([\w$]+)\s*\([^;]*\)\s*(?:\{|=>)/
    ];
  for (let i = 0; i < lines.length; i += 1) {
    for (let p = 0; p < patterns.length; p += 1) {
      const match = lines[i].match(patterns[p]);
      if (match) {
        symbols.push({ name: match[1], type: language === 'python' ? (p === 1 ? 'class' : 'function') : ['class', 'interface', 'type', 'function', 'function', 'class', 'method'][p] });
        break;
      }
    }
  }
  return symbols;
}

function extractRelationships(filePath, content) {
  const language = languageFor(filePath);
  const edges = [];
  const seen = new Set();
  const add = (specifier, type = 'imports') => {
    if (!specifier || specifier.startsWith('node:')) return;
    const key = `${type}:${specifier}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ sourceFile: filePath, targetSpecifier: specifier, relationshipType: type });
  };
  if (['javascript', 'typescript'].includes(language)) {
    // Syntax-aware extraction avoids false edges from comments and plain strings.
    try {
      const parser = require('@babel/parser');
      const plugins = ['jsx', 'decorators-legacy', 'importAttributes', 'topLevelAwait'];
      if (language === 'typescript') plugins.push('typescript');
      const ast = parser.parse(content, { sourceType: 'unambiguous', sourceFilename: filePath, allowReturnOutsideFunction: true, plugins });
      const visit = node => {
        if (!node || typeof node !== 'object') return;
        if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type) && node.source?.value) add(node.source.value);
        if (node.type === 'ImportExpression' && node.source?.type === 'StringLiteral') add(node.source.value);
        if (node.type === 'CallExpression') {
          const isRequire = node.callee?.type === 'Identifier' && node.callee.name === 'require';
          const isDynamicImport = node.callee?.type === 'Import';
          const arg = node.arguments?.[0];
          if ((isRequire || isDynamicImport) && arg?.type === 'StringLiteral') add(arg.value);
        }
        for (const [key, value] of Object.entries(node)) {
          if (['loc', 'start', 'end', 'extra'].includes(key)) continue;
          if (Array.isArray(value)) value.forEach(visit);
          else if (value && typeof value === 'object') visit(value);
        }
      };
      visit(ast.program);
    } catch {
      // Parser is declared as a dependency. Keep a literal-only fallback for
      // offline installs or syntax the configured parser cannot understand.
      const patterns = [
        /\bimport\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g,
        /\bexport\s+(?:\*|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g,
        /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
        /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
      ];
      for (const pattern of patterns) for (const match of content.matchAll(pattern)) add(match[1]);
    }
  } else if (language === 'python') {
    for (const match of content.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)) add(match[1] || match[2]);
  } else if (language === 'go') {
    for (const block of content.matchAll(/import\s*\(([\s\S]*?)\)/g)) {
      for (const match of block[1].matchAll(/"([^"]+)"/g)) add(match[1]);
    }
    for (const match of content.matchAll(/^\s*import\s+"([^"]+)"/gm)) add(match[1]);
  } else if (language === 'java' || language === 'kotlin') {
    for (const match of content.matchAll(/^\s*import\s+(?:static\s+)?([\w.*]+)/gm)) add(match[1]);
  } else if (language === 'rust') {
    for (const match of content.matchAll(/^\s*use\s+([\w:]+)/gm)) add(match[1]);
  }
  return edges;
}

function chunkFileFallback(filePath, content, size = DEFAULT_CHUNK_SIZE, overlap = DEFAULT_CHUNK_OVERLAP) {
  const lines = content.split(/\r?\n/);
  const language = languageFor(filePath);
  const symbolStarts = [];
  const declaration = language === 'python'
    ? /^\s*(?:async\s+def|def|class)\s+([\w$]+)/
    : /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:class|interface|type|function)\s+\*?([\w$]+)/;
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(declaration) || (language !== 'python' ? lines[i].match(/^\s*(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>/) : null);
    if (match) symbolStarts.push({ line: i, name: match[1], type: /\bclass\b/.test(lines[i]) ? 'class' : /\binterface\b/.test(lines[i]) ? 'interface' : /\btype\b/.test(lines[i]) ? 'type' : 'function' });
  }
  const chunks = [];
  let cursor = 0;
  while (cursor < lines.length) {
    let end = Math.min(cursor + size, lines.length);
    const candidate = symbolStarts.find(s => s.line > cursor + Math.floor(size * 0.45) && s.line < end);
    if (candidate) end = candidate.line;
    if (end <= cursor) end = Math.min(cursor + size, lines.length);
    const body = lines.slice(cursor, end).join('\n');
    if (body.trim()) {
      const symbol = [...symbolStarts].reverse().find(s => s.line <= cursor) || symbolStarts.find(s => s.line < end);
      chunks.push({ filePath, startLine: cursor + 1, endLine: end, content: body,
        language, symbolName: symbol?.name || null, symbolType: symbol?.type || 'module' });
    }
    if (end >= lines.length) break;
    cursor = candidate ? end : Math.max(cursor + 1, end - overlap);
  }
  return chunks;
}


function astChunkFile(filePath, content, size = DEFAULT_CHUNK_SIZE, overlap = DEFAULT_CHUNK_OVERLAP) {
  const language = languageFor(filePath);
  if (!['javascript', 'typescript'].includes(language)) return null;
  let parser;
  try { parser = require('@babel/parser'); } catch { return null; }
  try {
    const plugins = ['jsx', 'decorators-legacy', 'importAttributes', 'topLevelAwait'];
    if (language === 'typescript') plugins.push('typescript');
    const ast = parser.parse(content, { sourceType: 'unambiguous', sourceFilename: filePath, allowReturnOutsideFunction: true, plugins });
    const lines = content.split(/\r?\n/);
    const declarations = [];
    const add = (node, name, type) => {
      if (!node?.loc || !name) return;
      declarations.push({ startLine: node.loc.start.line, endLine: node.loc.end.line, name: String(name).slice(0, 255), type });
    };
    const unwrap = node => node?.type === 'ExportNamedDeclaration' || node?.type === 'ExportDefaultDeclaration' ? node.declaration : node;
    for (const statement of ast.program.body) {
      const node = unwrap(statement);
      if (!node) continue;
      if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
        add(node, node.id?.name || (node.type === 'ClassDeclaration' ? 'default class' : 'default function'), node.type === 'ClassDeclaration' ? 'class' : 'function');
        if (node.type === 'ClassDeclaration' && node.body?.body) {
          for (const method of node.body.body) {
            if (['ClassMethod', 'ClassPrivateMethod', 'TSDeclareMethod'].includes(method.type)) {
              const key = method.key?.name || method.key?.value || 'method';
              add(method, `${node.id?.name || 'class'}.${key}`, 'method');
            }
          }
        }
      } else if (node.type === 'VariableDeclaration') {
        for (const declaration of node.declarations || []) {
          const init = declaration.init;
          if (init && ['ArrowFunctionExpression', 'FunctionExpression', 'ClassExpression'].includes(init.type)) {
            add({ loc: { start: node.loc.start, end: init.loc.end } }, declaration.id?.name, init.type === 'ClassExpression' ? 'class' : 'function');
          }
        }
      } else if (['TSInterfaceDeclaration', 'TSTypeAliasDeclaration', 'TSEnumDeclaration'].includes(node.type)) {
        add(node, node.id?.name, node.type === 'TSInterfaceDeclaration' ? 'interface' : node.type === 'TSEnumDeclaration' ? 'enum' : 'type');
      }
    }
    // Group adjacent top-level constant declarations into bounded symbol blocks.
    for (const statement of ast.program.body) {
      const node = unwrap(statement);
      if (node?.type === 'VariableDeclaration') {
        const plain = (node.declarations || []).filter(declaration => declaration.id?.name && !['ArrowFunctionExpression','FunctionExpression','ClassExpression'].includes(declaration.init?.type));
        if (plain.length) add(node, plain.map(declaration => declaration.id.name).slice(0, 3).join(', '), 'constant');
      }
    }
    declarations.sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);
    // Keep only non-overlapping top-level symbol spans. Class methods are emitted
    // separately only when their containing class is too large to fit one chunk.
    const mergedDeclarations = [];
    for (const item of declarations) {
      const previous = mergedDeclarations[mergedDeclarations.length - 1];
      if (item.type === 'constant' && previous?.type === 'constant' && item.startLine <= previous.endLine + 1) {
        previous.endLine = Math.max(previous.endLine, item.endLine);
        if (!previous.name.includes(item.name)) previous.name = `${previous.name}, ${item.name}`.slice(0, 255);
      } else mergedDeclarations.push({ ...item });
    }
    const chunks = [];
    let cursor = 1;
    const emitLines = (start, end, symbolName = null, symbolType = 'module') => {
      if (end < start) return;
      let pos = start;
      while (pos <= end) {
        let stop = Math.min(end, pos + size - 1);
        const body = lines.slice(pos - 1, stop).join('\n');
        if (body.trim()) chunks.push({ filePath, startLine: pos, endLine: stop, content: body, language, symbolName, symbolType });
        if (stop >= end) break;
        pos = Math.max(pos + 1, stop - overlap + 1);
      }
    };
    for (const declaration of mergedDeclarations.filter(item => item.type !== 'method')) {
      if (declaration.startLine > cursor) emitLines(cursor, declaration.startLine - 1);
      if (declaration.startLine >= cursor) {
        emitLines(declaration.startLine, declaration.endLine, declaration.name, declaration.type);
        cursor = declaration.endLine + 1;
      }
    }
    if (cursor <= lines.length) emitLines(cursor, lines.length);
    // Add focused method-level chunks for non-trivial class methods. The class
    // chunk remains available for context; method chunks improve symbol retrieval.
    for (const method of declarations.filter(item => item.type === 'method' && item.endLine - item.startLine >= 2)) {
      emitLines(method.startLine, method.endLine, method.name, 'method');
    }
    return chunks.length ? chunks : chunkFileFallback(filePath, content, size, overlap);
  } catch {
    // Invalid or unsupported syntax falls back safely; one malformed file must
    // never prevent the rest of the repository from being indexed.
    return null;
  }
}

function chunkFile(filePath, content, size = DEFAULT_CHUNK_SIZE, overlap = DEFAULT_CHUNK_OVERLAP) {
  return astChunkFile(filePath, content, size, overlap) || chunkFileFallback(filePath, content, size, overlap);
}

module.exports = { chunkFile, languageFor, findSymbols, extractRelationships, astChunkFile };
