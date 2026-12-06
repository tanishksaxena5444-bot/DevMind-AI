import {useState,useRef,useEffect} from 'react';import {Send,Plus,Sparkles,Square,ThumbsUp,ThumbsDown,Trash2,ShieldCheck,ShieldAlert,ExternalLink} from 'lucide-react';
import {Md} from '../components/ui';import RepoSelect,{useRepos,Err} from '../components/RepoSelect';import {api,streamAsk} from '../api';
const AUD={verified:['text-emerald-400','Citations verified'],partially_verified:['text-amber-400','Citations partly verified'],unverified:['text-rose-400','Citations unverified']};
function Sources({s}){return s?.length?<details className="mt-2 text-xs text-mu"><summary className="cursor-pointer">{s.length} sources</summary>
  {s.map((x,i)=><a key={i} href={x.url||undefined} target="_blank" rel="noreferrer" className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-line/10 px-2 py-1.5 font-mono hover:bg-line/5"><span className="truncate">{x.filePath}:L{x.startLine}-L{x.endLine}</span>{x.relationship&&<span className="text-[10px]">via import</span>}<ExternalLink size={11}/></a>)}</details>:null}
export default function Assistant(){
  const {repos}=useRepos();const [repo,setRepo]=useState('');const [convs,setConvs]=useState([]);const [cur,setCur]=useState(null);const [msgs,setMsgs]=useState([]);
  const [q,setQ]=useState('');const [busy,setBusy]=useState(false);const [err,setErr]=useState('');const [note,setNote]=useState('');const end=useRef();const ctl=useRef();
  const loadConvs=()=>api('/conversations').then(r=>setConvs(r.conversations)).catch(e=>setErr(e.message));
  useEffect(()=>{loadConvs()},[]);
  useEffect(()=>{if(!repo){const r=repos.find(r=>r.chunkCount>0);if(r)setRepo(r.id)}},[repos,repo]);
useEffect(() => {
  end.current?.scrollIntoView({ behavior: 'smooth' });
}, [msgs]);
 const pick=c=>{setCur(c.id);setRepo(c.repository_id);setMsgs(c.messages.map(m=>({...m,r:m.role})))};
  const fresh=()=>{setCur(null);setMsgs([])};
  const del=async c=>{await api('/conversations/'+c.id,{method:'DELETE'}).catch(e=>setErr(e.message));if(cur===c.id)fresh();loadConvs()};
  const rate=async(m,rating)=>{try{await api('/feedback',{method:'POST',body:{messageId:m.id,rating}});setMsgs(ms=>ms.map(x=>x.id===m.id?{...x,feedback:rating}:x))}catch(e){setErr(e.message)}};
  const send=async e=>{e.preventDefault();const text=q.trim();if(text.length<2||busy||!repo)return;setQ('');setBusy(true);setErr('');setNote('');
    const history=msgs.filter(m=>m.content).slice(-8).map(m=>({role:m.r,content:m.content.slice(0,4000)}));
    setMsgs(m=>[...m,{r:'user',content:text},{r:'assistant',content:'',sources:[]}]);
    const upd=f=>setMsgs(m=>m.map((x,i)=>i===m.length-1?{...x,...f(x)}:x));ctl.current=new AbortController();
    try{await streamAsk({repositoryId:repo,question:text,conversationId:cur||undefined,history},(ev,d)=>{
      if(ev==='meta'){setCur(d.conversationId);upd(()=>({sources:d.sources,model:d.model}))}
      if(ev==='token')upd(x=>({content:x.content+d.token}));
      if(ev==='fallback')setNote(d.reason);
      if(ev==='done')upd(()=>({id:d.messageId,content:d.answer,model:d.model,citationAudit:d.citationAudit}));
      if(ev==='error')setErr(d.message)},ctl.current.signal)}
    catch(x){if(x.name!=='AbortError')setErr(x.message)}
    setBusy(false);loadConvs()};
  const list=convs.filter(c=>!repo||c.repository_id===repo);
  return <div className="mx-auto flex h-[calc(100vh-6rem)] max-w-5xl gap-4">
    <div className="glass hidden w-60 shrink-0 flex-col gap-1 overflow-y-auto rounded-2xl p-2 md:flex"><button onClick={fresh} className="mb-1 flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-violet hover:bg-line/5"><Plus size={15}/>New chat</button>
      {list.map(c=><div key={c.id} className={`group flex items-center rounded-lg ${c.id===cur?'bg-violet/15':'hover:bg-line/5'}`}><button onClick={()=>pick(c)} className="min-w-0 flex-1 px-3 py-2 text-left text-sm"><div className="truncate">{c.title}</div><div className="truncate text-xs text-mu">{c.repository_name}</div></button>
        <button aria-label="Delete conversation" onClick={()=>del(c)} className="p-2 text-mu opacity-0 hover:text-rose-400 group-hover:opacity-100"><Trash2 size={13}/></button></div>)}</div>
    <div className="flex min-w-0 flex-1 flex-col"><div className="mb-3 flex items-center gap-2"><RepoSelect repos={repos} value={repo} onChange={v=>{setRepo(v);fresh()}}/></div><Err m={err}/>{note&&<p className="text-xs text-amber-400">{note}</p>}
      <div className="flex-1 space-y-5 overflow-y-auto pr-1">
        {!msgs.length&&<div className="grid h-full place-items-center text-center text-mu"><div><Sparkles className="mx-auto mb-3 text-violet"/>{repo?'Ask anything about the selected repository.':'Index a repository first, then ask questions about it.'}</div></div>}
        {msgs.map((m,i)=>m.r==='user'?<div key={i} className="ml-auto max-w-[80%] rounded-2xl bg-violet/20 px-4 py-2.5 text-sm">{m.content}</div>
          :<div key={i} className="max-w-[92%] text-sm">{m.content?<Md t={m.content}/>:<span className="flex gap-1">{[0,1,2].map(d=><i key={d} className="h-2 w-2 animate-bounce rounded-full bg-violet" style={{animationDelay:d*.15+'s'}}/>)}</span>}
            <Sources s={m.sources}/>
            {m.id&&<div className="mt-2 flex items-center gap-3 text-xs text-mu">
              {m.citationAudit&&AUD[m.citationAudit.status]&&<span className={`flex items-center gap-1 ${AUD[m.citationAudit.status][0]}`}>{m.citationAudit.status==='verified'?<ShieldCheck size={13}/>:<ShieldAlert size={13}/>}{AUD[m.citationAudit.status][1]} ({m.citationAudit.verifiedCount}/{m.citationAudit.citationCount})</span>}
              {m.model&&m.model!=='none'&&<span>{m.model}</span>}
              <button aria-label="Helpful" onClick={()=>rate(m,1)} className={m.feedback===1?'text-emerald-400':'hover:text-tx'}><ThumbsUp size={14}/></button>
              <button aria-label="Not helpful" onClick={()=>rate(m,-1)} className={m.feedback===-1?'text-rose-400':'hover:text-tx'}><ThumbsDown size={14}/></button></div>}</div>)}<div ref={end}/></div>
      <form onSubmit={send} className="glass mt-3 flex items-center gap-2 rounded-2xl p-2"><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Ask about your code…" className="min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"/>
        {busy?<button type="button" aria-label="Stop" onClick={()=>ctl.current?.abort()} className="rounded-xl border border-line/10 p-2.5"><Square size={16}/></button>:<button disabled={!repo} aria-label="Send" className="grad rounded-xl p-2.5 text-white disabled:opacity-50"><Send size={16}/></button>}</form></div></div>;
}
