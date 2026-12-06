import {Link} from 'react-router-dom';import {useEffect,useState} from 'react';import {Database,Boxes,Activity,Plus,SearchCode,MessageSquareCode} from 'lucide-react';
import {Card,Status} from '../components/ui';import {useRepos,Err} from '../components/RepoSelect';import {api} from '../api';
export default function Dashboard(){
  const {repos,loading,error}=useRepos();const [convs,setC]=useState([]);
  useEffect(()=>{api('/conversations').then(r=>setC(r.conversations)).catch(()=>{})},[]);
  const chunks=repos.reduce((n,r)=>n+r.chunkCount,0),ready=repos.filter(r=>r.indexingStatus==='ready').length;
  const act=[...repos.filter(r=>r.lastIndexedAt).map(r=>({t:'Indexed '+r.name,s:r.chunkCount.toLocaleString()+' chunks',d:r.lastIndexedAt})),...convs.map(c=>({t:'Asked: '+c.title,s:c.repository_name,d:c.updated_at}))].sort((a,b)=>new Date(b.d)-new Date(a.d)).slice(0,6);
  const stats=[['Repositories',repos.length,Database],['Code chunks',chunks.toLocaleString(),Boxes],['Ready to query',`${ready} of ${repos.length}`,Activity]];
  return <div className="mx-auto max-w-5xl space-y-6"><h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1><Err m={error}/>
    <div className="grid gap-4 sm:grid-cols-3">{stats.map(([l,v,I])=><Card key={l} className="p-5"><I size={18} className="text-violet"/><div className="mt-3 text-3xl font-semibold">{loading?'…':v}</div><div className="text-sm text-mu">{l}</div></Card>)}</div>
    <div className="flex flex-wrap gap-3">{[['/app/repos','Connect repository',Plus],['/app/search','Search code',SearchCode],['/app/assistant','Ask the assistant',MessageSquareCode]].map(([to,l,I])=><Link key={to} to={to} className="glass flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm hover:border-violet/50"><I size={16}/>{l}</Link>)}</div>
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="p-5 lg:col-span-3"><h2 className="mb-3 font-medium">Repositories</h2>{!repos.length&&!loading&&<p className="text-sm text-mu">Nothing connected yet. Connect a GitHub repository to start indexing.</p>}
        {repos.map(r=><div key={r.id} className="flex items-center justify-between border-t border-line/10 py-3 text-sm"><div><div className="font-mono">{r.name}</div><div className="text-xs text-mu">{r.chunkCount.toLocaleString()} chunks · {r.indexedFiles}/{r.totalFiles} files{r.failedFiles?` · ${r.failedFiles} failed`:''}</div></div><Status v={r.indexingStatus}/></div>)}</Card>
      <Card className="p-5 lg:col-span-2"><h2 className="mb-3 font-medium">Recent activity</h2>{!act.length&&<p className="text-sm text-mu">Activity appears after your first index or question.</p>}
        {act.map((a,i)=><div key={i} className="border-t border-line/10 py-3 text-sm"><div className="truncate">{a.t}</div><div className="text-xs text-mu">{a.s} · {new Date(a.d).toLocaleDateString()}</div></div>)}</Card></div></div>;
}
