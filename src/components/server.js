require('dotenv').config();
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const { TextToSpeechClient } = require('@google-cloud/text-to-speech');

// --- Verificación de credenciales ---
const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

// Verificar si se definió la variable de entorno
if (!credentialsPath) {
  console.error('\n❌ ERROR: La variable de entorno GOOGLE_APPLICATION_CREDENTIALS no está definida.');
  console.error('Asegúrate de tener un archivo .env con esta línea:');
  console.error('GOOGLE_APPLICATION_CREDENTIALS=./google-credentials.json\n');
  process.exit(1);
}

// Verificar si existe el archivo
if (!fs.existsSync(credentialsPath)) {
  console.error(`\n❌ ERROR: No se encontró el archivo de credenciales en: ${credentialsPath}`);
  console.error('Verifica que el archivo exista y que la ruta en .env sea correcta.\n');
  process.exit(1);
}

console.log(`\n✅ Credenciales encontradas en: ${credentialsPath}`);
console.log('Inicializando cliente de Google Cloud...\n');

// --- Inicializar servidor ---
const app = express();
const port = process.env.PORT || 3001;

// CORS para permitir peticiones del frontend
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173'
}));
app.use(express.json());

// Cliente de Google
let client;
try {
  client = new TextToSpeechClient();
  console.log('✅ Cliente de Google Text-to-Speech inicializado correctamente.\n');
} catch (error) {
  console.error('❌ Error al inicializar el cliente:', error);
  process.exit(1);
}

// --- Endpoint ---
app.post('/api/text-to-speech', async (req, res) => {
  const { text, voice, audioConfig } = req.body;

  if (!text || !voice || !audioConfig) {
    return res.status(400).json({ error: 'Faltan parámetros requeridos: text, voice, audioConfig.' });
  }

  const request = {
    input: { text },
    voice,
    audioConfig
  };

  try {
    const [response] = await client.synthesizeSpeech(request);
    res.set('Content-Type', 'audio/mpeg');
    res.send(response.audioContent);
  } catch (error) {
    console.error('❌ Error al sintetizar voz:', error);
    res.status(500).json({ error: 'Error al generar el audio.' });
  }
});

// --- Iniciar servidor ---
app.listen(port, () => {
  console.log(`🚀 Servidor de Text-to-Speech escuchando en http://localhost:${port}\n`);
});
