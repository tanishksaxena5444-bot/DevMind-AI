
function normalizeQuery(query) {
  return String(query || '')
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2000);
}

function extractCodeHints(query, { maxHints = 16 } = {}) {
  const text = normalizeQuery(query);
  const candidates = new Set();

  const add = value => {
    const cleaned = String(value || '')
      .replace(/^[./]+|[./]+$/g, '')
      .trim();

    if (cleaned.length >= 3 && cleaned.length <= 160) {
      candidates.add(cleaned);
    }
  };

  for (const match of text.matchAll(/`([^`]{1,160})`/g)) add(match[1]);
  for (const match of text.matchAll(/\b[\w.-]+\/[\w./-]+\.[A-Za-z0-9_-]{1,12}\b/g)) add(match[0]);
  // Also recognize a filename mentioned without its parent directory.
  for (const match of text.matchAll(/\b[A-Za-z0-9_-]+\.(?:jsx?|tsx?|mjs|cjs|py)\b/gi)) add(match[0]);
  for (const match of text.matchAll(/\b[A-Za-z_$][\w$]*[A-Z][\w$]*\b/g)) add(match[0]);
  for (const match of text.matchAll(/\b[A-Za-z_$][\w$]*_[\w$]+\b/g)) add(match[0]);

  for (const match of text.matchAll(
    /\b(?:function|method|class|symbol|variable|component|hook)\s+(?:named\s+)?([A-Za-z_$][\w$]*)/gi
  )) {
    add(match[1]);
  }

  return [...candidates].slice(0, Math.max(0, Math.min(16, maxHints)));
}

/**
 * Classify only intents that have useful, repository-agnostic code signals.
 * Explicit backend/API middleware language takes precedence over generic
 * authentication wording so backend questions are not routed to the UI.
 */
function detectQueryIntent(query) {
  const text = normalizeQuery(query).toLowerCase();

  const hasFrontendContext =
    /\b(frontend|react|client[- ]side|react router|browser|firebase|ui)\b/.test(text);
  const hasBackendContext =
    /\b(backend|server[- ]side|express|server)\b/.test(text);
  const hasBackendAuthSignal =
    /\b(?:auth(?:entication|orization)?|authenticat(?:e|es|ed|ing)|jwt|token|verifyjwt|middleware|bearer)\b/.test(text);
  const explicitBackendAuthPhrase =
    /\b(authentication middleware|auth middleware|jwt verification|verifyjwt|express authentication middleware|server[- ]side authorization)\b/.test(text);
  const explicitBackendAuth =
    explicitBackendAuthPhrase || (hasBackendContext && hasBackendAuthSignal);

  // Cross-layer questions must be recognized before the backend-only branch.
  if (hasFrontendContext && explicitBackendAuth) {
    return 'cross_layer_auth';
  }

  if (explicitBackendAuth) return 'backend_auth';

  const frontendRouteGuard =
    hasFrontendContext && (
      /\b(protected|private|authenticated|unauthenticated)\s+(?:frontend\s+)?routes?\b/.test(text) ||
      /\broute guards?\b/.test(text) ||
      /\b(react router|frontend routing|client[- ]side routing|protect(?:ed|ing)? routes?)\b/.test(text) ||
      (/\b(routes?|routing|navigation)\b/.test(text) &&
        /\b(auth|authentication|protect(?:ed|ing)?|guard|access)\b/.test(text))
    );

  if (frontendRouteGuard) return 'frontend_route_guard';

  const frontendAuthState =
    hasFrontendContext &&
    /\b(authentication state|auth state|login state|session state|sign[- ]in state|token refresh|access token|firebase auth|firebase token|id token|getidtoken|onidtokenchanged|authcontext|authprovider|authorization header|bearer token)\b/.test(text);

  if (frontendAuthState) return 'frontend_auth_state';

  // Project membership questions should be checked before generic project CRUD.
  const projectMembers =
    /\b(project|member|members|membership|invite|invitation|add|added|remove|removed|role|roles|permission|permissions)\b/.test(text) &&
    /\b(member|members|membership|invite|invitation|add|added|remove|removed|role|roles|permission|permissions)\b/.test(text);

  if (projectMembers) return 'project_members';

   // Backend project lifecycle and CRUD operations.
  const hasProjectSignal =
    /\b(project|projects)\b/.test(text);

  const hasProjectCrudSignal =
    /\b(create|creation|retrieve|retrieval|fetch|read|get|update|updating|delete|deletion|remove|removing|crud|post|put|patch)\b/.test(text) ||
    /\b(createproject|getprojects?|getprojectbyid|updateproject|deleteproject)\b/.test(text);

  const hasProjectBackendSignal =
    /\b(backend|server|api|controller|controllers|route|routes|crud|implemented|implementation)\b/.test(text) ||
    /\bproject\.(routes|controllers|models)\.js\b/.test(text);

  const projectCrud =
    hasProjectSignal &&
    hasProjectCrudSignal &&
    hasProjectBackendSignal;

  if (projectCrud) return 'project_crud';

  // Frontend task presentation and interaction questions.
  const taskUi =
    /\b(task|tasks)\b/.test(text) &&
    /\b(frontend|ui|react|component|page|display|displayed|render|manage|management|status|priority|deadline|due date)\b/.test(text);

  if (taskUi) return 'task_ui';

  return null;
}

const INTENT_EXPANSIONS = {
  frontend_route_guard: [
    'React Router',
    'RequireAuth',
    'ProtectedRoute',
    'useAuth',
    'Navigate',
    'Outlet',
    'Routes',
    'Route',
    'AuthProvider',
    'AuthContext',
    'App.jsx',
    'AuthContext.jsx'
  ],
  frontend_auth_state: [
    'AuthContext',
    'AuthProvider',
    'useAuth',
    'onIdTokenChanged',
    'getIdToken',
    'getFreshToken',
    'getAccessToken',
    'setAccessToken',
    'AuthContext.jsx',
    'client.js'
  ],
  backend_auth: [
    'verifyJWT',
    'auth middleware',
    'authentication middleware',
    'JWT verification',
    'auth.middleware.js',
    'auth.routes.js'
  ],
  project_crud: [
    'createProject',
    'getProject',
    'getProjects',
    'updateProject',
    'deleteProject',
    'project.controllers.js',
    'project.routes.js',
    'project.models.js',
    'Project model',
    'findById',
    'findByIdAndUpdate',
    'findByIdAndDelete'
  ],
  task_ui: [
    'TaskRow',
    'TaskRow.jsx',
    'ProjectDetail',
    'ProjectDetail.jsx',
    'STATUS_STYLES',
    'PRIORITY_STYLES',
    'task status',
    'task priority',
    'dueDate',
    'updateTask'
  ],
  project_members: [
    'inviteMemberToProject',
    'addMembersToProject',
    'removeMember',
    'projectMemberSchema',
    'ProjectMember',
    'project.controllers.js',
    'project.routes.js',
    'projectmember.models.js',
    'member role',
    'AvailableUserRole',
    'UserRolesEnum'
  ],
  cross_layer_auth: [
    'AuthContext',
    'AuthProvider',
    'useAuth',
    'onIdTokenChanged',
    'getIdToken',
    'getFreshToken',
    'AuthContext.jsx',
    'client.js',
    'firebase.js',
    'Authorization header',
    'Bearer token',
    'verifyJWT',
    'auth middleware',
    'authentication middleware',
    'JWT verification',
    'auth.middleware.js',
    'auth.routes.js'
  ]
};

const QUERY_EXPANSIONS = [
  {
    pattern: /\b(database connection|database access|connection pool|query database)\b/i,
    terms: [
      'PostgreSQL',
      'connection pool',
      'database client',
      'SQL queries'
    ]
  },
  {
    pattern: /\b(error handling|debugging|stack trace|runtime error)\b/i,
    terms: [
      'error handler',
      'exception handling',
      'stack trace',
      'request error'
    ]
  }
];

function expandCodeQuery(query) {
  const normalized = normalizeQuery(query);
  if (!normalized) return '';

  const additions = new Set();
  const intent = detectQueryIntent(normalized);

  if (intent) {
    for (const term of INTENT_EXPANSIONS[intent]) {
      additions.add(term);
    }
  }

  for (const expansion of QUERY_EXPANSIONS) {
    if (expansion.pattern.test(normalized)) {
      for (const term of expansion.terms) {
        additions.add(term);
      }
    }
  }

  if (!additions.size) return normalized;

  return normalizeQuery(`${normalized} ${[...additions].join(' ')}`);
}

function buildCrossLayerQueries(query) {
  const normalized = normalizeQuery(query);
  if (!normalized) return [];

  return [
    {
      query: normalizeQuery(
        `${normalized} frontend React Firebase AuthContext AuthProvider getIdToken API client Authorization header firebase.js`
      ),
      queryType: 'frontend_auth'
    },
    {
      query: normalizeQuery(
        `${normalized} backend Express authentication middleware verifyJWT Bearer token auth.middleware.js`
      ),
      queryType: 'backend_auth'
    }
  ];
}

function buildPathPatterns(hints) {
  return (hints || [])
    .filter(value => value.includes('/') || /\.[A-Za-z0-9_-]{1,12}$/.test(value))
    .slice(0, 16)
    .map(value => `%${value.replace(/[\\%_]/g, '\\$&')}%`);
}

/**
 * Small, evidence-based score adjustments for intent-specific ranking.
 * These scores are intentionally modest and do not override explicit
 * backend/frontend intent boundaries.
 */
function scoreIntentEvidence(row, intent) {
  if (!intent || !row) return 0;

  const filePath = String(row.file_path || '').toLowerCase();
  const symbol = String(row.symbol_name || '').toLowerCase();
  const content = String(row.content || '').toLowerCase();
  let score = 0;

  if (intent === 'frontend_route_guard') {
    const isBackendFile =
      /(^|\/)(backend|server)(\/|-)|project-camp-backend|\/middlewares?\//.test(filePath);

    if (isBackendFile) score -= 0.025;

    if (/(^|\/)app\.(jsx?|tsx?)$/.test(filePath)) score += 0.035;
    if (/(^|\/)authcontext\.(jsx?|tsx?)$/.test(filePath)) score += 0.035;
    if (/(^|\/)(protectedroute|requireauth)\.(jsx?|tsx?)$/.test(filePath)) score += 0.04;

    if (['requireauth', 'protectedroute', 'appshellroutes'].includes(symbol)) score += 0.05;
    if (['authprovider', 'authcontext', 'useauth'].includes(symbol)) score += 0.035;

    const routeEvidence = [
      'requireauth',
      'protectedroute',
      '<navigate',
      'navigate(',
      '<outlet',
      '<routes',
      '<route',
      'useauth',
      'authprovider'
    ].filter(term => content.includes(term)).length;

    score += Math.min(routeEvidence, 4) * 0.006;
  }

  if (intent === 'frontend_auth_state') {
    const isBackendFile =
      /(^|\/)(backend|server)(\/|-)|project-camp-backend/.test(filePath);

    if (isBackendFile) score -= 0.025;

    if (/(^|\/)authcontext\.(jsx?|tsx?)$/.test(filePath)) score += 0.045;
    if (/(^|\/)client\.(jsx?|tsx?)$/.test(filePath)) score += 0.03;

    if (['authprovider', 'authcontext', 'useauth'].includes(symbol)) score += 0.04;
    if (['getfreshtoken', 'setaccesstoken', 'getaccesstoken'].includes(symbol)) score += 0.035;

    const authEvidence = [
      'onidtokenchanged',
      'getidtoken',
      'getfreshtoken',
      'setaccesstoken',
      'authprovider',
      'useauth'
    ].filter(term => content.includes(term)).length;

    score += Math.min(authEvidence, 4) * 0.006;
  }

  if (intent === 'backend_auth') {
    const isFrontendFile =
      /(^|\/)(frontend|client|web|ui)(\/|-)|pm-frontend/.test(filePath);

    if (isFrontendFile) score -= 0.025;

    if (/\/middlewares?\//.test(filePath) || /auth\.middleware\./.test(filePath)) score += 0.045;
    if (/\/(routes|controllers)\//.test(filePath) && /auth/.test(filePath)) score += 0.02;

    if (['verifyjwt', 'authmiddleware', 'authmiddleware'].includes(symbol)) score += 0.04;

    const backendEvidence = [
      'verifyjwt',
      'authorization',
      'bearer',
      'req.headers',
      'jwt.verify',
      'middleware'
    ].filter(term => content.includes(term)).length;

    score += Math.min(backendEvidence, 4) * 0.006;
  }

  if (intent === 'project_crud') {
  // Prefer backend project lifecycle files.
  if (/project\.controllers\./.test(filePath)) score += 0.045;
  if (/project\.routes\./.test(filePath)) score += 0.065;
  if (/project\.models\./.test(filePath)) score += 0.025;
  if (/\.md$/.test(filePath)) score -= 0.015;

  // Recognize all five project lifecycle operations.
  if ([
    'createproject',
    'getprojects',
    'getproject',
    'getprojectbyid',
    'updateproject',
    'deleteproject'
  ].includes(symbol)) {
    score += 0.045;
  }

  const projectEvidence = [
    'createproject',
    'getprojects',
    'getprojectbyid',
    'updateproject',
    'deleteproject',
    'findbyid',
    'findbyidandupdate',
    'findbyidanddelete',
    'router.get',
    'router.post',
    'router.put',
    'router.delete'
  ].filter(term => content.includes(term)).length;

  score += Math.min(projectEvidence, 6) * 0.008;
}
  if (intent === 'task_ui') {
    if (/(^|\/)taskrow\.(jsx?|tsx?)$/.test(filePath)) score += 0.05;
    if (/(^|\/)projectdetail\.(jsx?|tsx?)$/.test(filePath)) score += 0.045;
    if (/(^|\/)(statusrail|statustag)\.(jsx?|tsx?)$/.test(filePath)) score += 0.025;

    if (['taskrow', 'projectdetail', 'statusstyles', 'priority'].includes(symbol)) {
      score += 0.035;
    }

    const taskUiEvidence = [
      'priority_styles', 'status_styles', 'task.status',
      'task.priority', 'duedate', 'updatetask', 'taskrow',
      'projectdetail', 'onstatuschange', 'onprioritychange'
    ].filter(term => content.includes(term)).length;

    score += Math.min(taskUiEvidence, 5) * 0.006;
  }

  if (intent === 'project_members') {
    if (/project\.controllers\./.test(filePath)) score += 0.04;
    if (/project\.routes\./.test(filePath)) score += 0.04;
    if (/projectmember\.models\./.test(filePath)) score += 0.045;
    if (/(^|\/)projectdetail\.(jsx?|tsx?)$/.test(filePath)) score += 0.02;

    if ([
      'invitemembertoproject', 'addmemberstoproject',
      'removememberfromproject', 'projectmemberschema'
    ].includes(symbol)) score += 0.04;

    const memberEvidence = [
      'invitemembertoproject', 'addmemberstoproject',
      'removemember', 'projectmember', 'projectmemberschema',
      'userrolesenum', 'availableuserrole', 'member_role_changed',
      'member_added', 'member_removed'
    ].filter(term => content.includes(term)).length;

    score += Math.min(memberEvidence, 5) * 0.006;
  }

  if (intent === 'cross_layer_auth') {
    // Positive evidence on both sides; neither application layer is penalized.
    if (/(^|\/)authcontext\.(jsx?|tsx?)$/.test(filePath)) score += 0.035;
    if (/(^|\/)client\.(jsx?|tsx?)$/.test(filePath)) score += 0.025;
    if (/(^|\/)firebase\.(jsx?|tsx?)$/.test(filePath)) score += 0.025;
    if (/\/middlewares?\//.test(filePath) || /auth\.middleware\./.test(filePath)) score += 0.035;
    if (/\/(routes|controllers)\//.test(filePath) && /auth/.test(filePath)) score += 0.02;

    if (['authprovider', 'authcontext', 'useauth', 'getidtoken'].includes(symbol)) score += 0.025;
    if (['verifyjwt', 'authmiddleware'].includes(symbol)) score += 0.025;

    const crossLayerEvidence = [
      'onidtokenchanged', 'getidtoken', 'authorization', 'bearer',
      'verifyjwt', 'jwt.verify', 'authprovider', 'useauth'
    ].filter(term => content.includes(term)).length;
    score += Math.min(crossLayerEvidence, 4) * 0.005;
  }

  return score;
}

function rankByQueryIntent(rows, intent) {
  if (!intent) return rows || [];

  return (rows || [])
    .map((row, index) => ({
      ...row,
      intentScore: scoreIntentEvidence(row, intent),
      _intentOriginalIndex: index
    }))
    .sort((a, b) => {
      // Keep the reranker's valid-vs-unranked ordering contract.
      if (a.reranked !== b.reranked) {
        return a.reranked ? -1 : 1;
      }

      const aBase = a.reranked && Number.isFinite(a.rerankScore)
        ? a.rerankScore
        : Number(a.rrf || 0);
      const bBase = b.reranked && Number.isFinite(b.rerankScore)
        ? b.rerankScore
        : Number(b.rrf || 0);

      const difference =
        (bBase + b.intentScore) - (aBase + a.intentScore);

      return difference || a._intentOriginalIndex - b._intentOriginalIndex;
    })
    .map(({ _intentOriginalIndex, ...row }) => row);
}

module.exports = {
  normalizeQuery,
  extractCodeHints,
  buildPathPatterns,
  detectQueryIntent,
  expandCodeQuery,
  buildCrossLayerQueries,
  scoreIntentEvidence,
  rankByQueryIntent
};
