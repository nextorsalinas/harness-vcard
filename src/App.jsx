import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Route, Routes, useLocation } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import Cheques from './components/Cheques';
import Settings from './components/Settings';
import Profile from './components/Profile';
import Folios from './components/Folios';
import Inicio from './components/Inicio';
import FileConverter from './components/FileConverter';
import AiHarness from './components/AiHarness';
import RagStudio from './components/RagStudio';
import RagEmbedChat from './components/RagEmbedChat';
import VcfGenerator from './components/VcfGenerator';
import Login from './components/Login';

const MainLayout = ({ onLogout }) => {
  const location = useLocation();
  const isAgentHome = location.pathname === '/' || location.pathname === '/harness';
  const isDarkPadded =
    location.pathname === '/cheques' ||
    location.pathname === '/rag' ||
    location.pathname === '/dashboard' ||
    location.pathname === '/vcf';

  return (
    <div className="flex h-screen bg-[#121214] overflow-hidden">
      <aside className="w-14 md:w-16 border-r border-[#232326] bg-[#141416] shrink-0 overflow-y-auto">
        <Inicio onLogout={onLogout} />
      </aside>

      <main
        className={`flex-1 overflow-y-auto ${
          isAgentHome
            ? 'bg-[#121214] p-0'
            : isDarkPadded
            ? 'bg-[#121214] p-4 md:p-6'
            : 'bg-gray-50 p-4 md:p-6'
        }`}
      >
        <Routes>
          <Route path="/" element={<AiHarness />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/cheques" element={<Cheques />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/folios" element={<Folios />} />
          <Route path="/fileconverter" element={<FileConverter />} />
          <Route path="/harness" element={<AiHarness />} />
          <Route path="/rag" element={<RagStudio />} />
          <Route path="/vcf" element={<VcfGenerator />} />
        </Routes>
      </main>
    </div>
  );
};

const ProtectedApp = () => {
  const [authState, setAuthState] = useState('checking'); // 'checking' | 'authenticated' | 'unauthenticated'

  useEffect(() => {
    let active = true;
    fetch('/api/auth')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setAuthState(data.authenticated ? 'authenticated' : 'unauthenticated');
      })
      .catch(() => {
        if (active) setAuthState('unauthenticated');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth', { method: 'DELETE' });
    } finally {
      setAuthState('unauthenticated');
    }
  };

  if (authState === 'checking') {
    return (
      <div className="h-screen w-full bg-[#121214] flex items-center justify-center">
        <img
          src="/arnes-isotipo-white.png"
          alt="Arnes"
          className="h-8 w-auto object-contain animate-pulse"
        />
      </div>
    );
  }

  if (authState === 'unauthenticated') {
    return <Login onSuccess={() => setAuthState('authenticated')} />;
  }

  return <MainLayout onLogout={handleLogout} />;
};

const App = () => {
  return (
    <Router>
      <Routes>
        <Route path="/embed/:agentId" element={<RagEmbedChat />} />
        <Route path="/*" element={<ProtectedApp />} />
      </Routes>
    </Router>
  );
};

export default App;
