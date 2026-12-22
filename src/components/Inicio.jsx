import React, { useState, useEffect, useRef } from 'react';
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
  FileBarChart,
  LayoutGrid,
  Settings,
  Sun,
  Moon,
  LogOut,
} from 'lucide-react';

const RAIL_ITEMS = [
  { to: '/harness', icon: Bot, title: 'Asistente', pinned: true },
  { to: '/notebook', icon: BookOpen, title: 'Python Notebook', pinned: true },
  { to: '/reportes-excel', icon: FileBarChart, title: 'Reportes Excel', pinned: true },
  { to: '/video', icon: Video, title: 'Video Studio', pinned: true },
  { to: '/sandbox', icon: Terminal, title: 'NesCode Sandbox', pinned: true },
  { to: '/rag', icon: FileText, title: 'Rag Builder', pinned: true },
  { to: '/settings', icon: BadgeCheck, title: 'Tarjetas de Acceso' },
  { to: '/dashboard', icon: QrCode, title: 'QR Tarjetas' },
  { to: '/vcf', icon: Contact, title: 'Generador VCF' },
  { to: '/folios', icon: BarChart, title: 'Creador de QR' },
  { to: '/profile', icon: ScanBarcode, title: 'Códigos de Barra' },
  { to: '/cheques', icon: CreditCard, title: 'Generador Cheques' },
  { to: '/primas', icon: FileSpreadsheet, title: 'Primas Dominicales' },
];

const CREATOR_ROUTES = ['/folios', '/notebook', '/reportes-excel', '/video', '/primas'];
const RESTRICTED_ROUTES = ['/primas'];

const Inicio = ({ onLogout, role }) => {
  const location = useLocation();
  const [appsOpen, setAppsOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('arnes_theme') || 'dark');
  const navRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('arnes_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setAppsOpen(false);
        setConfigOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const items =
    role === 'creator'
      ? RAIL_ITEMS.filter((i) => CREATOR_ROUTES.includes(i.to))
      : role === 'admin'
        ? RAIL_ITEMS
        : RAIL_ITEMS.filter((i) => !RESTRICTED_ROUTES.includes(i.to));

  const pinnedItems = items.filter((i) => i.pinned || role === 'creator').slice(0, 6);
  const extraItems = items.filter((i) => !pinnedItems.includes(i));

  return (
    <nav
      ref={navRef}
      aria-label="Herramientas Arnes"
      className="flex flex-col items-center justify-between h-full py-4 relative"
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
            className={`w-6 h-6 object-contain ${theme === 'light' ? 'invert' : ''}`}
          />
        </Link>

        <div className="w-7 h-px bg-[#27272A] mb-2" />

        {pinnedItems.map((item) => {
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
              onClick={() => { setAppsOpen(false); setConfigOpen(false); }}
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

        {extraItems.length > 0 && (
          <button
            type="button"
            onClick={() => { setAppsOpen((v) => !v); setConfigOpen(false); }}
            title="Más herramientas"
            aria-label="Más herramientas"
            className={`group relative shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-colors mt-1 ${
              appsOpen
                ? 'bg-[#27272A] text-white'
                : 'text-[#71717A] hover:text-[#E4E4E7] hover:bg-[#1C1C1F]'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Launchpad flotante para todas las herramientas (sin barra de desplazamiento) */}
      {appsOpen && (
        <div className="absolute left-16 top-16 z-50 w-72 rounded-2xl bg-[#141416] border border-[#27272A] p-3 shadow-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 px-1 mb-2">
            Todas las herramientas
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setAppsOpen(false)}
                  className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl text-center transition-colors ${
                    isActive
                      ? 'bg-[#27272A] text-white'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-[#1C1C1F]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-[11px] leading-tight line-clamp-2">{item.title}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Parte inferior: Configuración (Claro/Oscuro) + Cerrar sesión */}
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => { setConfigOpen((v) => !v); setAppsOpen(false); }}
          title="Configuración"
          aria-label="Configuración"
          className={`group relative shrink-0 w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
            configOpen
              ? 'bg-[#27272A] text-white'
              : 'text-[#71717A] hover:text-[#E4E4E7] hover:bg-[#1C1C1F]'
          }`}
        >
          <Settings className="w-5 h-5" />
        </button>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="group relative shrink-0 w-10 h-10 rounded-xl flex items-center justify-center text-[#71717A] hover:text-red-400 hover:bg-[#1C1C1F] transition-colors"
          >
            <LogOut className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Popover de Configuración (Modo Claro / Oscuro) */}
      {configOpen && (
        <div className="absolute left-16 bottom-4 z-50 w-56 rounded-2xl bg-[#141416] border border-[#27272A] p-3 shadow-2xl space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Apariencia
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-medium border transition-colors ${
                theme === 'dark'
                  ? 'bg-[#27272A] border-zinc-500 text-white'
                  : 'border-[#27272A] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Oscuro
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-medium border transition-colors ${
                theme === 'light'
                  ? 'bg-[#27272A] border-zinc-500 text-white'
                  : 'border-[#27272A] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Claro
            </button>
          </div>
        </div>
      )}
    </nav>
  );
};

export default Inicio;
