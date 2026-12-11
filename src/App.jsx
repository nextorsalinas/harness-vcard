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
const App = () => {
  const [isSideNavOpen, setIsSideNavOpen] = useState(false);

  // Función para alternar la visibilidad del SideNav
  const toggleSideNav = () => {
    setIsSideNavOpen(!isSideNavOpen);
  };

  return (
    <Router>
      <div className="flex h-screen">
        {/* Barra lateral */}
        <SideNav isOpen={isSideNavOpen} toggle={toggleSideNav} />

        {/* Contenedor principal */}
        <div className="flex-1 flex flex-col">
          {/* Encabezado */}
          <Header toggle={toggleSideNav} />

          {/* Contenido dinámico basado en rutas */}
          <main className="flex-grow p-4 bg-gray-50">

            
            <Routes>
              <Route path="/" element={<Inicio />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/cheques" element={<Cheques />} /> 
              <Route path="/settings" element={<Settings />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/folios" element={<Folios />} />
              <Route path="/fileconverter" element={<FileConverter />} />
              <Route path="/harness" element={<AiHarness />} />
            </Routes>
          </main>
        </div>
      </div>
    </Router>
  );
};

export default App;
