import React, { useState, useRef, useEffect } from "react";
import {
  BadgeCheck,
  Download,
  Copy,
  Check,
  ExternalLink,
  User,
  KeyRound,
  Hash,
  AlertCircle,
} from "lucide-react";
import baseImage from "../assets/base.png";
import { renderStyledQrDataUrl } from "../utils/styledQr";

const TarjetaAcceso = () => {
  const [clientId, setClientId] = useState("");
  const [qrText, setQrText] = useState("");
  const [passwordText, setPasswordText] = useState("");
  const [generatedLink, setGeneratedLink] = useState("");
  const [generatedDoctorName, setGeneratedDoctorName] = useState("");
  const [generatedPassword, setGeneratedPassword] = useState("");
  const [lastClientId, setLastClientId] = useState("");
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef(null);

  const qrSize = 480;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    const imageElement = new Image();
    imageElement.src = baseImage;
    imageElement.onload = () => {
      canvas.width = imageElement.width;
      canvas.height = imageElement.height;
      context.drawImage(imageElement, 0, 0);
    };
  }, []);

  const generateQRCode = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg("");

    const trimmedId = clientId.trim();
    if (!trimmedId) {
      setErrorMsg("Ingresa el Id Médico para generar la tarjeta de acceso.");
      return;
    }

    setGenerating(true);
    try {
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");

      const url = `https://doctorcercademi.com.mx/vcard/?view=medvcard&client_id=${encodeURIComponent(
        trimmedId
      )}`;

      const styledQrDataUrl = await renderStyledQrDataUrl({
        data: url,
        width: qrSize,
        height: qrSize,
        margin: 20,
      });

      const qrImage = new Image();
      qrImage.src = styledQrDataUrl;
      await new Promise((resolve, reject) => {
        qrImage.onload = resolve;
        qrImage.onerror = reject;
      });

      const imageElement = new Image();
      imageElement.src = baseImage;
      await new Promise((resolve, reject) => {
        imageElement.onload = resolve;
        imageElement.onerror = reject;
      });

      canvas.width = imageElement.width;
      canvas.height = imageElement.height;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(imageElement, 0, 0);
      context.drawImage(qrImage, 65, 186, qrSize, qrSize);

      if (qrText.trim()) {
        context.font = "bold 40px Poppins, Inter, sans-serif";
        context.fillStyle = "#000000";
        context.textAlign = "center";
        context.fillText(qrText.trim(), canvas.width / 2, 186 + qrSize + 80);
      }

      if (passwordText.trim()) {
        context.font = "bold 30px Poppins, Inter, sans-serif";
        context.fillStyle = "#FF0000";
        context.textAlign = "center";
        context.fillText(
          passwordText.trim(),
          canvas.width / 2,
          186 + qrSize + 150
        );
      }

      setGeneratedLink(url);
      setGeneratedDoctorName(qrText.trim());
      setGeneratedPassword(passwordText.trim());
      setLastClientId(trimmedId);

      setClientId("");
      setQrText("");
      setPasswordText("");
    } catch (error) {
      setErrorMsg(
        error?.message || "No se pudo generar la tarjeta de acceso."
      );
    } finally {
      setGenerating(false);
    }
  };

  const downloadImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataURL = canvas.toDataURL("image/png");
    const link = document.createElement("a");
    link.href = dataURL;
    link.download = lastClientId
      ? `tarjeta_acceso_${lastClientId}.png`
      : "tarjeta_acceso.png";
    link.click();
  };

  const handleCopyLink = () => {
    if (!generatedLink) return;
    navigator.clipboard.writeText(generatedLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const inputClass =
    "w-full bg-[#141416] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg pl-9 pr-3 py-2.5 text-sm text-[#F4F4F5] placeholder-[#71717A] transition-colors";

  return (
    <div className="max-w-7xl mx-auto text-[#F4F4F5] space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#232326] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center text-blue-400">
            <BadgeCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F4F4F5]">
              Tarjetas de Acceso
            </h1>
            <p className="text-xs md:text-sm text-[#A1A1AA]">
              ID de acceso a plataforma con QR estilizado
            </p>
          </div>
        </div>
      </div>

      {/* Layout de 2 columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: formulario y detalles */}
        <div className="lg:col-span-5 space-y-4">
          <form
            onSubmit={generateQRCode}
            className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4"
          >
            <div>
              <label
                htmlFor="clientId"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2"
              >
                Id Médico
              </label>
              <div className="relative">
                <Hash className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="clientId"
                  type="text"
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  placeholder="Ej. 12345"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="doctorName"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2"
              >
                Nombre del Doctor
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="doctorName"
                  type="text"
                  value={qrText}
                  onChange={(e) => setQrText(e.target.value)}
                  placeholder="Dr. Juan Pérez"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="accessPassword"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2"
              >
                Password
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="accessPassword"
                  type="text"
                  value={passwordText}
                  onChange={(e) => setPasswordText(e.target.value)}
                  placeholder="Clave de acceso"
                  className={inputClass}
                />
              </div>
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="submit"
                disabled={generating}
                className={`w-full py-2.5 px-4 rounded-lg font-medium text-sm transition-colors ${
                  generating
                    ? "bg-[#27272A] text-[#71717A] cursor-not-allowed"
                    : "bg-blue-600 hover:bg-blue-500 text-white"
                }`}
              >
                {generating ? "Generando..." : "Generar Tarjeta de Acceso"}
              </button>

              <button
                type="button"
                onClick={downloadImage}
                className="w-full py-2.5 px-4 rounded-lg font-medium text-sm flex items-center justify-center gap-2 bg-[#141416] hover:bg-[#232326] border border-[#2E2E32] text-[#E4E4E7] transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Descargar Tarjeta PNG</span>
              </button>
            </div>
          </form>

          {/* Detalles generados */}
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Detalles de la tarjeta
              </h2>
              {generatedLink && (
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? "Copiado" : "Copiar link"}</span>
                </button>
              )}
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="bg-[#141416] border border-[#2E2E32] rounded-lg p-3">
                <span className="block text-[#71717A] mb-1">Link de usuario</span>
                {generatedLink ? (
                  <a
                    href={generatedLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-mono text-blue-400 hover:text-blue-300 break-all"
                  >
                    <span>{generatedLink}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                ) : (
                  <span className="text-[#71717A]">Sin generar todavía</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="bg-[#141416] border border-[#2E2E32] rounded-lg p-3">
                  <span className="block text-[#71717A] mb-0.5">
                    Nombre del Doctor
                  </span>
                  <span className="text-[#F4F4F5] font-medium">
                    {generatedDoctorName || "—"}
                  </span>
                </div>
                <div className="bg-[#141416] border border-[#2E2E32] rounded-lg p-3">
                  <span className="block text-[#71717A] mb-0.5">Password</span>
                  <span className="text-[#F4F4F5] font-mono">
                    {generatedPassword || "—"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Columna derecha: vista previa del canvas */}
        <div className="lg:col-span-7">
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Vista previa en vivo
              </h2>
              <span
                className={`text-xs px-2 py-0.5 rounded border ${
                  generatedLink
                    ? "bg-blue-500/10 border-blue-500/30 text-blue-400"
                    : "bg-[#141416] border-[#2E2E32] text-[#A1A1AA]"
                }`}
              >
                {generatedLink ? "Tarjeta generada" : "Plantilla base"}
              </span>
            </div>

            <div className="bg-[#141416] border border-[#2E2E32] rounded-xl p-4 md:p-6 flex items-center justify-center overflow-auto">
              <canvas
                ref={canvasRef}
                className="max-w-full max-h-[540px] h-auto rounded-lg shadow-2xl"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TarjetaAcceso;
