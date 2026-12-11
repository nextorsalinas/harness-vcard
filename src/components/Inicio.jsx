import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Card, CardContent, Typography, Box } from '@mui/material';
import { QrCode, CreditCard, FileUp, FileText, BarChart, Bot, ChevronDown } from 'lucide-react';
import AiHarness from './AiHarness';
import RagStudio from './RagStudio';
import Settings from './Settings';
import Dashboard from './Dashboard';
import Folios from './Folios';
import Profile from './Profile';
import Cheques from './Cheques';
import FileConverter from './FileConverter';

const TOOL_COMPONENTS = {
  '/harness': AiHarness,
  '/rag': RagStudio,
  '/settings': Settings,
  '/dashboard': Dashboard,
  '/folios': Folios,
  '/profile': Profile,
  '/cheques': Cheques,
  '/fileconverter': FileConverter,
};

const Inicio = () => {
  const location = useLocation();
  const [mobileOpenRoute, setMobileOpenRoute] = useState(
    location.pathname !== '/' ? location.pathname : null
  );

  useEffect(() => {
    if (location.pathname !== '/') {
      setMobileOpenRoute(location.pathname);
    }
  }, [location.pathname]);
  const guides = [
    {
      to: '/harness',
      icon: <Bot style={{ color: '#2563EB', fontSize: '40px' }} />,
      title: 'Asistente',
      description: 'Pide lo que necesites por chat y lo hago por ti al instante.',
    },
    {
      to: '/rag',
      icon: <FileText style={{ color: '#059669', fontSize: '40px' }} />,
      title: 'Vcard Rag Builder',
      description: 'Sube tus documentos o imágenes, arma tu asistente y compártelo en cualquier web.',
    },
    {
      to: '/settings',
      icon: <FileText style={{ color: '#FF9800', fontSize: '40px' }} />,
      title: 'Tarjetas de Acceso',
      description: 'Genera las tarjetas QR para acceso a la plataforma.',
    },
    {
      to: '/dashboard',
      icon: <QrCode style={{ color: '#2196F3', fontSize: '40px' }} />,
      title: 'QR para Vcards',
      description:
        'Crea el codigo QR para la Vcard .',
    },
     {
      to: '/folios',
      icon: <BarChart style={{ color: '#9C27B0', fontSize: '40px' }} />,
      title: 'Creador de QR',
      description:
        'Herramienta diseñada para crear qrs.',
    },
   
    {
      to: '/profile',
      icon: <QrCode style={{ color: '#2196F3', fontSize: '40px' }} />,
      title: 'Códigos de Barra',
      description:
        'Generar códigos de barras en 2D de forma rápida en formato GIF.',
    },
      {
      to: '/cheques',
      icon: <CreditCard style={{ color: '#4CAF50', fontSize: '40px' }} />,
      title: ' Generador Cheques',
      description: 'Genera cheques de forma manual',
    },
     {
      to: '/fileconverter',
      icon: <FileUp style={{ color: '#4CAF50', fontSize: '40px' }} />,
      title: ' Convertidor de archivos',
      description: 'convierte archivos csv,xls,json',
    },
  ];

  return (
    <Box p={2}>
      <div className="mb-4 bg-[#121214] text-white rounded-xl px-4 py-3 flex items-center justify-center gap-3 shadow-sm">
        <div className="w-9 h-9 overflow-hidden rounded-lg flex items-center justify-center shrink-0">
          <img
            src="/arneslogo.jpeg"
            alt="Arnes Vcard"
            className="w-full h-full object-cover object-[50%_36%] scale-150"
          />
        </div>
        <Typography variant="h6" fontWeight="700" className="text-white tracking-tight">
          Arnes Vcard
        </Typography>
      </div>
      <Box
        display="flex"
        flexDirection="column"
        gap={2}
      >
        {guides.map((guide, index) => {
          const isActive =
            location.pathname === guide.to ||
            (location.pathname === '/' && guide.to === '/harness');
          const isMobileExpanded = mobileOpenRoute === guide.to;
          const ToolComponent = TOOL_COMPONENTS[guide.to];

          return (
            <div key={index}>
              <Card
                component={Link}
                to={guide.to}
                onClick={(e) => {
                  if (window.innerWidth < 768) {
                    e.preventDefault();
                    setMobileOpenRoute((prev) =>
                      prev === guide.to ? null : guide.to
                    );
                  }
                }}
                sx={{
                  textDecoration: 'none',
                  display: 'flex',
                  flexDirection: 'row',
                  alignItems: 'center',
                  padding: 1.5,
                  backgroundColor: isActive || isMobileExpanded ? '#EFF6FF' : '#fff',
                  border:
                    isActive || isMobileExpanded
                      ? '2px solid #2563EB'
                      : '1px solid #E5E7EB',
                  boxShadow: isActive || isMobileExpanded ? 4 : 1,
                  '&:hover': {
                    transform: 'scale(1.02)',
                    transition: 'transform 0.2s ease-in-out',
                    boxShadow: 4,
                  },
                }}
              >
                <Box pr={1.5}>{guide.icon}</Box>
                <CardContent sx={{ padding: '4px 8px !important', flex: 1 }}>
                  <Typography variant="subtitle1" fontWeight="600" lineHeight={1.2}>
                    {guide.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                    {guide.description}
                  </Typography>
                </CardContent>
                <ChevronDown
                  className={`w-5 h-5 text-gray-500 md:hidden transition-transform duration-200 ${
                    isMobileExpanded ? 'rotate-180 text-blue-600' : ''
                  }`}
                />
              </Card>

              {isMobileExpanded && ToolComponent && (
                <div className="md:hidden mt-2 p-3 bg-gray-50 border border-blue-200 rounded-xl overflow-x-auto">
                  <ToolComponent />
                </div>
              )}
            </div>
          );
        })}
      </Box>
    </Box>
  );
};

export default Inicio;
