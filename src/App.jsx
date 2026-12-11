import React, { useState } from 'react';
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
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
  return (
    <div className="flex flex-col h-screen">
      <SideNav isOpen={isSideNavOpen} toggle={toggleSideNav} />
      <Header toggle={toggleSideNav} />

      {/* En móvil: acordeón dentro de Inicio; en tablet/escritorio (md:): pantalla dividida */}
      <div className="flex-1 flex overflow-hidden">
        <aside className="w-full md:w-80 lg:w-96 border-r bg-white overflow-y-auto shrink-0">
          <Inicio />
        </aside>

        <main className="hidden md:block flex-1 overflow-y-auto p-6 bg-gray-50">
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
