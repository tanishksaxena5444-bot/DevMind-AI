import {useState,useEffect} from 'react';import {motion,AnimatePresence} from 'framer-motion';import {RefreshCw,Plus,X,FileCode,Trash2,Ban,RotateCcw,ExternalLink} from 'lucide-react';
import {Card,Status,Code} from '../components/ui';import {useRepos,Err} from '../components/RepoSelect';import {api} from '../api';
const lang=p=>p.split('.').pop();
function Detail({repo,onClose,reload}){
  const [tab,setTab]=useState('files');const [d,setD]=useState({});const [src,setSrc]=useState(null);const [err,setErr]=useState('');
  const load=async()=>{try{const p=`/repositories/${repo.id}`;setD({files:(await api(p+'/files')).files,jobs:(await api(p+'/jobs')).jobs,arch:await api(p+'/architecture')})}catch(e){setErr(e.message)}};
  useEffect(()=>{load()},[repo.indexingStatus]);
  const open=async f=>{setErr('');try{setSrc((await api(`/repositories/${repo.id}/source?path=${encodeURIComponent(f)}`)).file)}catch(e){setErr(e.message)}};
  const job=async(j,a)=>{try{await api(`/indexing-jobs/${j.id}/${a}`,{method:'POST'});await load();reload()}catch(e){setErr(e.message)}};
  const hubs=Object.entries((d.arch?.edges||[]).reduce((m,e)=>(m[e.targetSpecifier]=(m[e.targetSpecifier]||0)+1,m),{})).sort((a,b)=>b[1]-a[1]).slice(0,12);
  return <motion.aside initial={{x:480}} animate={{x:0}} exit={{x:480}} transition={{type:'spring',damping:30,stiffness:300}} className="glass fixed inset-y-0 right-0 z-30 w-full max-w-xl overflow-y-auto p-5">
    <div className="flex justify-between"><h2 className="font-mono text-sm">{repo.name}</h2><button aria-label="Close" onClick={onClose}><X size={18}/></button></div>
    <div className="my-3 flex gap-1 text-sm">{['files','jobs','architecture'].map(t=><button key={t} onClick={()=>{setTab(t);setSrc(null)}} className={`rounded-lg px-3 py-1.5 capitalize ${tab===t?'bg-violet/15':'text-mu'}`}>{t}</button>)}</div><Err m={err}/>
    {tab==='files'&&!src&&<ul className="font-mono text-[13px]">{(d.files||[]).map(f=><li key={f.filePath}><button onClick={()=>open(f.filePath)} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-line/5"><FileCode size={14} className="text-mu"/><span className="flex-1 truncate">{f.filePath}</span>{f.isStale&&<span className="text-xs text-amber-400">stale</span>}<span className="text-xs text-mu">{f.chunkCount}</span></button></li>)}</ul>}
    {tab==='files'&&src&&<div><button onClick={()=>setSrc(null)} className="text-xs text-violet">← All files</button><Code file={`${src.path} @ ${src.branch}`} lang={lang(src.path)} code={src.content}/></div>}
    {tab==='jobs'&&(d.jobs||[]).map(j=><div key={j.id} className="mb-3 rounded-xl border border-line/10 p-3 text-sm"><div className="flex items-center justify-between"><Status v={j.status}/><span className="text-xs text-mu">attempt {j.attempts}/{j.maxAttempts}</span></div>
      {j.progress&&<><div className="mt-2 h-1.5 overflow-hidden rounded bg-line/10"><i className="grad block h-full" style={{width:(j.progress.percent||0)+'%'}}/></div><p className="mt-1 text-xs text-mu">{j.progress.processed}/{j.progress.discovered} files · {j.progress.chunks} chunks · {j.progress.failed} failed · {j.progress.skipped} skipped</p></>}
      {j.error&&<p className="mt-1 text-xs text-rose-400">{j.error}</p>}
      <div className="mt-2 flex gap-2">{['queued','running'].includes(j.status)&&<button onClick={()=>job(j,'cancel')} className="flex items-center gap-1 text-xs text-mu hover:text-tx"><Ban size={12}/>Cancel</button>}{['failed','cancelled'].includes(j.status)&&<button onClick={()=>job(j,'retry')} className="flex items-center gap-1 text-xs text-violet"><RotateCcw size={12}/>Retry</button>}</div></div>)}
    {tab==='architecture'&&<div className="text-sm"><p className="mb-3 text-mu">{d.arch?.count||0} import relationships. Most-imported modules:</p>{hubs.map(([k,n])=><div key={k} className="flex justify-between border-t border-line/10 py-1.5 font-mono text-[13px]"><span className="truncate">{k}</span><span className="text-mu">{n}</span></div>)}</div>}
  </motion.aside>;
}
export default function Repos(){
  const {repos,loading,error,reload}=useRepos();const [url,setUrl]=useState('');const [open,setOpen]=useState(null);const [err,setErr]=useState('');const [busy,setBusy]=useState(false);const [msg,setMsg]=useState('');
  const act=async(fn)=>{setErr('');setMsg('');try{const r=await fn();if(r?.message)setMsg(r.message);await reload()}catch(e){setErr(e.message)}};
  const add=async e=>{e.preventDefault();setBusy(true);await act(()=>api('/repositories/connect',{method:'POST',body:{repositoryUrl:url.trim().startsWith('http')?url.trim():'https://github.com/'+url.trim()}}).then(r=>(setUrl(''),r)));setBusy(false)};
  const del=r=>confirm(`Delete ${r.name} and all indexed data?`)&&act(async()=>{await api('/repositories/'+r.id,{method:'DELETE'});if(open?.id===r.id)setOpen(null)});
  const live=open&&repos.find(r=>r.id===open.id)||open;
  return <div className="mx-auto max-w-5xl space-y-6"><h1 className="text-2xl font-semibold tracking-tight">Repositories</h1>
    <form onSubmit={add} className="glass flex gap-2 rounded-xl p-2"><input required value={url} onChange={e=>setUrl(e.target.value)} placeholder="owner/repo or GitHub URL" className="min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"/>
      <button disabled={busy} className="grad flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60"><Plus size={15}/>{busy?'Connecting…':'Connect'}</button></form>
    <Err m={err||error}/>{msg&&<p className="text-sm text-emerald-400">{msg}</p>}
    {!repos.length&&!loading&&<p className="text-mu">No repositories yet. Paste a GitHub repository above to start indexing.</p>}
    <div className="grid gap-4 md:grid-cols-2">{repos.map(r=>{const busyR=['queued','indexing'].includes(r.indexingStatus);return <Card key={r.id} className="p-5">
      <div className="flex items-start justify-between gap-2"><button onClick={()=>setOpen(r)} className="truncate text-left font-mono text-sm hover:text-violet">{r.name}</button><Status v={r.indexingStatus}/></div>
      {r.description&&<p className="mt-1 line-clamp-2 text-xs text-mu">{r.description}</p>}
      <div className="mt-3 flex flex-wrap gap-x-4 text-xs text-mu"><span>{r.chunkCount.toLocaleString()} chunks</span><span>{r.indexedFiles}/{r.totalFiles} files</span>{r.indexingDurationMs>0&&<span>{(r.indexingDurationMs/1000).toFixed(0)}s</span>}{r.lastIndexedAt&&<span>{new Date(r.lastIndexedAt).toLocaleDateString()}</span>}</div>
      {r.indexingError&&<p className="mt-2 text-xs text-rose-400">{r.indexingError}</p>}
      <div className="mt-4 flex items-center gap-2"><button disabled={busyR} onClick={()=>act(()=>api(`/repositories/${r.id}/reindex`,{method:'POST'}))} className="flex items-center gap-1.5 rounded-lg border border-line/10 px-3 py-1.5 text-xs hover:bg-line/5 disabled:opacity-50"><RefreshCw size={13} className={busyR?'animate-spin':''}/>Re-index</button>
        <a href={r.githubUrl} target="_blank" rel="noreferrer" aria-label="Open on GitHub" className="p-1.5 text-mu hover:text-tx"><ExternalLink size={14}/></a>
        <button aria-label="Delete" onClick={()=>del(r)} className="ml-auto p-1.5 text-mu hover:text-rose-400"><Trash2 size={14}/></button></div></Card>})}</div>
    <AnimatePresence>{live&&<Detail key={live.id} repo={live} onClose={()=>setOpen(null)} reload={reload}/>}</AnimatePresence></div>;
}
