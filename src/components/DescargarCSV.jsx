import React from "react";
import axios from "axios";
import { Button } from "@mui/material";

const DescargarCSV = () => {
  const handleDescargarCSV = async () => {
    try {
      // Hacer la solicitud al backend para obtener el archivo CSV
      const response = await axios.get("http://localhost:5000/api/incidencias/descargar", {
        responseType: "blob", // Especificar que la respuesta es un archivo
      });

      // Crear un enlace para descargar el archivo
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", "incidencias.csv");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (error) {
      console.error("Error al descargar el CSV:", error);
    }
  };

  return (
    <Button variant="contained" color="primary" onClick={handleDescargarCSV}>
      Descargar CSV
    </Button>
  );
};

export default DescargarCSV;