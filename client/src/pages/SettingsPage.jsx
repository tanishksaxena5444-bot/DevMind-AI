import {useState,useEffect} from 'react';import {Github,CheckCircle2,XCircle} from 'lucide-react';import {Card} from '../components/ui';import {Err} from '../components/RepoSelect';import {useAuth} from '../context/Auth';import {toggleTheme} from '../components/Layout';import {api} from '../api';
export default function SettingsPage(){
  const {user,logout}=useAuth();const [me,setMe]=useState(null);const [m,setM]=useState(null);const [prefs,setP]=useState(null);const [test,setT]=useState(null);const [err,setErr]=useState('');const [saved,setS]=useState('');const [busy,setB]=useState(false);
  useEffect(()=>{api('/auth/me').then(r=>setMe(r.user)).catch(()=>{});api('/ai/models').then(r=>{setM(r.models);setP(r.preferences)}).catch(e=>setErr(e.message))},[]);
  const save=async p=>{setP(p);setErr('');try{await api('/ai/models/preferences',{method:'PUT',body:{generationProvider:p.generationProvider,fallbackEnabled:p.fallbackEnabled}});setS('Saved');setTimeout(()=>setS(''),1500)}catch(e){setErr(e.message)}};
  const runTest=async()=>{setB(true);setErr('');try{setT(await api('/ai/models/test',{method:'POST'}))}catch(e){setErr(e.message)}setB(false)};
  const row="flex items-center justify-between gap-3";
  return <div className="mx-auto max-w-2xl space-y-5"><h1 className="text-2xl font-semibold tracking-tight">Settings</h1><Err m={err}/>
    <Card className="space-y-2 p-5 text-sm"><h2 className="font-medium">Account</h2><div className={row}><span className="text-mu">Name</span>{user.displayName||me?.name||'—'}</div><div className={row}><span className="text-mu">Email</span>{user.email}</div>
      {me&&<div className={row}><span className="text-mu">Email verified</span>{me.emailVerified?<CheckCircle2 size={16} className="text-emerald-400"/>:<span className="text-amber-400">Not verified. Verify to use the API.</span>}</div>}
      <button onClick={logout} className="mt-2 rounded-lg border border-rose-500/40 px-4 py-2 text-rose-400">Sign out</button></Card>
    <Card className={row+' p-5'}><div><h2 className="font-medium">Theme</h2><p className="text-sm text-mu">Switch between dark and light.</p></div><button onClick={toggleTheme} className="rounded-lg border border-line/10 px-4 py-2 text-sm hover:bg-line/5">Toggle theme</button></Card>
    <Card className="space-y-3 p-5 text-sm"><h2 className="font-medium">AI models</h2>
      {prefs&&<><div className={row}><label htmlFor="prov">Answer provider</label><select id="prov" value={prefs.generationProvider} onChange={e=>save({...prefs,generationProvider:e.target.value})} className="rounded-lg border border-line/10 bg-panel px-3 py-2">
        <option value="gemini">Gemini{m?.gemini.configured?'':' (not configured)'}</option><option value="ollama">Ollama (local)</option></select></div>
      <label className={row}><span>Fall back to the other provider if unavailable</span><input type="checkbox" checked={prefs.fallbackEnabled} onChange={e=>save({...prefs,fallbackEnabled:e.target.checked})} className="h-4 w-4 accent-violet"/></label></>}
      {m&&<p className="text-xs text-mu">Gemini: {m.gemini.model} · Ollama: {m.ollama.generationModel}, embeddings {m.ollama.embeddingModel}</p>}
      <div className={row}><button disabled={busy} onClick={runTest} className="rounded-lg border border-line/10 px-4 py-2 hover:bg-line/5 disabled:opacity-50">{busy?'Testing…':'Test connections'}</button>{saved&&<span className="text-emerald-400">{saved}</span>}</div>
      {test&&['gemini','ollama'].map(k=><div key={k} className={row+' text-xs'}><span className="capitalize">{k}</span><span className={`flex items-center gap-1 ${test[k].available?'text-emerald-400':'text-rose-400'}`}>{test[k].available?<><CheckCircle2 size={13}/>Available</>:<><XCircle size={13}/>{test[k].error||(test[k].configured?'Unavailable':'Not configured')}</>}</span></div>)}</Card>
    <Card className={row+' p-5'}><div className="flex items-center gap-3"><Github/><div><h2 className="font-medium">GitHub access</h2><p className="text-sm text-mu">Repositories are read through the server’s GitHub token. Private repos need <code className="font-mono">GITHUB_TOKEN</code> in the server .env.</p></div></div></Card></div>;
}
