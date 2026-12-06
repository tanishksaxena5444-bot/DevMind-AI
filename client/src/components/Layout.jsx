import {NavLink,Outlet,useNavigate} from 'react-router-dom';import {LayoutDashboard,GitBranch,MessageSquareCode,SearchCode,Settings,Wrench,LogOut,Sun,Moon} from 'lucide-react';
import {Logo} from './ui';import {useAuth} from '../context/Auth';
const nav=[['/app','Dashboard',LayoutDashboard,true],['/app/repos','Repositories',GitBranch],['/app/assistant','Assistant',MessageSquareCode],['/app/search','Code search',SearchCode],['/app/tools','Dev tools',Wrench],['/app/settings','Settings',Settings]];
export const toggleTheme=()=>{const r=document.documentElement,l=r.classList.contains('light');r.classList.toggle('light',!l);r.classList.toggle('dark',l);localStorage.setItem('dm-theme',l?'dark':'light')};
export default function Layout(){
  const {user,logout}=useAuth();const go=useNavigate();
  return <div className="flex min-h-screen flex-col md:flex-row">
    <aside className="glass sticky top-0 z-20 flex shrink-0 gap-1 border-x-0 border-t-0 p-3 md:h-screen md:w-60 md:flex-col md:border-r md:border-b-0">
      <div className="hidden px-2 pb-4 pt-1 md:block"><Logo/></div>
      <nav className="flex flex-1 gap-1 overflow-x-auto md:flex-col">{nav.map(([to,l,I,end])=>
        <NavLink key={to} to={to} end={end} className={({isActive})=>`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${isActive?'bg-violet/15 text-tx':'text-mu hover:bg-line/5 hover:text-tx'}`}><I size={17}/>{l}</NavLink>)}</nav>
      <div className="hidden items-center gap-2 border-t border-line/10 pt-3 md:flex">
        <div className="grad grid h-8 w-8 place-items-center rounded-full text-xs font-semibold text-white">{(user.displayName||user.email)[0].toUpperCase()}</div>
        <div className="min-w-0 flex-1 text-xs"><div className="truncate font-medium">{user.displayName||'Developer'}</div><div className="truncate text-mu">{user.email}</div></div>
        <button aria-label="Toggle theme" onClick={toggleTheme} className="text-mu hover:text-tx"><Moon size={16}/></button>
        <button aria-label="Sign out" onClick={async()=>{await logout();go('/')}} className="text-mu hover:text-tx"><LogOut size={16}/></button></div>
    </aside>
    <main className="min-w-0 flex-1 p-4 md:p-8"><Outlet/></main></div>;
}
