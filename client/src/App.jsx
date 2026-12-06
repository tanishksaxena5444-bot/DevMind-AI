import {Routes,Route,Navigate,useLocation} from 'react-router-dom';import {useAuth} from './context/Auth';
import Layout from './components/Layout';import Landing from './pages/Landing';import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';import Repos from './pages/Repos';import Assistant from './pages/Assistant';import Search from './pages/Search';import Tools from './pages/Tools';import SettingsPage from './pages/SettingsPage';
function Protected({children}){const {user,loading}=useAuth();const l=useLocation();
  if(loading)return <div className="grid min-h-screen place-items-center text-mu">Loading…</div>;
  return user?children:<Navigate to="/login" state={{from:l}} replace/>}
export default function App(){return <Routes>
  <Route path="/" element={<Landing/>}/><Route path="/login" element={<AuthPage/>}/><Route path="/signup" element={<AuthPage signup/>}/>
  <Route path="/app" element={<Protected><Layout/></Protected>}>
    <Route index element={<Dashboard/>}/><Route path="repos" element={<Repos/>}/><Route path="assistant" element={<Assistant/>}/><Route path="search" element={<Search/>}/><Route path="tools" element={<Tools/>}/><Route path="settings" element={<SettingsPage/>}/></Route>
  <Route path="*" element={<Navigate to="/"/>}/></Routes>}
