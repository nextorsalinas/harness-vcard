require("dotenv").config();
const express = require("express");
const mysql = require("mysql2"); // Asegúrate de usar mysql2
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// Configurar conexión a MySQL (usando mysql2)
const db = mysql.createConnection({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: 3306, // Puerto MySQL en HostGator
});

// Conectar a la base de datos
db.connect((err) => {
  if (err) {
    console.error("❌ Error al conectar a MySQL:", err.message);
  } else {
    console.log("✅ Conectado a la base de datos MySQL en HostGator");
  }
});

// Endpoint para obtener todas las incidencias
app.get("/incidencias", (req, res) => {
  db.query("SELECT * FROM incidencias", (err, results) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(results);
  });
});

// Iniciar servidor en el puerto 5000
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
});
