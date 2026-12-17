import React, { useEffect, useState } from "react";
import {
  QrCode,
  Download,
  Copy,
  Check,
  ImagePlus,
  X,
  Building2,
  User,
} from "lucide-react";
import { renderStyledQrDataUrl } from "../utils/styledQr";

const BASE_URLS = {
  psicofarma: "https://www.psicofarma.tech/vcard/index.php?view=vcadmin&link=",
  biogentec: "https://www.biogentec.com.mx/vcard/index.php?view=vcadmin&link=",
};

const Dashboard = () => {
  const [text, setText] = useState("");
  const [qrColor, setQrColor] = useState("#000000");
  const [domain, setDomain] = useState("psicofarma");
  const [logo, setLogo] = useState("");
  const [logoName, setLogoName] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const trimmed = text.trim();
  const fullURL = trimmed ? `${BASE_URLS[domain]}${trimmed}` : "";

  useEffect(() => {
    if (!fullURL) {
      setQrDataUrl("");
      return;
    }

    let cancelled = false;
    renderStyledQrDataUrl({
      data: fullURL,
      width: 340,
      height: 340,
      margin: 30,
      color: qrColor,
      logo,
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl("");
      });

    return () => {
      cancelled = true;
    };
  }, [fullURL, qrColor, logo]);

  const handleLogoUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setLogoName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => setLogo(String(e.target?.result || ""));
    reader.readAsDataURL(file);
  };

  const handleClearLogo = () => {
    setLogo("");
    setLogoName("");
  };

  const handleCopyUrl = () => {
    if (!fullURL) return;
    navigator.clipboard.writeText(fullURL);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `QR.${trimmed || "code"}.png`;
    link.click();
  };

  return (
    <div className="max-w-7xl mx-auto text-[#F4F4F5] space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#232326] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center text-blue-400">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F4F4F5]">
              QR Tarjetas
            </h1>
            <p className="text-xs md:text-sm text-[#A1A1AA]">
              Generación de código QR estilizado para Psicofarma y Biogentec
            </p>
          </div>
        </div>
      </div>

      {/* Layout de 2 columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controles */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-5">
            {/* Empresa */}
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2">
                Empresa
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: "psicofarma", label: "Psicofarma" },
                  { id: "biogentec", label: "Biogentec" },
                ].map((opt) => {
                  const active = domain === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDomain(opt.id)}
                      className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-medium transition-colors ${
                        active
                          ? "bg-[#27272A] border-blue-500 text-white"
                          : "bg-[#141416] border-[#2E2E32] text-[#A1A1AA] hover:text-[#F4F4F5] hover:border-[#3F3F46]"
                      }`}
                    >
                      <Building2 className="w-4 h-4" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Usuario */}
            <div>
              <label
                htmlFor="vcardUser"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2"
              >
                Identificador / Usuario
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="vcardUser"
                  type="text"
                  placeholder="Ejemplo: manuel.lopez"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  className="w-full bg-[#141416] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg pl-9 pr-9 py-2.5 text-sm text-[#F4F4F5] placeholder-[#71717A] transition-colors"
                />
                {text && (
                  <button
                    type="button"
                    onClick={() => setText("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#F4F4F5] p-0.5"
                    aria-label="Limpiar usuario"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Color y Logo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2">
                  Color del QR
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    type="color"
                    value={qrColor}
                    onChange={(e) => setQrColor(e.target.value)}
                    className="h-10 w-14 bg-[#141416] border border-[#2E2E32] rounded-lg cursor-pointer p-1"
                  />
                  <span className="text-xs font-mono text-[#A1A1AA] bg-[#141416] border border-[#2E2E32] px-2.5 py-2 rounded-lg">
                    {qrColor}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2">
                  Logo (opcional)
                </label>
                {logo ? (
                  <div className="flex items-center justify-between gap-2 bg-[#141416] border border-[#2E2E32] rounded-lg px-3 py-2">
                    <span className="text-xs text-[#E4E4E7] truncate">
                      {logoName || "Logo cargado"}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearLogo}
                      className="text-[#71717A] hover:text-red-400 shrink-0"
                      title="Quitar logo"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <label className="cursor-pointer flex items-center justify-center gap-2 bg-[#141416] hover:bg-[#232326] border border-[#2E2E32] rounded-lg px-3 py-2.5 text-xs font-medium text-[#E4E4E7] transition-colors">
                    <ImagePlus className="w-4 h-4 text-[#A1A1AA]" />
                    <span>Subir imagen</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* URL generada */}
            {fullURL && (
              <div className="bg-[#141416] border border-[#2E2E32] rounded-lg p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                    Enlace destino
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? "Copiado" : "Copiar"}</span>
                  </button>
                </div>
                <p className="text-xs font-mono text-[#E4E4E7] break-all">
                  {fullURL}
                </p>
              </div>
            )}

            {/* Descargar */}
            <button
              type="button"
              onClick={handleDownload}
              disabled={!qrDataUrl}
              className={`w-full py-2.5 px-4 rounded-lg font-medium text-sm flex items-center justify-center gap-2 transition-colors ${
                qrDataUrl
                  ? "bg-blue-600 hover:bg-blue-500 text-white"
                  : "bg-[#27272A] text-[#71717A] cursor-not-allowed"
              }`}
            >
              <Download className="w-4 h-4" />
              <span>Descargar código QR</span>
            </button>
          </div>
        </div>

        {/* Vista previa */}
        <div className="lg:col-span-7">
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Vista previa
              </h2>
              <span className="text-xs px-2 py-0.5 rounded border bg-[#141416] border-[#2E2E32] text-[#A1A1AA]">
                {domain === "psicofarma" ? "Psicofarma" : "Biogentec"}
              </span>
            </div>

            <div className="bg-[#141416] border border-[#2E2E32] rounded-xl min-h-[380px] p-6 flex items-center justify-center">
              {qrDataUrl ? (
                <div className="bg-white p-2 rounded-xl shadow-xl">
                  <img
                    src={qrDataUrl}
                    alt={`QR ${trimmed}`}
                    className="w-72 h-72 object-contain"
                  />
                </div>
              ) : (
                <div className="text-center space-y-2 text-[#71717A]">
                  <QrCode className="w-10 h-10 mx-auto opacity-40" />
                  <p className="text-sm">
                    Escribe un identificador para generar el código QR estilizado.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
