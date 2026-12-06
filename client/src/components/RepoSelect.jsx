import {useEffect,useState,useCallback} from 'react';import {api} from '../api';
// Loads repositories and polls every 3s while any are queued/indexing.
export function useRepos(){
  const [repos,set]=useState([]);const [loading,setL]=useState(true);const [error,setE]=useState('');
  const load=useCallback(async()=>{try{set((await api('/repositories')).repositories);setE('')}catch(e){setE(e.message)}setL(false)},[]);
  useEffect(()=>{load()},[load]);
  useEffect(()=>{if(!repos.some(r=>['queued','indexing','pending'].includes(r.indexingStatus)))return;const t=setInterval(load,3000);return()=>clearInterval(t)},[repos,load]);
  return {repos,loading,error,reload:load};
}
export default function RepoSelect({repos,value,onChange}){
  const ready=repos.filter(r=>r.chunkCount>0);
  return <select value={value||''} onChange={e=>onChange(e.target.value)} className="rounded-lg border border-line/10 bg-panel px-3 py-2 text-sm outline-none focus:border-violet">
    {!ready.length&&<option value="">No indexed repositories</option>}{ready.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>;
}
export const Err=({m})=>m?<p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-400">{m}</p>:null;
