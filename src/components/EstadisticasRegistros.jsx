import React, { useState, useEffect } from 'react';
import CircularProgress from '@mui/material/CircularProgress';
import { LineChart, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Line, LabelList } from 'recharts';

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./ui/Card.jsx"; 

const EstadisticasRegistros = () => {
 
  const [solicitudesPorTipo, setSolicitudesPorTipo] = useState([]);
  const [solicitudesPorCiudad, setSolicitudesPorCiudad] = useState([]);
  const [solicitudesPorEstado, setSolicitudesPorEstado] = useState([]);
  const [chequesPorMes, setChequesPorMes] = useState([]); // Datos de cheques por mes
  const [tarjetasAccesoPorMes, setTarjetasAccesoPorMes] = useState([]); // Datos de tarjetas de acceso por mes
  const [altasPlataformaPorMes, setAltasPlataformaPorMes] = useState([]); // Datos de altas en plataforma por mes
  const [solicitudesPorUsuario, setSolicitudesPorUsuario] = useState([]);
  const [totalSolicitudes, setTotalSolicitudes] = useState(0);
  const [tiempoPromedio, setTiempoPromedio] = useState('0');
  const [finalizacionRate, setFinalizacionRate] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Colores para los gráficos
  const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d', '#ffc658', '#ff7300'];

  // Efecto para procesar los datos cuando cambian
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const response = await fetch(
          "https://script.google.com/macros/s/AKfycbz0W3WUYMl8lx0hDoRmMmOkwWZVWncbw0pO2OBJ8Lf6YKJB2zrQt3fW8MIoZMzKiJSzoQ/exec"
        );
        
        if (!response.ok) {
          throw new Error(`Error HTTP: ${response.status}`);
        }
        
        const responseData = await response.json();
        console.log('Datos recibidos:', responseData);
        
        // Verificar si responseData.data existe y es un array
        if (!responseData.data || !Array.isArray(responseData.data)) {
          throw new Error('Formato de datos inválido');
        }

        // Procesar los datos recibidos
        procesarDatos(responseData.data);
        setLoading(false);
        
      } catch (error) {
        console.error("Error al obtener datos:", error);
        setError(`Error al cargar los datos: ${error.message}`);
        setLoading(false);
        
        // Inicializar con valores por defecto
        setTotalSolicitudes(0);
        setSolicitudesPorTipo([]);
        setSolicitudesPorCiudad([]);
        setSolicitudesPorEstado([{ name: 'Sin datos', value: 0 }]);
        setSolicitudesPorUsuario([]);
        setChequesPorMes([]);
        setTarjetasAccesoPorMes([]);
        setAltasPlataformaPorMes([]);
      }
    };

    fetchData();
  }, []);

  // Función para procesar los datos
  const procesarDatos = (datos) => {
    try {
      // Validación inicial de datos
      if (!datos || !Array.isArray(datos)) {
        throw new Error('Datos inválidos');
      }

      // Establecer el total de solicitudes
      const total = datos.length;
      setTotalSolicitudes(total);
      console.log('Total de solicitudes:', total); // Para debuggear

      // Calcular tasa de finalización
      const finalizadas = datos.filter(item => item?.estado === "FINALIZADO").length;
      setFinalizacionRate(datos.length > 0 ? Math.round((finalizadas / datos.length) * 100) : 0);

      // Agrupar por tipo de solicitud con validación
      const solicitudesTipo = {};
      datos.forEach(item => {
        const descripcion = item?.descripcion || 'Sin especificar';
        solicitudesTipo[descripcion] = (solicitudesTipo[descripcion] || 0) + 1;
      });
      const solicitudesTipoArray = Object.keys(solicitudesTipo).map(key => ({
        name: key.length > 20 ? key.substring(0, 20) + '...' : key,
        value: solicitudesTipo[key]
      }));
      setSolicitudesPorTipo(solicitudesTipoArray);

      // Agrupar por ciudad (top 5)
      const solicitudesCiudad = {};
      datos.forEach(item => {
        if (solicitudesCiudad[item.ciudad]) {
          solicitudesCiudad[item.ciudad]++;
        } else {
          solicitudesCiudad[item.ciudad] = 1;
        }
      });
      const solicitudesCiudadArray = Object.keys(solicitudesCiudad)
        .map(key => ({ name: key, value: solicitudesCiudad[key] }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 5);
      setSolicitudesPorCiudad(solicitudesCiudadArray);

      // Agrupar por estado
      const estadosData = [
        { name: 'Finalizadas', value: finalizadas },
        { name: 'En Seguimiento', value: datos.length - finalizadas }
      ];
      setSolicitudesPorEstado(estadosData);

      // Agrupar por tipo de usuario
      const solicitudesUsuario = {};
      datos.forEach(item => {
        if (solicitudesUsuario[item.tipoUsuario]) {
          solicitudesUsuario[item.tipoUsuario]++;
        } else {
          solicitudesUsuario[item.tipoUsuario] = 1;
        }
      });
      const solicitudesUsuarioArray = Object.keys(solicitudesUsuario).map(key => ({
        name: key,
        value: solicitudesUsuario[key]
      }));
      setSolicitudesPorUsuario(solicitudesUsuarioArray);

      // Procesar datos por mes para cheques, tarjetas de acceso y altas en plataforma
      const chequesPorMesData = {};
      const tarjetasAccesoPorMesData = {};
      const altasPlataformaPorMesData = {};

      datos.forEach(item => {
        if (item.estado === "FINALIZADO") {
          const fecha = new Date(item.fecha);
          const mes = fecha.toLocaleString('es-ES', { month: 'long' });

          // Contar asignaciones de cheques
          if (item.descripcion === "ASIGNACION DE CHEQUES") {
            chequesPorMesData[mes] = (chequesPorMesData[mes] || 0) + 1;
          }

          // Contar tarjetas de acceso
          if (item.descripcion === "TARJETA DE ACCESO") {
            tarjetasAccesoPorMesData[mes] = (tarjetasAccesoPorMesData[mes] || 0) + 1;
          }

          // Contar altas en plataforma
          if (item.descripcion === "ALTA EN PLATAFORMA") {
            altasPlataformaPorMesData[mes] = (altasPlataformaPorMesData[mes] || 0) + 1;
          }
        }
      });

      // Convertir a arrays para las gráficas
      const chequesArray = Object.keys(chequesPorMesData).map(mes => ({
        name: mes.charAt(0).toUpperCase() + mes.slice(1),
        value: chequesPorMesData[mes]
      }));
      setChequesPorMes(chequesArray);

      const tarjetasAccesoArray = Object.keys(tarjetasAccesoPorMesData).map(mes => ({
        name: mes.charAt(0).toUpperCase() + mes.slice(1),
        value: tarjetasAccesoPorMesData[mes]
      }));
      setTarjetasAccesoPorMes(tarjetasAccesoArray);

      const altasPlataformaArray = Object.keys(altasPlataformaPorMesData).map(mes => ({
        name: mes.charAt(0).toUpperCase() + mes.slice(1),
        value: altasPlataformaPorMesData[mes]
      }));
      setAltasPlataformaPorMes(altasPlataformaArray);

      // Tiempo promedio ficticio (en un caso real se calcularía)
      setTiempoPromedio('2.5');
    } catch (error) {
      console.error("Error procesando datos:", error);
      setError("Error al procesar los datos");
    }
  };

  return (
    <div className="w-full p-4 bg-white rounded-lg shadow-lg">
      {loading ? (
        <div className="text-center p-4">
          <CircularProgress />
          <p className="mt-2">Cargando estadísticas...</p>
        </div>
      ) : error ? (
        <div className="text-center text-red-600 p-4">
          {error}
        </div>
      ) : (
        <>
          {/* Header con estadísticas principales */}
          <div className="mb-6">
            <h2 className="text-2xl font-bold mb-4 text-center text-blue-800">Estadísticas de Soporte</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-blue-50 p-4 rounded-lg text-center">
                <p className="text-sm text-gray-500">Total Solicitud</p>
                <p className="text-3xl font-bold text-blue-600">
                  {loading ? <CircularProgress size={20} /> : totalSolicitudes || 0}
                </p>
              </div>
              
              <div className="bg-green-50 p-4 rounded-lg text-center">
                <p className="text-sm text-gray-500">Tasa de Finalización</p>
                <p className="text-3xl font-bold text-green-600">{finalizacionRate}%</p>
              </div>
              
            </div>
          </div>
          
          {/* Gráficas */}
          <div className="grid grid-cols-1 md:grid-cols-1 gap-9">
            {/* Gráfica 1: Solicitudes por tipo */}
            <div className="bg-gray-50 p-9 rounded-lg">
              <h3 className="text-lg font-semibold mb-2">Tipos de Solicitud</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={solicitudesPorTipo}
                    layout="vertical"
                    margin={{ top: 5, right: 10, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      type="number" 
                      tick={{ fontSize: 12 }}
                    />
                    <YAxis 
                      type="category" 
                      dataKey="name" 
                      width={120}
                      tick={{ 
                        fontSize: 10,
                        width: 120,
                        angle: 0,
                        textAnchor: 'end',
                        tickFormatter: (value) => value.length > 20 ? `${value.substring(0, 20)}...` : value
                      }}
                    />
                    <Tooltip 
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #e5e7eb',
                        borderRadius: '6px',
                        padding: '8px',
                        fontSize: '10px'
                      }}
                      formatter={(value) => [value.toLocaleString(), 'Solicitudes']}
                    />
                    <Bar 
                      dataKey="value" 
                      fill="#8884d8"
                      radius={[0, 4, 4, 0]}
                      animationDuration={500}
                    >
                      {solicitudesPorTipo.map((entry, index) => (
                        <Cell 
                          key={`cell-${index}`} 
                          fill={COLORS[index % COLORS.length]} 
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            
            {/* Gráfica 2: Tendencia mensual de asignación de cheques */}
            <div className="bg-gray-50 p-4 rounded-lg">
              <h3 className="text-lg font-semibold mb-2">Tendencia de Asignación de Cheques</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chequesPorMes}
                    margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="name" 
                      tick={{ fontSize: 12, angle: -45, textAnchor: 'end' }}
                      height={60}
                    />
                    <YAxis 
                      tick={{ fontSize: 12 }}
                      label={{ 
                        value: 'Cheques por Mes', 
                        angle: -90, 
                        position: 'insideLeft',
                        style: { textAnchor: 'middle' }
                      }}
                    />
                    <Tooltip 
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #e5e7eb',
                        borderRadius: '6px',
                        padding: '8px'
                      }}
                      formatter={(value) => [`${value} cheques`, 'En el mes']}
                    />
                    <Legend />
                    <Line 
                      type="monotone" 
                      dataKey="value" 
                      name="Cheques Mensuales"
                      stroke="#2196F3" 
                      strokeWidth={2}
                      dot={{ fill: '#2196F3', r: 6 }}
                      activeDot={{ r: 8 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            
            {/* Gráfica 3: Tendencia mensual de tarjetas de acceso */}
            <div className="bg-gray-50 p-4 rounded-lg">
              <h3 className="text-lg font-semibold mb-2">Tendencia de Tarjetas de Acceso</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={tarjetasAccesoPorMes}
                    margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="name" 
                      tick={{ fontSize: 12, angle: -45, textAnchor: 'end' }}
                      height={60}
                    />
                    <YAxis 
                      tick={{ fontSize: 12 }}
                      label={{ 
                        value: 'Tarjetas por Mes', 
                        angle: -90, 
                        position: 'insideLeft',
                        style: { textAnchor: 'middle' }
                      }}
                    />
                    <Tooltip 
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #e5e7eb',
                        borderRadius: '6px',
                        padding: '8px'
                      }}
                      formatter={(value) => [`${value} tarjetas`, 'En el mes']}
                    />
                    <Legend />
                    <Line 
                      type="monotone" 
                      dataKey="value" 
                      name="Tarjetas Mensuales"
                      stroke="#FF8042" 
                      strokeWidth={2}
                      dot={{ fill: '#FF8042', r: 6 }}
                      activeDot={{ r: 8 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            
            {/* Gráfica 4: Tendencia mensual de altas en plataforma */}
            <div className="bg-gray-50 p-4 rounded-lg">
              <h3 className="text-lg font-semibold mb-2">Tendencia de Altas en Plataforma</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={altasPlataformaPorMes}
                    margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis 
                      dataKey="name" 
                      tick={{ fontSize: 12, angle: -45, textAnchor: 'end' }}
                      height={60}
                    />
                    <YAxis 
                      tick={{ fontSize: 12 }}
                      label={{ 
                        value: 'Altas por Mes', 
                        angle: -90, 
                        position: 'insideLeft',
                        style: { textAnchor: 'middle' }
                      }}
                    />
                    <Tooltip 
                      contentStyle={{
                        backgroundColor: '#fff',
                        border: '1px solid #e5e7eb',
                        borderRadius: '6px',
                        padding: '8px'
                      }}
                      formatter={(value) => [`${value} altas`, 'En el mes']}
                    />
                    <Legend />
                    <Line 
                      type="monotone" 
                      dataKey="value" 
                      name="Altas Mensuales"
                      stroke="#00C49F" 
                      strokeWidth={2}
                      dot={{ fill: '#00C49F', r: 6 }}
                      activeDot={{ r: 8 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
            
            {/* Gráfica 5: Ciudades más frecuentes */}
            <Card className="bg-gray-50">
              <CardHeader>
                <CardTitle>Top 5 Ciudades</CardTitle>
                <CardDescription>Solicitudes por ubicación</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={solicitudesPorCiudad}
                      margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="name"
                        tickLine={false}
                        tickMargin={10}
                        axisLine={false}
                      />
                      <YAxis />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#fff',
                          border: '1px solid #e5e7eb',
                          borderRadius: '6px',
                          padding: '8px'
                        }}
                      />
                      <Bar 
                        dataKey="value" 
                        fill="var(--primary)"
                        radius={[4, 4, 0, 0]}
                      >
                        <LabelList
                          dataKey="value"
                          position="top"
                          offset={12}
                          fill="#374151"
                          fontSize={12}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
              <CardFooter className="flex-col items-start gap-2 text-sm">
                <div className="text-muted-foreground">
                  Total de solicitudes por ciudad
                </div>
              </CardFooter>
            </Card>
            
            {/* Gráfica 6: Por tipo de usuario */}
            <div className="bg-gray-50 p-4 rounded-lg">
              <h3 className="text-lg font-semibold mb-2">Solicitudes por Usuario</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={solicitudesPorUsuario}
                    margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="value" fill="#ffc658">
                      {solicitudesPorUsuario.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default EstadisticasRegistros;