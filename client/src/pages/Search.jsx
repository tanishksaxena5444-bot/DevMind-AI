import {useState,useEffect} from 'react';import {SearchCode,FileCode,Link2} from 'lucide-react';import {Card,Code} from '../components/ui';import RepoSelect,{useRepos,Err} from '../components/RepoSelect';import {api} from '../api';
export default function Search(){
  const {repos}=useRepos();const [repo,setRepo]=useState('');const [q,setQ]=useState('');const [limit,setLimit]=useState(10);const [res,setRes]=useState(null);const [busy,setBusy]=useState(false);const [err,setErr]=useState('');
  useEffect(()=>{if(!repo){const r=repos.find(r=>r.chunkCount>0);if(r)setRepo(r.id)}},[repos,repo]);
  const run=async e=>{e.preventDefault();setBusy(true);setErr('');try{setRes((await api('/search',{method:'POST',body:{repositoryId:repo,query:q.trim(),limit:+limit}})).results)}catch(x){setErr(x.message)}setBusy(false)};
  return <div className="mx-auto max-w-4xl space-y-6"><h1 className="text-2xl font-semibold tracking-tight">Code search</h1>
    <form onSubmit={run} className="space-y-2"><div className="glass flex items-center gap-2 rounded-2xl p-2"><SearchCode size={18} className="ml-2 text-violet"/>
      <input required minLength={2} value={q} onChange={e=>setQ(e.target.value)} placeholder="Describe what you're looking for, e.g. “retry failed payments”" className="min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"/>
      <button disabled={busy||!repo} className="grad rounded-xl px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy?'Searching…':'Search'}</button></div>
      <div className="flex gap-2"><RepoSelect repos={repos} value={repo} onChange={setRepo}/><select value={limit} onChange={e=>setLimit(e.target.value)} className="rounded-lg border border-line/10 bg-panel px-3 py-2 text-sm">{[5,10,20].map(n=><option key={n} value={n}>{n} results</option>)}</select></div></form>
    <Err m={err}/>{res===null&&!busy&&<p className="text-mu">Search by meaning across the selected repository.</p>}{res?.length===0&&<p className="text-mu">No matches. Try a function, file or feature name.</p>}
    {res?.map((c,i)=>{const pct=Math.min(100,Math.round(c.similarity*100));return <Card key={i} className="p-4"><div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="flex min-w-0 items-center gap-2"><FileCode size={15} className="shrink-0 text-violet"/><span className="truncate font-mono">{c.filePath}</span><span className="text-xs text-mu">lines {c.startLine}–{c.endLine}</span></span>
      <span className="flex items-center gap-2 text-xs text-mu"><span className="h-1.5 w-20 overflow-hidden rounded bg-line/10"><i className="grad block h-full" style={{width:pct+'%'}}/></span>{pct}%</span></div>
      <div className="mt-1 flex flex-wrap gap-2 text-xs text-mu">{c.symbolName&&<span className="rounded bg-violet/15 px-1.5 py-0.5 text-violet">{c.symbolType} {c.symbolName}</span>}{c.retrievalSources.map(s=><span key={s} className="rounded bg-line/10 px-1.5 py-0.5">{s}</span>)}{c.relatedFrom&&<span className="flex items-center gap-1"><Link2 size={11}/>imported by {c.relatedFrom}</span>}</div>
      <Code code={c.content} lang={c.language} file={c.language}/></Card>})}</div>;
}
