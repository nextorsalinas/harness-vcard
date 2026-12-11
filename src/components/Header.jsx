import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { X, QrCode, CreditCard, FileText, Barcode, Bot } from 'lucide-react';

const MobileMenu = ({ isOpen, onClose }) => {
  const menuItems = [
    { to: '/harness', label: 'Harness IA', icon: Bot },
    { to: '/rag', label: 'RAG Builder', icon: FileText },
    { to: '/dashboard', label: 'QR Vcard', icon: QrCode },
    { to: '/folios', label: 'Qrs', icon: Barcode },
    { to: '/settings', label: 'Tarjetas', icon: CreditCard },
    { to: '/cheques', label: 'Cheques', icon: CreditCard },
    { to: '/profile', label: 'Códigos de Barras', icon: Barcode },
    { to: '/fileconverter', label: 'Convertidor xlsx', icon: Barcode },
  ];

  return (
    <>
      {/* Overlay */}
      <div
        className={`fixed inset-0 bg-black/50 transition-opacity duration-300 z-40 
          ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
      />

      {/* Menu panel */}
      <div
        className={`fixed top-0 left-0 w-60 h-full bg-white shadow-xl transform transition-transform duration-300 ease-in-out z-50
          ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <div className="text-xl font-bold text-gray-800"></div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-gray-100 transition-colors"
          >
            <X className="w-6 h-6 text-gray-600" />
          </button>
        </div>

        {/* User info */}
        <div className="p-4 bg-blue-50">
          <div className="text-sm text-gray-600">Bienvenido</div>
          <div className="text-lg font-semibold text-gray-800">Néstor Salinas</div>
        </div>

        {/* Navigation */}
        <nav className="p-4">
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onClose}
                className="flex items-center space-x-3 px-4 py-3 text-gray-700 hover:bg-blue-50 rounded-lg transition-colors mb-1"
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
};

const Header = ({ size = 'md' }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  const toggleMenu = () => setIsMenuOpen(!isMenuOpen);
  const closeMenu = () => setIsMenuOpen(false);

  // Efecto para manejar el hover en el borde
  useEffect(() => {
    let timeoutId;
    if (isHovering) {
      timeoutId = setTimeout(() => setIsMenuOpen(true), 300);  // Cambiar el tiempo si es necesario
    } else {
      setIsMenuOpen(false);  // Cerrar el menú cuando el cursor deje el borde
    }
    return () => clearTimeout(timeoutId);
  }, [isHovering]);

  return (
    <>
      {/* Trigger área para el borde */}
      <div
        className="fixed top-0 left-0 w-2 h-full z-40"
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
      />

      <header
        className={`bg-white shadow-md flex justify-between items-center p-4 ${getHeaderSize(size)}`}
      >
        <Link to="/" className="flex items-center space-x-2">
          <img
            src="/logo-neolpharma.svg"
            alt="Logo"
            className="w-40 h-20 p-2 transition-transform duration-300 hover:scale-110"
          />
        </Link>

      

        <nav className="hidden md:flex space-x-4">
          {[
            { to: '/harness', label: 'Harness IA' },
            { to: '/rag', label: 'RAG Builder' },
            { to: '/dashboard', label: 'QR Vcard' },
            { to: '/cheques', label: 'Cheques' },
            { to: '/folios', label: 'Creador QRs' },
            { to: '/settings', label: 'Tarjetas' },
            { to: '/profile', label: 'Codigo de barras ' },
            { to: '/fileconverter', label: 'Convertidor xlsx' },
          ].map((link) => (
            <Link
              to={link.to}
              key={link.to}
              className="text-gray-700 text-xs relative hover:text-blue-600 after:absolute after:left-0 after:bottom-0 after:w-0 after:h-0.5 after:bg-blue-600 after:transition-all after:duration-300 hover:after:w-full"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center space-x-4">
          <span className="hidden md:block">
            <img 
              src="/fel.png" 
              alt="Logo FEL" 
              className="h-16 w-auto object-contain transition-transform duration-300 hover:scale-110"
            />
          </span>

          <button
            onClick={toggleMenu}
            className="md:hidden p-2 rounded-lg hover:bg-gray-100 transition-colors"
          >
            {/* Nuevo icono estilo Microsoft */}
            <div className="grid grid-cols-3 gap-1 p-1">
              {Array.from({ length: 9 }).map((_, i) => (
                <div
                  key={i}
                  className="w-1.5 h-1.5 rounded-sm bg-gray-600"
                />
              ))}
            </div>
          </button>
        </div>
      </header>

      <MobileMenu isOpen={isMenuOpen} onClose={closeMenu} />
    </>
  );
};

const getHeaderSize = (size) => {
  switch (size) {
    case 'sm':
      return 'h-12';
    case 'lg':
      return 'h-20';
    default:
      return 'h-16';
  }
};

export default Header;
