import {useState,useEffect} from 'react';import {Bug,BookText,GitPullRequest} from 'lucide-react';import {Md,Card} from '../components/ui';import RepoSelect,{useRepos,Err} from '../components/RepoSelect';import {api} from '../api';
const KINDS=['readme','module','api','architecture','setup'];
export default function Tools(){
  const {repos}=useRepos();const [repo,setRepo]=useState('');const [tab,setTab]=useState('debug');const [err,setErr]=useState('');const [out,setOut]=useState(null);const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');const [kind,setKind]=useState('readme');const [topic,setTopic]=useState('');const [pr,setPr]=useState('');
  useEffect(()=>{if(!repo){const r=repos.find(r=>r.chunkCount>0);if(r)setRepo(r.id)}},[repos,repo]);
  const run=async e=>{e.preventDefault();setBusy(true);setErr('');setOut(null);
    try{const r=tab==='debug'?await api('/ai/debug',{method:'POST',body:{repositoryId:repo,error}})
      :tab==='docs'?await api('/ai/docs',{method:'POST',body:{repositoryId:repo,kind,topic:topic||undefined}})
      :await api('/ai/review-pr',{method:'POST',body:{repositoryId:repo,pullNumber:+pr}});setOut(r)}catch(x){setErr(x.message)}setBusy(false)};
  const T=[['debug','Debug an error',Bug],['docs','Generate docs',BookText],['pr','Review a PR',GitPullRequest]];
  const inp="w-full rounded-lg border border-line/10 bg-bg/60 px-3 py-2 text-sm outline-none focus:border-violet";
  return <div className="mx-auto max-w-4xl space-y-5"><h1 className="text-2xl font-semibold tracking-tight">Dev tools</h1>
    <div className="flex flex-wrap items-center gap-2"><RepoSelect repos={repos} value={repo} onChange={setRepo}/>{T.map(([k,l,I])=><button key={k} onClick={()=>{setTab(k);setOut(null)}} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${tab===k?'bg-violet/15':'text-mu hover:bg-line/5'}`}><I size={15}/>{l}</button>)}</div>
    <Card className="p-4"><form onSubmit={run} className="space-y-3">
      {tab==='debug'&&<textarea required minLength={5} rows={6} value={error} onChange={e=>setError(e.target.value)} placeholder="Paste an error message or stack trace" className={inp+' font-mono'}/>}
      {tab==='docs'&&<div className="flex gap-2"><select value={kind} onChange={e=>setKind(e.target.value)} className={inp+' w-40'}>{KINDS.map(k=><option key={k}>{k}</option>)}</select><input value={topic} onChange={e=>setTopic(e.target.value)} placeholder="Topic (optional), e.g. authentication" className={inp}/></div>}
      {tab==='pr'&&<input required type="number" min={1} value={pr} onChange={e=>setPr(e.target.value)} placeholder="Pull request number" className={inp}/>}
      <button disabled={busy||!repo} className="grad rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy?'Working…':tab==='debug'?'Analyze error':tab==='docs'?'Generate docs':'Review pull request'}</button></form></Card>
    <Err m={err}/>{out&&<Card className="p-5 text-sm">{out.diffTruncated&&<p className="mb-2 text-xs text-amber-400">The diff was large, so only the first part was reviewed.</p>}<Md t={out.answer||''}/>
      {out.sources?.length>0&&<p className="mt-3 text-xs text-mu">Sources: {out.sources.map(s=>s.filePath).filter((v,i,a)=>a.indexOf(v)===i).slice(0,6).join(', ')}</p>}</Card>}</div>;
}
