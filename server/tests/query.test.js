
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeQuery,
  extractCodeHints,
  buildPathPatterns,
  detectQueryIntent,
  expandCodeQuery,
  buildCrossLayerQueries,
  scoreIntentEvidence,
  rankByQueryIntent
} = require('../src/services/search/query');

test('normalizes whitespace and control characters', () => {
  assert.equal(normalizeQuery('  find\n protected\t routes  '), 'find protected routes');
});

test('extracts code identifiers', () => {
  const hints = extractCodeHints(
    'Find `RequireAuth` and AuthProvider in src/App.jsx'
  );

  assert.ok(hints.includes('RequireAuth'));
  assert.ok(hints.includes('AuthProvider'));
  assert.ok(hints.includes('src/App.jsx'));
});

test('builds escaped path patterns', () => {
  assert.deepEqual(
    buildPathPatterns(['src/App.jsx']),
    ['%src/App.jsx%']
  );
});

test('expands protected route questions', () => {
  const expanded = expandCodeQuery(
    'Where are protected frontend routes checked?'
  );

  assert.match(expanded, /RequireAuth/);
  assert.match(expanded, /useAuth/);
  assert.match(expanded, /Navigate/);
});

test('preserves unrelated queries without unnecessary expansion', () => {
  const query = 'How does the dashboard display project statistics?';

  assert.equal(expandCodeQuery(query), query);
});

test('detects frontend protected-route intent separately from backend authentication', () => {
  assert.equal(
    detectQueryIntent('Where are protected frontend routes checked before allowing access?'),
    'frontend_route_guard'
  );

  assert.equal(
    detectQueryIntent('Find the React frontend authentication route guard.'),
    'frontend_route_guard'
  );

  assert.equal(
    detectQueryIntent('Where is backend authentication middleware and JWT verification implemented?'),
    'backend_auth'
  );
});

test('expands frontend route intent with route symbols and discoverable filenames', () => {
  const expanded = expandCodeQuery(
    'Where are protected frontend routes checked before allowing access?'
  );

  for (const term of [
    'RequireAuth',
    'ProtectedRoute',
    'Navigate',
    'AuthProvider',
    'App.jsx',
    'AuthContext.jsx'
  ]) {
    assert.ok(expanded.includes(term), `expected expansion to include ${term}`);
  }

  const hints = extractCodeHints(expanded);
  assert.ok(hints.includes('App.jsx'));
  assert.ok(hints.includes('AuthContext.jsx'));

  const paths = buildPathPatterns(hints);
  assert.ok(paths.includes('%App.jsx%'));
  assert.ok(paths.includes('%AuthContext.jsx%'));
});

test('intent ranking favors frontend route evidence for frontend route questions', () => {
  const rows = [
    {
      id: 'backend',
      file_path: 'project-camp-backend/src/routes/auth.routes.js',
      symbol_name: 'router',
      content: 'authentication routes and middleware',
      rrf: 0.04
    },
    {
      id: 'app',
      file_path: 'pm-frontend/src/App.jsx',
      symbol_name: 'RequireAuth',
      content: 'function RequireAuth() { return user ? children : <Navigate />; }',
      rrf: 0.03
    },
    {
      id: 'context',
      file_path: 'pm-frontend/src/context/AuthContext.jsx',
      symbol_name: 'AuthProvider',
      content: 'AuthProvider and useAuth expose authentication state',
      rrf: 0.029
    }
  ];

  const ranked = rankByQueryIntent(rows, 'frontend_route_guard');

  assert.deepEqual(
    ranked.map(row => row.id),
    ['app', 'context', 'backend']
  );
});

test('intent ranking favors backend middleware for explicit backend authentication questions', () => {
  const rows = [
    {
      id: 'frontend',
      file_path: 'pm-frontend/src/context/AuthContext.jsx',
      symbol_name: 'AuthProvider',
      content: 'authentication state',
      rrf: 0.04
    },
    {
      id: 'backend',
      file_path: 'project-camp-backend/src/middlewares/auth.middleware.js',
      symbol_name: 'verifyJWT',
      content: 'jwt.verify token middleware authorization',
      rrf: 0.03
    }
  ];

  const ranked = rankByQueryIntent(rows, 'backend_auth');

  assert.equal(ranked[0].id, 'backend');
});

