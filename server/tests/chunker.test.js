const test=require('node:test');const assert=require('node:assert/strict');
process.env.DATABASE_URL='postgresql://test:test@localhost:5432/test';
const {chunkFile}=require('../src/services/indexing/chunker');
test('chunker preserves source text and one-based line ranges',()=>{const source=Array.from({length:260},(_,i)=>`const line${i}= ${i};`).join('\n');const chunks=chunkFile('src/sample.js',source,100,10);assert.ok(chunks.length>=3);assert.equal(chunks[0].startLine,1);assert.ok(chunks[0].endLine>=90);assert.equal(chunks[0].content.split('\n').length,chunks[0].endLine-chunks[0].startLine+1);assert.ok(chunks.every(c=>c.filePath==='src/sample.js'&&c.content.trim().length>0));});
test('chunker returns no empty chunks for whitespace-only files',()=>{assert.deepEqual(chunkFile('empty.js','\n  \n'),[])});

test('chunker records language and nearby symbol metadata',()=>{
  const source=['import { db } from "./db";','','export function authenticate(req, res) {','  return db.user(req);','}','','export class AuthService {','  login() {}','}'].join('\n');
  const chunks=chunkFile('src/auth.js',source,100,5);
  const symbol = chunks.find(chunk => chunk.symbolName === 'authenticate');
  assert.ok(symbol);
  assert.equal(symbol.language,'javascript');
  assert.equal(symbol.symbolType,'function');
});

test('extracts source-grounded import relationships for JS and Python',()=>{
  const {extractRelationships}=require('../src/services/indexing/chunker');
  assert.deepEqual(extractRelationships('src/auth.js',`import x from './db';\nconst y = require('../utils');`),[
    {sourceFile:'src/auth.js',targetSpecifier:'./db',relationshipType:'imports'},
    {sourceFile:'src/auth.js',targetSpecifier:'../utils',relationshipType:'imports'}
  ]);
  assert.deepEqual(extractRelationships('app/main.py','from app.auth import login\nimport os'),[
    {sourceFile:'app/main.py',targetSpecifier:'app.auth',relationshipType:'imports'},
    {sourceFile:'app/main.py',targetSpecifier:'os',relationshipType:'imports'}
  ]);
});

test('AST parser path extracts top-level function, class and TypeScript interface symbols when parser is installed', { skip: (() => { try { require.resolve('@babel/parser'); return false; } catch { return 'AST parser dependency is not installed in this offline test environment'; } })() }, () => {
  const source = `export function sum(a: number, b: number) { return a + b; }\nexport class AuthService {\n  login() {\n    const value = true;\n    return value;\n  }\n}\nexport interface Session { id: string }`;
  const chunks = chunkFile('src/sample.ts', source, 80, 5);
  assert.ok(chunks.some(chunk => chunk.symbolName === 'sum' && chunk.symbolType === 'function'));
  assert.ok(chunks.some(chunk => chunk.symbolName === 'AuthService' && chunk.symbolType === 'class'));
  assert.ok(chunks.some(chunk => chunk.symbolName === 'AuthService.login' && chunk.symbolType === 'method'));
  assert.ok(chunks.some(chunk => chunk.symbolName === 'Session' && chunk.symbolType === 'interface'));
});

test('deduplicates repeated import specifiers', () => {
  const { extractRelationships } = require('../src/services/indexing/chunker');
  const edges = extractRelationships('src/auth.js', `import x from './db';\nexport { y } from './db';\nconst db = require('./db');`);
  assert.equal(edges.filter(edge => edge.targetSpecifier === './db').length, 1);
});

test('AST relationship extraction ignores import-looking comments when parser is installed', { skip: (() => { try { require.resolve('@babel/parser'); return false; } catch { return 'AST parser dependency is not installed in this offline test environment'; } })() }, () => {
  const { extractRelationships } = require('../src/services/indexing/chunker');
  const edges = extractRelationships('src/auth.js', `// import fake from './not-real';\nconst text = "require('./also-not-real')";\nimport real from './real';`);
  assert.deepEqual(edges.map(edge => edge.targetSpecifier), ['./real']);
});
