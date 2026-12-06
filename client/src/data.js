// Marketing-page sample only; the app itself uses the live API.
export const repos0=[
{id:1,name:'acme/payments-api',lang:'TypeScript',branch:'main',status:'indexed',chunks:4812,files:318,updated:'2h ago'},
{id:2,name:'acme/web-app',lang:'JavaScript',branch:'develop',status:'indexing',chunks:1290,files:204,updated:'now'},
{id:3,name:'acme/ml-pipeline',lang:'Python',branch:'main',status:'indexed',chunks:3377,files:142,updated:'1d ago'},
{id:4,name:'acme/infra',lang:'Go',branch:'main',status:'failed',chunks:0,files:0,updated:'3d ago'}];
export const tree=['src/','  auth/','    session.ts','    middleware.ts','  billing/','    invoice.ts','    webhook.ts','  index.ts','package.json','README.md'];
export const activity=[['Indexed acme/payments-api','4,812 chunks','2h'],['Asked “where is token refresh handled?”','acme/web-app','5h'],['Connected acme/infra','Go · main','3d'],['Re-indexed acme/ml-pipeline','3,377 chunks','1d']];
export const chunks=[
{repo:'acme/payments-api',file:'src/auth/session.ts',lines:'42–58',score:.96,lang:'ts',code:`export async function refreshToken(session: Session) {\n  // rotate refresh token and extend expiry\n  const next = await signToken({ sub: session.userId });\n  await store.set(session.id, next, { ttl: 3600 });\n  return next;\n}`},
{repo:'acme/web-app',file:'src/hooks/useAuth.js',lines:'12–27',score:.89,lang:'js',code:`export function useAuth() {\n  const [user, setUser] = useState(null);\n  useEffect(() => onAuthChange(setUser), []);\n  return { user, isAuthed: !!user };\n}`},
{repo:'acme/ml-pipeline',file:'pipeline/train.py',lines:'88–101',score:.74,lang:'py',code:`def train(model, loader, epochs=10):\n    # run one optimisation pass per epoch\n    for epoch in range(epochs):\n        loss = step(model, loader)\n        log(epoch, loss)`}];
export const seedChats=[{id:1,title:'Token refresh flow',msgs:[]},{id:2,title:'Why is the build slow?',msgs:[]}];
export const answer=`Token refresh lives in \`src/auth/session.ts\` in **acme/payments-api**. It rotates the refresh token and extends the session TTL:\n\n\`\`\`ts\nexport async function refreshToken(session: Session) {\n  const next = await signToken({ sub: session.userId });\n  await store.set(session.id, next, { ttl: 3600 });\n  return next;\n}\n\`\`\`\n\nIt's called from \`middleware.ts\` whenever an access token is within 5 minutes of expiry.`;
