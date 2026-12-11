import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Download, Volume2, Settings, Loader2 } from 'lucide-react';

const TextoVoz = () => {
  const [texto, setTexto] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [audioUrl, setAudioUrl] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState('');
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0.0);
  const [volume, setVolume] = useState(1.0);
  const [error, setError] = useState('');
  const [voicesLatino, setVoicesLatino] = useState([]);
  const [backendUrl, setBackendUrl] = useState('');

  const audioRef = useRef(null);

  useEffect(() => {
    // Verificar y establecer la URL del backend
    const envUrl = import.meta.env.VITE_BACKEND_URL;
    if (!envUrl) {
      console.error('VITE_BACKEND_URL no está definida en las variables de entorno');
      setError('Error de configuración: URL del backend no definida');
    }
    setBackendUrl(envUrl);
    
    // Limpiar audio URL
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    // Cargar voces del backend solo si backendUrl está definida
    if (!backendUrl) return;

    const fetchVoices = async () => {
      try {
        const res = await fetch(`${backendUrl}/api/list-voices`);
        if (!res.ok) {
          throw new Error(`Error ${res.status}: ${res.statusText}`);
        }
        const data = await res.json();
        setVoicesLatino(data);
        
        // Seleccionar la primera voz disponible si aún no hay selección
        if (data.length > 0 && !selectedVoice) {
          setSelectedVoice(data[0].id);
        }
      } catch (e) {
        console.error("No se pudieron cargar las voces:", e.message);
        setError('Error al cargar las voces disponibles. Usando voces predeterminadas.');
        
        // Fallback con voces básicas
        const fallbackVoices = [
          { id: 'es-ES-Standard-A', name: 'Español España Femenino', gender: 'FEMALE', languageCode: 'es-ES' },
          { id: 'es-ES-Standard-B', name: 'Español España Masculino', gender: 'MALE', languageCode: 'es-ES' },
          { id: 'es-US-Standard-A', name: 'Español EUA Femenino', gender: 'FEMALE', languageCode: 'es-US' },
          { id: 'es-US-Standard-B', name: 'Español EUA Masculino', gender: 'MALE', languageCode: 'es-US' }
        ];
        
        setVoicesLatino(fallbackVoices);
        
        // Seleccionar la primera voz del fallback
        if (!selectedVoice) {
          setSelectedVoice(fallbackVoices[0].id);
        }
      }
    };
    
    fetchVoices();
  }, [backendUrl, selectedVoice]);

  const synthesizeText = async () => {
    if (!backendUrl) {
      setError('URL del backend no configurada. Verifica las variables de entorno.');
      return;
    }

    if (!texto.trim()) {
      setError('Por favor ingresa un texto para sintetizar');
      return;
    }

    if (!selectedVoice) {
      setError('Por favor selecciona una voz primero');
      return;
    }

    setIsLoading(true);
    setError('');
    setAudioUrl(null);

    try {
      const voice = voicesLatino.find(v => v.id === selectedVoice);
      if (!voice) throw new Error('Voz seleccionada no válida.');

      // Limitar texto a 5000 caracteres (límite de Google TTS)
      const textoLimitado = texto.substring(0, 5000);

      const response = await fetch(`${backendUrl}/api/text-to-speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textoLimitado,
          voice: {
            languageCode: voice.languageCode,
            name: voice.id,
            ssmlGender: voice.gender
          },
          audioConfig: {
            audioEncoding: 'MP3',
            speakingRate: speed,
            pitch: pitch,
            volumeGainDb: volume > 0 ? 20 * Math.log10(volume) : -96 // -96dB = silencio
          }
        })
      });

      // Manejo mejorado de errores HTTP
      if (!response.ok) {
        let errorMessage = `Error ${response.status}: ${response.statusText}`;
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorMessage;
        } catch {}
        throw new Error(errorMessage);
      }

      const audioBlob = await response.blob();
      const url = URL.createObjectURL(audioBlob);
      setAudioUrl(url);
    } catch (error) {
      console.error('Error en synthesizeText:', error);
      setError(`Error al generar audio: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePlayPause = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        audioRef.current.play().catch(e => {
          console.error('Error al reproducir audio:', e);
          setError('Error al reproducir el audio. Prueba descargándolo.');
        });
      }
    }
  };

  const handleDownload = () => {
    if (audioUrl) {
      const a = document.createElement('a');
      a.href = audioUrl;
      a.download = `voz-${selectedVoice}-${Date.now()}.mp3`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const previewVoice = (voiceId) => {
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance('Hola, esta es una vista previa de mi voz');
      utterance.lang = voiceId.includes('US') ? 'es-US' : 'es-ES';
      utterance.rate = speed;
      utterance.pitch = pitch;
      utterance.volume = volume;
      speechSynthesis.speak(utterance);
    }
  };

  const selected = voicesLatino.find(v => v.id === selectedVoice);

  return (
    <div className="max-w-4xl mx-auto p-6 bg-white rounded-lg shadow-lg">
      <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2 mb-2">
        <Volume2 className="w-6 h-6" />
        Texto a Voz
      </h2>
      <p className="text-gray-600 mb-6">Convierte texto en audio con voces naturales de Google Cloud</p>

      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Escribe aquí el texto..."
        className="w-full h-32 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 mb-2 resize-none"
        maxLength={5000}
      />
      <div className="text-right text-sm text-gray-500 mb-4">
        {texto.length}/5000 caracteres
      </div>

      <button
        onClick={() => setShowSettings(!showSettings)}
        className="flex items-center gap-2 text-sm text-gray-700 hover:text-blue-600 mb-4"
      >
        <Settings className="w-4 h-4" />
        Configuración de voz
      </button>

      {showSettings && (
        <div className="bg-gray-50 p-4 rounded-lg space-y-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Seleccionar voz
            </label>
            {voicesLatino.length > 0 ? (
              <select
                value={selectedVoice}
                onChange={(e) => setSelectedVoice(e.target.value)}
                className="w-full p-2 border rounded-lg"
              >
                {voicesLatino.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.languageCode})
                  </option>
                ))}
              </select>
            ) : (
              <div className="bg-red-100 border border-red-300 text-red-700 p-3 rounded-lg">
                No hay voces disponibles. Verifica la configuración de Google Cloud.
              </div>
            )}
            <button
              onClick={() => selectedVoice && previewVoice(selectedVoice)}
              disabled={!selectedVoice}
              className={`mt-2 px-3 py-1 text-sm rounded-lg ${selectedVoice ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}
            >
              Vista previa (solo navegador)
            </button>
            <p className="text-xs text-gray-500 italic mt-1">
              * La vista previa usa voces del navegador. Puede diferir del audio generado.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Velocidad: {speed.toFixed(1)}x
              </label>
              <input 
                type="range" 
                min="0.25" 
                max="4.0" 
                step="0.25" 
                value={speed}
                onChange={(e) => setSpeed(parseFloat(e.target.value))}
                className="w-full" 
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Tono: {pitch.toFixed(1)}
              </label>
              <input 
                type="range" 
                min="-20" 
                max="20" 
                step="1" 
                value={pitch}
                onChange={(e) => setPitch(parseFloat(e.target.value))}
                className="w-full" 
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Volumen: {Math.round(volume * 100)}%
              </label>
              <input 
                type="range" 
                min="0" 
                max="1" 
                step="0.1" 
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="w-full" 
              />
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3 mb-4">
        <button
          onClick={synthesizeText}
          disabled={isLoading || !texto.trim() || !backendUrl || !selectedVoice}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Generando...
            </>
          ) : (
            <>
              <Volume2 className="w-4 h-4" /> Generar Audio
            </>
          )}
        </button>

        {audioUrl && (
          <>
            <button
              onClick={handlePlayPause}
              className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-4 h-4" /> Pausar
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" /> Reproducir
                </>
              )}
            </button>
            <button
              onClick={handleDownload}
              className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700"
            >
              <Download className="w-4 h-4" /> Descargar
            </button>
          </>
        )}
      </div>

      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onEnded={() => setIsPlaying(false)}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onError={(e) => {
            console.error('Error en reproductor de audio:', e);
            setError('Error al reproducir el audio. Prueba descargándolo.');
          }}
          controls
          className="w-full mb-4"
        />
      )}

      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg mb-4">
          {error}
        </div>
      )}

      {selected && (
        <div className="bg-blue-50 p-4 rounded-lg text-blue-800">
          <strong>Voz seleccionada:</strong> {selected.name} - {selected.languageCode}
        </div>
      )}

      {!backendUrl && (
        <div className="bg-yellow-100 border border-yellow-400 text-yellow-700 px-4 py-3 rounded-lg mb-4">
          <strong>Advertencia:</strong> La URL del backend no está configurada. 
          Asegúrate de tener una variable VITE_BACKEND_URL en tu archivo .env
        </div>
      )}
    </div>
  );
};

export default TextoVoz;