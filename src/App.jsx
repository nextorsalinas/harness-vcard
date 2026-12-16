import React from 'react';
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

const MainLayout = () => {
  const location = useLocation();
  const isAgentHome = location.pathname === '/' || location.pathname === '/harness';
  const isCheques = location.pathname === '/cheques';

  return (
    <div className="flex h-screen bg-[#121214] overflow-hidden">
      <aside className="w-14 md:w-16 border-r border-[#232326] bg-[#141416] shrink-0 overflow-y-auto">
        <Inicio />
      </aside>

      <main
        className={`flex-1 overflow-y-auto ${
          isAgentHome
            ? 'bg-[#121214] p-0'
            : isCheques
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
        </Routes>
      </main>
    </div>
  );
};

const App = () => {
  return (
    <Router>
      <Routes>
        <Route path="/embed/:agentId" element={<RagEmbedChat />} />
        <Route path="/*" element={<MainLayout />} />
      </Routes>
    </Router>
  );
};

export default App;
