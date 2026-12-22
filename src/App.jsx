import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Route, Routes, useLocation, Navigate } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import Cheques from './components/Cheques';
import Settings from './components/Settings';
import Profile from './components/Profile';
import Folios from './components/Folios';
import Inicio from './components/Inicio';
import AiHarness from './components/AiHarness';
import RagStudio from './components/RagStudio';
import RagEmbedChat from './components/RagEmbedChat';
import VcfGenerator from './components/VcfGenerator';
import NesCodeSandbox from './components/NesCodeSandbox';
import PythonNotebook from './components/PythonNotebook';
import VideoStudio from './components/VideoStudio';
import PrimasDominicales from './components/PrimasDominicales';
import ExcelReportBuilder from './components/ExcelReportBuilder';
import Login from './components/Login';

const MainLayout = ({ onLogout, role }) => {
  const location = useLocation();
  const isCreator = role === 'creator';
  const isAgentHome =
    !isCreator && (location.pathname === '/' || location.pathname === '/harness');

  return (
    <div className="flex h-screen bg-[#121214] overflow-hidden">
      <aside className="w-14 md:w-16 border-r border-[#232326] bg-[#141416] shrink-0 overflow-visible relative z-40">
        <Inicio onLogout={onLogout} role={role} />
      </aside>

      <main
        className={`flex-1 overflow-y-auto bg-[#121214] ${
          isAgentHome ? 'p-0' : 'p-4 md:p-6'
        }`}
      >
        {isCreator ? (
          // Acceso limitado: solo Creador de QR, Notebook y Video Studio.
          <Routes>
            <Route path="/folios" element={<Folios />} />
            <Route path="/notebook" element={<PythonNotebook />} />
            <Route path="/video" element={<VideoStudio />} />
            <Route path="/reportes-excel" element={<ExcelReportBuilder />} />
            <Route path="/primas" element={<PrimasDominicales />} />
            <Route path="*" element={<Navigate to="/video" replace />} />
          </Routes>
        ) : (
        <Routes>
          <Route path="/" element={<AiHarness />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/cheques" element={<Cheques />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/folios" element={<Folios />} />
          <Route path="/harness" element={<AiHarness />} />
          <Route path="/rag" element={<RagStudio />} />
          <Route path="/vcf" element={<VcfGenerator />} />
          <Route path="/sandbox" element={<NesCodeSandbox />} />
          <Route path="/notebook" element={<PythonNotebook />} />
          <Route path="/video" element={<VideoStudio />} />
          <Route path="/reportes-excel" element={<ExcelReportBuilder />} />
          {/* Primas Dominicales: solo admin (y creator, en el bloque de arriba) */}
          <Route
            path="/primas"
            element={role === 'admin' ? <PrimasDominicales /> : <Navigate to="/" replace />}
          />
        </Routes>
        )}
      </main>
    </div>
  );
};

const ProtectedApp = () => {
  const [authState, setAuthState] = useState('checking'); // 'checking' | 'authenticated' | 'unauthenticated'
  const [role, setRole] = useState(null);

  // Tras iniciar sesión, vuelve a leer la sesión para conocer el rol.
  const refreshSession = async () => {
    try {
      const data = await fetch('/api/auth').then((r) => r.json());
      setRole(data.authenticated ? data.role : null);
      setAuthState(data.authenticated ? 'authenticated' : 'unauthenticated');
    } catch {
      setAuthState('unauthenticated');
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/auth')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setRole(data.authenticated ? data.role : null);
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
      setRole(null);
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
    return <Login onSuccess={refreshSession} />;
  }

  return <MainLayout onLogout={handleLogout} role={role} />;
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
