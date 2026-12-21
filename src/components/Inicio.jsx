import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  QrCode,
  CreditCard,
  FileText,
  BarChart,
  Bot,
  ScanBarcode,
  BadgeCheck,
  Contact,
  Terminal,
  BookOpen,
  Video,
  FileSpreadsheet,
  LogOut,
} from 'lucide-react';

const RAIL_ITEMS = [
  { to: '/harness', icon: Bot, title: 'Asistente' },
  { to: '/rag', icon: FileText, title: 'Rag Builder' },
  { to: '/settings', icon: BadgeCheck, title: 'Tarjetas de Acceso' },
  { to: '/dashboard', icon: QrCode, title: 'QR Tarjetas' },
  { to: '/vcf', icon: Contact, title: 'Generador VCF' },
  { to: '/folios', icon: BarChart, title: 'Creador de QR' },
  { to: '/profile', icon: ScanBarcode, title: 'Códigos de Barra' },
  { to: '/cheques', icon: CreditCard, title: 'Generador Cheques' },
  { to: '/sandbox', icon: Terminal, title: 'NesCode Sandbox' },
  { to: '/notebook', icon: BookOpen, title: 'Python Notebook' },
  { to: '/video', icon: Video, title: 'Video Studio' },
  { to: '/primas', icon: FileSpreadsheet, title: 'Primas Dominicales' },
];

// Rutas disponibles para el rol "creator".
const CREATOR_ROUTES = ['/folios', '/notebook', '/video', '/primas'];
// Rutas que solo ven admin y creator.
const RESTRICTED_ROUTES = ['/primas'];

const Inicio = ({ onLogout, role }) => {
  const location = useLocation();
  const items =
    role === 'creator'
      ? RAIL_ITEMS.filter((i) => CREATOR_ROUTES.includes(i.to))
      : role === 'admin'
        ? RAIL_ITEMS
        : RAIL_ITEMS.filter((i) => !RESTRICTED_ROUTES.includes(i.to));

  return (
    <nav
      aria-label="Herramientas Arnes"
      className="flex flex-col items-center justify-between h-full py-4"
    >
      <div className="flex flex-col items-center gap-1.5">
      <Link
        to="/"
        title="Arnes"
        className="shrink-0 w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[#27272A] transition-colors mb-2"
      >
        <img
          src="/arnes-isotipo-white.png"
          alt="Arnes"
          className="w-6 h-6 object-contain"
        />
      </Link>

      <div className="w-7 h-px bg-[#27272A] mb-2" />

      {items.map((item) => {
        const Icon = item.icon;
        const isActive =
          location.pathname === item.to ||
          (location.pathname === '/' && item.to === '/harness');

        return (
          <Link
            key={item.to}
            to={item.to}
            title={item.title}
            aria-label={item.title}
            className={`group relative shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
              isActive
                ? 'bg-[#27272A] text-white'
                : 'text-[#71717A] hover:text-[#E4E4E7] hover:bg-[#1C1C1F]'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="pointer-events-none hidden md:block absolute left-14 z-50 whitespace-nowrap rounded-lg bg-[#27272A] border border-[#3F3F46] px-2.5 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
              {item.title}
            </span>
          </Link>
        );
      })}
      </div>

      {onLogout && (
        <button
          type="button"
          onClick={onLogout}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          className="group relative shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-[#71717A] hover:text-red-400 hover:bg-[#1C1C1F] transition-colors mt-2"
        >
          <LogOut className="w-5 h-5" />
          <span className="pointer-events-none hidden md:block absolute left-14 z-50 whitespace-nowrap rounded-lg bg-[#27272A] border border-[#3F3F46] px-2.5 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
            Cerrar sesión
          </span>
        </button>
      )}
    </nav>
  );
};

export default Inicio;