test('does not change ordering when no query intent is detected', () => {
  const rows = [
    { id: 'first', rrf: 0.02 },
    { id: 'second', rrf: 0.01 }
  ];

  assert.equal(rankByQueryIntent(rows, null), rows);
});

test('does not classify unrelated backend work as backend authentication', () => {
  const unrelatedBackendQuestions = [
    'Where is the API client configured for frontend requests to the backend?',
    'Which frontend component provides global search, and where is the backend global search operation implemented?',
    'Where does the frontend display notifications, and which backend controller retrieves notifications and marks them as read?',
    'Where is Socket.IO initialized, and where are project-scoped events emitted from the backend?'
  ];

  for (const question of unrelatedBackendQuestions) {
    assert.equal(detectQueryIntent(question), null, question);
    assert.equal(expandCodeQuery(question), normalizeQuery(question), question);
  }

  const projectCrudQuestion =
    'Where is project creation, retrieval, updating, and deletion handled in the backend?';

  assert.equal(detectQueryIntent(projectCrudQuestion), 'project_crud');
  assert.notEqual(
    expandCodeQuery(projectCrudQuestion),
    normalizeQuery(projectCrudQuestion)
  );
});

test('distinguishes frontend authentication state from frontend route protection', () => {
  assert.equal(
    detectQueryIntent('Where is the frontend authentication state managed?'),
    'frontend_auth_state'
  );

  assert.equal(
    detectQueryIntent('Where are protected frontend routes checked before allowing a user to access the application?'),
    'frontend_route_guard'
  );
});

test('detects explicit backend authentication and JWT questions', () => {
  for (const question of [
    'Where is backend authentication middleware implemented, and where is JWT verification performed?',
    'Where is the server-side authorization middleware?',
    'Find verifyJWT in the Express backend.'
  ]) {
    assert.equal(detectQueryIntent(question), 'backend_auth', question);
  }
});

test('does not misclassify protected backend API routes as frontend route guards', () => {
  assert.equal(
    detectQueryIntent('Where are protected backend API routes enforced?'),
    null
  );
});

test('detects cross-layer authentication questions', () => {
  assert.equal(
    detectQueryIntent('Trace authentication from the React frontend to backend authentication middleware and JWT verification.'),
    'cross_layer_auth'
  );
});

test('expands cross-layer authentication with frontend and backend evidence terms', () => {
  const expanded = expandCodeQuery(
    'Trace authentication from the React frontend to backend authentication middleware and JWT verification.'
  );

  for (const term of [
    'AuthContext',
    'firebase.js',
    'client.js',
    'Authorization header',
    'verifyJWT',
    'auth.middleware.js'
  ]) {
    assert.ok(expanded.includes(term), `expected expansion to include ${term}`);
  }
});

test('builds separate targeted queries for frontend and backend authentication retrieval', () => {
  const queries = buildCrossLayerQueries(
    'Trace authentication from the React frontend to backend authentication middleware.'
  );

  assert.deepEqual(queries.map(item => item.queryType), [
    'frontend_auth',
    'backend_auth'
  ]);
  assert.match(queries[0].query, /AuthContext/);
  assert.match(queries[0].query, /firebase.js/);
  assert.match(queries[1].query, /verifyJWT/);
  assert.match(queries[1].query, /auth.middleware.js/);
});

test('cross-layer ranking gives positive evidence to both frontend and backend auth files', () => {
  const frontendScore = scoreIntentEvidence({
    file_path: 'pm-frontend/src/context/AuthContext.jsx',
    symbol_name: 'AuthProvider',
    content: 'onIdTokenChanged getIdToken Authorization header'
  }, 'cross_layer_auth');

  const backendScore = scoreIntentEvidence({
    file_path: 'project-camp-backend/src/middlewares/auth.middleware.js',
    symbol_name: 'verifyJWT',
    content: 'Bearer token authorization jwt.verify middleware'
  }, 'cross_layer_auth');

  assert.ok(frontendScore > 0);
  assert.ok(backendScore > 0);
});
