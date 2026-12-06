import {Link} from 'react-router-dom';import {motion} from 'framer-motion';import {Database,SearchCode,MessageSquareCode,ArrowRight,GitBranch,Github} from 'lucide-react';
import {Logo,Code,Card} from '../components/ui';import {chunks} from '../data';
const F=[[Database,'Repository indexing','Connect a repo and DevMind splits every file into code-aware chunks, kept in sync on each push.'],
[SearchCode,'Semantic code search','Ask “where do we retry failed payments?” and get the exact functions, ranked by meaning, not keywords.'],
[MessageSquareCode,'Code-aware assistant','Questions are answered from your actual code, with file paths and snippets you can copy.']];
const steps=['Connect a GitHub repository','DevMind indexes branches, files and symbols','Search or ask in plain English','Jump straight to the code that matters'];
export default function Landing(){
  return <div className="relative overflow-hidden">
    <div className="pointer-events-none absolute -top-40 left-1/2 h-[500px] w-[900px] -translate-x-1/2 rounded-full bg-violet/20 blur-[120px]"/>
    <header className="relative mx-auto flex max-w-6xl items-center justify-between p-5"><Logo/>
      <nav className="flex items-center gap-2 text-sm"><Link to="/login" className="px-3 py-1.5 text-mu hover:text-tx">Log in</Link><Link to="/signup" className="grad rounded-lg px-3.5 py-1.5 font-medium text-white">Start free</Link></nav></header>
    <section className="relative mx-auto max-w-6xl px-5 pb-20 pt-16 md:pt-24">
      <h1 className="max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight md:text-6xl">Stop grepping. <span className="gtext">Ask your codebase.</span></h1>
      <p className="mt-5 max-w-xl text-lg text-mu">DevMind indexes your GitHub repositories so you can search by meaning and get answers grounded in your own code.</p>
      <div className="mt-8 flex gap-3"><Link to="/signup" className="grad glow flex items-center gap-2 rounded-xl px-5 py-3 font-medium text-white">Index your first repo <ArrowRight size={16}/></Link>
        <a href="#how" className="glass rounded-xl px-5 py-3 text-sm">See how it works</a></div>
      <motion.div initial={{opacity:0,y:30}} animate={{opacity:1,y:0}} transition={{duration:.8}} className="glass glow mt-14 grid gap-4 rounded-2xl p-4 md:grid-cols-5">
        <div className="space-y-2 md:col-span-2">
          <div className="flex items-center gap-2 rounded-lg border border-line/10 bg-bg/60 px-3 py-2 text-sm"><SearchCode size={15} className="text-violet"/>
            <motion.span initial={{width:0}} animate={{width:'auto'}} transition={{duration:2,delay:.8,ease:'linear'}} className="overflow-hidden whitespace-nowrap">where is token refresh handled?</motion.span></div>
          {chunks.map((c,i)=><motion.div key={i} initial={{opacity:0,x:-10}} animate={{opacity:1,x:0}} transition={{delay:2.6+i*.25}} className="rounded-lg border border-line/10 p-2.5 text-xs">
            <div className="flex justify-between"><span className="font-mono">{c.file}</span><span className="text-emerald-400">{c.score}</span></div><div className="text-mu">{c.repo}</div></motion.div>)}</div>
        <div className="md:col-span-3"><Code file="src/auth/session.ts" code={chunks[0].code}/><p className="text-sm text-mu">Token refresh is handled in <code className="font-mono text-tx">session.ts</code>, called from middleware near expiry.</p></div>
      </motion.div></section>
    <section className="relative mx-auto grid max-w-6xl gap-4 px-5 pb-24 md:grid-cols-3">{F.map(([I,t,d])=>
      <Card key={t} className="p-6"><I className="mb-4 text-violet" size={22}/><h3 className="font-semibold">{t}</h3><p className="mt-2 text-sm text-mu">{d}</p></Card>)}</section>
    <section id="how" className="relative mx-auto max-w-6xl px-5 pb-24"><h2 className="text-3xl font-semibold tracking-tight">From repo to answer in minutes</h2>
      <ol className="mt-8 grid gap-4 md:grid-cols-4">{steps.map((s,i)=><li key={s} className="border-l border-violet/40 pl-4 text-sm"><span className="text-mu">Step {i+1}</span><p className="mt-1 font-medium">{s}</p></li>)}</ol>
      <p className="mt-12 text-sm text-mu">Built with React, Vite, Tailwind, Firebase Auth and your choice of embedding model.</p></section>
    <section className="relative mx-auto max-w-4xl px-5 pb-24"><div className="grad rounded-3xl p-10 text-center text-white"><h2 className="text-3xl font-semibold">Give your team a codebase that answers back</h2>
      <Link to="/signup" className="mt-6 inline-block rounded-xl bg-white px-5 py-3 font-medium text-violet">Create free account</Link></div></section>
    <footer className="mx-auto flex max-w-6xl items-center justify-between border-t border-line/10 p-5 text-sm text-mu"><Logo/><span className="flex items-center gap-2"><Github size={15}/>© 2026 DevMind AI</span></footer></div>;
}
