import {useState} from 'react';import {Check,Copy,Hexagon} from 'lucide-react';

export const Logo = ({ s = 22 }) => (
  <div className="flex items-center gap-2.5">
    <span className="grad rounded-lg p-1.5">
      <Hexagon size={s - 6} className="text-white" />
    </span>

    <div className="flex flex-col leading-tight">
      <span className="text-base font-bold tracking-tight">
        DevMind AI
      </span>
      <span className="text-[10px] font-medium text-mu">
        AI-Powered Codebase Intelligence Platform
      </span>
    </div>
  </div>
);
const KW=/\b(export|async|function|const|let|return|await|def|for|in|import|from|if|else|class|new|func|type)\b/;
function hl(code){
  const re=new RegExp(`(\\/\\/.*|#.*)|("[^"]*"|'[^']*'|\`[^\`]*\`)|${KW.source}|(\\b\\d+\\b)`,'g');
  const out=[];let i=0,m;
  while((m=re.exec(code))){ if(m.index>i)out.push(code.slice(i,m.index));
    const cls=m[1]?'tk-c':m[2]?'tk-s':m[3]?'tk-k':'tk-n';out.push(<span key={m.index} className={cls}>{m[0]}</span>);i=re.lastIndex}
  out.push(code.slice(i));return out;
}
export function Code({code,lang='ts',file}){
  const [ok,set]=useState(false);
  const copy=()=>{navigator.clipboard?.writeText(code);set(true);setTimeout(()=>set(false),1500)};
  return <div className="my-3 overflow-hidden rounded-xl border border-line/10 bg-[#0b0d19] text-[#dfe3f5]">
    <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-xs text-[#8a91b0]">
      <span className="font-mono">{file||lang}</span>
      <button onClick={copy} aria-label="Copy code" className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/10">{ok?<><Check size={13}/>Copied</>:<><Copy size={13}/>Copy</>}</button></div>
    <pre className="overflow-x-auto p-3 font-mono text-[13px] leading-6"><code>{hl(code)}</code></pre></div>;
}
const S={ready:'bg-emerald-500/15 text-emerald-400',indexed:'bg-emerald-500/15 text-emerald-400',indexing:'bg-azure/15 text-azure',queued:'bg-azure/15 text-azure',running:'bg-azure/15 text-azure',pending:'bg-line/10 text-mu',cancelled:'bg-line/10 text-mu',failed:'bg-rose-500/15 text-rose-400'};
export const Status=({v})=><span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${S[v]}`}><i className={`h-1.5 w-1.5 rounded-full bg-current ${['indexing','queued','running'].includes(v)?'animate-pulse':''}`}/>{v}</span>;
export const Card=({className='',...p})=><div className={`glass rounded-2xl ${className}`} {...p}/>;

// Renders markdown-lite: fenced code (copyable), **bold**, `inline`
export function Md({t}){
  return t.split(/(```[\s\S]*?(?:```|$))/g).map((p,i)=>{const m=p.match(/^```(\w*)\n?([\s\S]*?)(?:```)?$/);
    return m?<Code key={i} lang={m[1]} code={m[2].trimEnd()}/>:<p key={i} className="whitespace-pre-wrap leading-7" dangerouslySetInnerHTML={{__html:p.replace(/[<>&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[c])).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/`([^`]+)`/g,'<code class="rounded bg-line/10 px-1 font-mono text-[13px]">$1</code>')}}/>});
}
