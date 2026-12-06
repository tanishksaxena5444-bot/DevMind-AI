import React from 'react';import {createRoot} from 'react-dom/client';import {BrowserRouter} from 'react-router-dom';
import App from './App.jsx';import {AuthProvider} from './context/Auth.jsx';import './index.css';
if(localStorage.getItem('dm-theme')==='light'){document.documentElement.classList.replace('dark','light')}
createRoot(document.getElementById('root')).render(<BrowserRouter><AuthProvider><App/></AuthProvider></BrowserRouter>);
