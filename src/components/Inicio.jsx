import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Card, CardContent, Typography, Box } from '@mui/material';
import { QrCode, CreditCard, FileUp, FileText, BarChart, Bot } from 'lucide-react';

const Inicio = () => {
  const location = useLocation();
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
      <Typography variant="h5" align="center" fontWeight="bold" gutterBottom>
        HarNess vcard
      </Typography>
      <Box
        display="flex"
        flexDirection="column"
        gap={2}
      >
        {guides.map((guide, index) => {
          const isActive =
            location.pathname === guide.to ||
            (location.pathname === '/' && guide.to === '/harness');
          return (
            <Card
              component={Link}
              to={guide.to}
              key={index}
              sx={{
                textDecoration: 'none',
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                padding: 1.5,
                backgroundColor: isActive ? '#EFF6FF' : '#fff',
                border: isActive ? '2px solid #2563EB' : '1px solid #E5E7EB',
                boxShadow: isActive ? 4 : 1,
                '&:hover': {
                  transform: 'scale(1.02)',
                  transition: 'transform 0.2s ease-in-out',
                  boxShadow: 4,
                },
              }}
            >
              <Box pr={1.5}>{guide.icon}</Box>
              <CardContent sx={{ padding: '4px 8px !important' }}>
                <Typography variant="subtitle1" fontWeight="600" lineHeight={1.2}>
                  {guide.title}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
                  {guide.description}
                </Typography>
              </CardContent>
            </Card>
          );
        })}
      </Box>
    </Box>
  );
};

export default Inicio;
