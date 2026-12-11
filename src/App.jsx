import React, { useState } from 'react';
import { BrowserRouter as Router, Route, Routes, useLocation } from 'react-router-dom';
import Header from './components/Header';
import SideNav from './components/SideNav';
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

const MainLayout = ({ isSideNavOpen, toggleSideNav }) => {
  const location = useLocation();
  const isHome = location.pathname === '/';

  return (
    <div className="flex flex-col h-screen">
      <SideNav isOpen={isSideNavOpen} toggle={toggleSideNav} />
      <Header toggle={toggleSideNav} />

      {/* Pantalla dividida en tablet/escritorio (md:); en móvil alterna lista vs herramienta */}
      <div className="flex-1 flex overflow-hidden">
        <aside
          className={`${
            isHome ? 'w-full md:w-80 lg:w-96' : 'hidden md:block md:w-80 lg:w-96'
          } border-r bg-white overflow-y-auto shrink-0`}
        >
          <Inicio />
        </aside>

        <main
          className={`${
            isHome ? 'hidden md:block' : 'block'
          } flex-1 overflow-y-auto p-4 md:p-6 bg-gray-50`}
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
    </div>
  );
};

const App = () => {
  const [isSideNavOpen, setIsSideNavOpen] = useState(false);

  const toggleSideNav = () => {
    setIsSideNavOpen(!isSideNavOpen);
  };

  return (
    <Router>
      <Routes>
        <Route path="/embed/:agentId" element={<RagEmbedChat />} />
        <Route
          path="/*"
          element={<MainLayout isSideNavOpen={isSideNavOpen} toggleSideNav={toggleSideNav} />}
        />
      </Routes>
    </Router>
  );
};

export default App;
