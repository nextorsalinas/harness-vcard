import React from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, Typography, Box } from '@mui/material';
import { QrCode, CreditCard, FileUp, FileText, BarChart, Bot } from 'lucide-react';

const Inicio = () => {
  const guides = [
    {
      to: '/harness',
      icon: <Bot style={{ color: '#2563EB', fontSize: '40px' }} />,
      title: 'Harness IA (DeepSeek)',
      description: 'Asistente IA que ejecuta las herramientas y expone MCP.',
    },
    {
      to: '/rag',
      icon: <FileText style={{ color: '#059669', fontSize: '40px' }} />,
      title: 'RAG Builder (PDF/OCR)',
      description: 'Sube carpetas de PDFs/imágenes, configura un agente y genera chat embebible.',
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
      <Typography variant="h4" align="center" fontWeight="bold" gutterBottom>
        harNess vcard
      </Typography>
      <Box
        display="grid"
        gridTemplateColumns="repeat(auto-fit, minmax(250px, 1fr))"
        gap={3}
      >
        {guides.map((guide, index) => (
          <Card
            component={Link}
            to={guide.to}
            key={index}
            sx={{
              textDecoration: 'none',
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              padding: 2,
              backgroundColor: '#fff',
              boxShadow: 3,
              '&:hover': {
                transform: 'scale(1.05)',
                transition: 'transform 0.3s ease-in-out',
                boxShadow: 6,
              },
            }}
          >
            <Box pr={2}>{guide.icon}</Box>
            <CardContent>
              <Typography variant="h6" fontWeight="600">
                {guide.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {guide.description}
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Box>
    </Box>
  );
};

export default Inicio;
