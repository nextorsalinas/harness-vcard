import React from 'react';
import { Link } from 'react-router-dom';
import { XMarkIcon } from '@heroicons/react/24/outline'; // Asegúrate de tener instalado Heroicons

const SideNav = ({ isOpen, toggle }) => {
  return (
    <>
      {/* Fondo con transparencia del 50% cuando el menú está abierto en dispositivos móviles */}
      <div
        className={`fixed inset-0 bg-gray-900 bg-opacity-50 transition-opacity md:hidden ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{ zIndex: 40 }}
        onClick={toggle} // Cierra el menú si se hace clic fuera de él
      />

      {/* Menú lateral para pantallas móviles */}
      <div
        className={`fixed inset-y-0 left-0 bg-white text-gray-800 shadow-lg transform transition-transform md:hidden ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ width: '16rem', zIndex: 50 }}
      >
        {/* Encabezado con botón de cerrar */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold">Menú</h2>
          <button onClick={toggle} className="focus:outline-none">
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>

        {/* Navegación centrada, sin espacio entre el logo y los vínculos */}
        <nav className="flex flex-col items-center justify-center h-full space-y-4 p-4">
          <Link to="/harness" className="text-gray-700 hover:text-teal-400 text-lg font-medium" onClick={toggle}>
            Harness IA
          </Link>
          <Link to="/rag" className="text-gray-700 hover:text-teal-400 text-lg font-medium" onClick={toggle}>
            RAG Builder
          </Link>
          <Link to="/dashboard" className="text-gray-700 hover:text-teal-400 text-lg font-medium" onClick={toggle}>
            QR
          </Link>

          <Link to="/cheques" className="text-gray-700 hover:text-teal-400 text-lg font-medium" onClick={toggle}>
            Cheques
          </Link>
          <Link to="/settings" className="text-gray-700 hover:text-teal-400 text-lg font-medium" onClick={toggle}>
            Tarjetas
          </Link>
          <Link to="/folios" className="text-gray-700 hover:text-teal-400 text-lg font-medium" onClick={toggle}>
            Folios
          </Link>
          <Link to="/profile" className="text-gray-700 hover:text-teal-400 text-lg font-medium" onClick={toggle}>
            Barcode
          </Link>
          
        </nav>
      </div>
    </>
  );
};

export default SideNav;
