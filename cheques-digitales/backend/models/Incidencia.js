const mongoose = require("mongoose");

// Función para formatear la fecha en YYYY-MM-DD
const formatDate = () => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const incidenciaSchema = new mongoose.Schema({
  fecha: { type: String, default: formatDate },
  usuario: { type: String, required: true },
  tipoUsuario: { type: String, required: true },
  ruta: { type: String },
  descripcion: { type: String, required: true },
  estado: { type: String, required: true },
  ciudad: { type: String, required: true },
  observaciones: { type: String },
}, { timestamps: false });

module.exports = mongoose.model("Incidencia", incidenciaSchema);
