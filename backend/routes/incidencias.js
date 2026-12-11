const express = require("express");
const router = express.Router();
const Incidencia = require("../models/Incidencia");
const { Parser } = require('json2csv');

// Ruta POST para registrar incidencias

router.post("/", async (req, res) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      return res.status(400).json({ error: "El cuerpo de la solicitud está vacío" });
    }

    const { usuario, tipoUsuario, descripcion, estado, ciudad } = req.body;
    const camposObligatorios = { usuario, tipoUsuario, descripcion, estado, ciudad };
    const camposFaltantes = Object.keys(camposObligatorios).filter(
      (campo) => !camposObligatorios[campo]
    );

    if (camposFaltantes.length > 0) {
      return res.status(400).json({
        error: "Campos obligatorios faltantes",
        camposFaltantes,
      });
    }

    // No es necesario agregar la fecha manualmente, el modelo lo hace automáticamente
    const nuevaIncidencia = new Incidencia({
      ...req.body, // Se pasan los datos del cuerpo de la solicitud
    });

    // Revisa el contenido de la incidencia antes de guardarla
    console.log('Incidencia a guardar:', nuevaIncidencia);

    const incidenciaGuardada = await nuevaIncidencia.save();

    res.status(201).json({
      message: "Incidencia registrada con éxito",
      data: incidenciaGuardada,
    });
  } catch (error) {
    console.error("Error al registrar la incidencia:", error);
    res.status(error.name === "ValidationError" ? 400 : 500).json({
      error: error.name === "ValidationError" ? "Error de validación" : "Hubo un error al registrar la incidencia",
      detalles: error.message,
    });
  }
});


router.get("/descargar", async (req, res) => {
  try {
    // Obtener todas las incidencias de la base de datos
    const incidencias = await Incidencia.find({});

    // Definir los campos que quieres incluir en el CSV
    const fields = ['fecha','usuario', 'ruta', 'tipoUsuario', 'descripcion', 'estado', 'ciudad','observaciones' ];
    const json2csvParser = new Parser({ fields });
    const csv = json2csvParser.parse(incidencias);

    // Configurar la respuesta para descargar el archivo CSV
    res.header('Content-Type', 'text/csv');
    res.attachment('incidencias.csv');
    res.send(csv);
  } catch (error) {
    console.error("Error al generar el CSV:", error);
    res.status(500).json({
      error: "Hubo un error al generar el CSV. Intenta de nuevo.",
      detalles: error.message,
    });
  }
});

module.exports = router;