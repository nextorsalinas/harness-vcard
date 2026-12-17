import React, { useState, useEffect } from "react";
import {
  QrCode,
  MessageCircle,
  Globe,
  Contact,
  Download,
  ImagePlus,
  X,
  Info,
  AlertCircle,
} from "lucide-react";
import { renderStyledQrDataUrl } from "../utils/styledQr";

const Folios = () => {
  const [qrType, setQrType] = useState("whatsapp");
  const [whatsappData, setWhatsappData] = useState({
    phone: "",
    message: "",
  });
  const [webData, setWebData] = useState({
    url: "",
    branded: false,
    logoUrl: "",
  });
  const [vcardData, setVcardData] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    company: "",
    title: "",
  });
  const [fileName, setFileName] = useState("");
  const [generatedQr, setGeneratedQr] = useState(null);
  const [qrColor, setQrColor] = useState("#000000");
  const [logoImg, setLogoImg] = useState(null);
  const [logoName, setLogoName] = useState("");
  const [styledQrUrl, setStyledQrUrl] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!generatedQr?.downloadData) {
      setStyledQrUrl("");
      return;
    }

    let cancelled = false;
    const centerLogo =
      logoImg ||
      (generatedQr.type === "branded-web" ? generatedQr.logoUrl : "") ||
      "";

    renderStyledQrDataUrl({
      data: generatedQr.downloadData,
      width: 300,
      height: 300,
      margin: 30,
      color: qrColor,
      logo: centerLogo,
    })
      .then((url) => {
        if (!cancelled) setStyledQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setStyledQrUrl("");
      });

    return () => {
      cancelled = true;
    };
  }, [generatedQr, qrColor, logoImg]);

  const handleWhatsappSubmit = (e) => {
    e.preventDefault();
    setErrorMsg("");
    if (!whatsappData.phone || !whatsappData.message.trim()) {
      setErrorMsg("Por favor completa teléfono y mensaje.");
      return;
    }
    const formattedPhone = `52${whatsappData.phone}`;
    const whatsappUrl = `https://wa.me/${formattedPhone}?text=${encodeURIComponent(
      whatsappData.message
    )}`;
    setGeneratedQr({
      type: "whatsapp",
      data: whatsappUrl,
      downloadData: whatsappUrl,
    });
  };

  const handleWebSubmit = (e) => {
    e.preventDefault();
    setErrorMsg("");
    if (!webData.url.trim()) {
      setErrorMsg("Por favor ingresa una URL válida.");
      return;
    }
    setGeneratedQr({
      type: webData.branded ? "branded-web" : "web",
      data: webData.url.trim(),
      downloadData: webData.url.trim(),
      logoUrl: webData.logoUrl.trim(),
    });
  };

  const handleVcardSubmit = (e) => {
    e.preventDefault();
    setErrorMsg("");
    if (!vcardData.firstName.trim() || !vcardData.phone.trim()) {
      setErrorMsg("Por favor completa al menos nombre y teléfono.");
      return;
    }

    const vcard = `BEGIN:VCARD
VERSION:3.0
N:${vcardData.lastName};${vcardData.firstName}
FN:${vcardData.firstName} ${vcardData.lastName}
ORG:${vcardData.company}
TITLE:${vcardData.title}
TEL;TYPE=WORK,VOICE:${vcardData.phone}
EMAIL:${vcardData.email}
END:VCARD`;

    setGeneratedQr({
      type: "vcard",
      data: vcard,
      downloadData: vcard,
    });
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => setLogoImg(String(ev.target?.result || ""));
    reader.readAsDataURL(file);
  };

  const handleClearLogo = () => {
    setLogoImg(null);
    setLogoName("");
  };

  const downloadQRCode = () => {
    if (!styledQrUrl) {
      setErrorMsg("Primero genera un código QR.");
      return;
    }
    const cleanName = (fileName || `qr-${generatedQr?.type || "codigo"}`)
      .trim()
      .replace(/\.png$/i, "");

    const link = document.createElement("a");
    link.href = styledQrUrl;
    link.download = `${cleanName}.png`;
    link.click();
  };

  const inputClass =
    "w-full bg-[#141416] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg px-3 py-2 text-sm text-[#F4F4F5] placeholder-[#71717A] transition-colors";

  const renderFormByType = () => {
    switch (qrType) {
      case "whatsapp":
        return (
          <form onSubmit={handleWhatsappSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="phone"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
              >
                Teléfono WhatsApp (10 dígitos MX)
              </label>
              <input
                type="text"
                id="phone"
                value={whatsappData.phone}
                onChange={(e) => {
                  const onlyNums = e.target.value.replace(/[^\d]/g, "");
                  if (onlyNums.length <= 10) {
                    setWhatsappData({ ...whatsappData, phone: onlyNums });
                  }
                }}
                placeholder="5512345678"
                className={inputClass}
                maxLength={10}
                required
              />
            </div>
            <div>
              <label
                htmlFor="message"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
              >
                Mensaje prellenado
              </label>
              <textarea
                id="message"
                value={whatsappData.message}
                onChange={(e) =>
                  setWhatsappData({ ...whatsappData, message: e.target.value })
                }
                placeholder="Hola, me gustaría más información..."
                className={`${inputClass} resize-y`}
                rows={3}
                required
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Generar QR WhatsApp
            </button>
          </form>
        );

      case "web":
        return (
          <form onSubmit={handleWebSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="url"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
              >
                URL del sitio web
              </label>
              <input
                type="url"
                id="url"
                value={webData.url}
                onChange={(e) =>
                  setWebData({ ...webData, url: e.target.value })
                }
                placeholder="https://ejemplo.com"
                className={inputClass}
                required
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-[#E4E4E7] cursor-pointer">
              <input
                type="checkbox"
                checked={webData.branded}
                onChange={(e) =>
                  setWebData({ ...webData, branded: e.target.checked })
                }
                className="rounded border-[#3F3F46] bg-[#141416] text-blue-600"
              />
              <span>Branded QR (usar logo por URL)</span>
            </label>

            {webData.branded && (
              <div>
                <label
                  htmlFor="logoUrl"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
                >
                  URL de la imagen del logo
                </label>
                <input
                  type="url"
                  id="logoUrl"
                  value={webData.logoUrl}
                  onChange={(e) =>
                    setWebData({ ...webData, logoUrl: e.target.value })
                  }
                  placeholder="https://ejemplo.com/logo.png"
                  className={inputClass}
                />
                <p className="text-[11px] text-[#71717A] mt-1">
                  La imagen debe ser accesible públicamente.
                </p>
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Generar QR Web
            </button>
          </form>
        );

      case "vcard":
        return (
          <form onSubmit={handleVcardSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="firstName"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
                >
                  Nombre
                </label>
                <input
                  type="text"
                  id="firstName"
                  value={vcardData.firstName}
                  onChange={(e) =>
                    setVcardData({ ...vcardData, firstName: e.target.value })
                  }
                  placeholder="Alejandro"
                  className={inputClass}
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="lastName"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
                >
                  Apellido
                </label>
                <input
                  type="text"
                  id="lastName"
                  value={vcardData.lastName}
                  onChange={(e) =>
                    setVcardData({ ...vcardData, lastName: e.target.value })
                  }
                  placeholder="Torres"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="vcardPhone"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
                >
                  Teléfono
                </label>
                <input
                  type="tel"
                  id="vcardPhone"
                  value={vcardData.phone}
                  onChange={(e) =>
                    setVcardData({ ...vcardData, phone: e.target.value })
                  }
                  placeholder="5512345678"
                  className={inputClass}
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
                >
                  Email
                </label>
                <input
                  type="email"
                  id="email"
                  value={vcardData.email}
                  onChange={(e) =>
                    setVcardData({ ...vcardData, email: e.target.value })
                  }
                  placeholder="correo@empresa.com"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="company"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
                >
                  Empresa
                </label>
                <input
                  type="text"
                  id="company"
                  value={vcardData.company}
                  onChange={(e) =>
                    setVcardData({ ...vcardData, company: e.target.value })
                  }
                  placeholder="Psicofarma"
                  className={inputClass}
                />
              </div>
              <div>
                <label
                  htmlFor="title"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
                >
                  Cargo
                </label>
                <input
                  type="text"
                  id="title"
                  value={vcardData.title}
                  onChange={(e) =>
                    setVcardData({ ...vcardData, title: e.target.value })
                  }
                  placeholder="Asesor Médico"
                  className={inputClass}
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-lg transition-colors"
            >
              Generar QR Contacto
            </button>
          </form>
        );

      default:
        return null;
    }
  };

  const typeOptions = [
    { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
    { id: "web", label: "Web", icon: Globe },
    { id: "vcard", label: "Contacto", icon: Contact },
  ];

  const defaultDownloadName = generatedQr
    ? `qr-${generatedQr.type}`
    : "codigo-qr";

  return (
    <div className="max-w-7xl mx-auto text-[#F4F4F5] space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#232326] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center text-blue-400">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F4F4F5]">
              Creador de QR
            </h1>
            <p className="text-xs md:text-sm text-[#A1A1AA]">
              Genera códigos QR estilizados para WhatsApp, Web o Contacto
            </p>
          </div>
        </div>

        <div className="inline-flex bg-[#141416] border border-[#232326] rounded-xl p-1 self-start sm:self-auto">
          {typeOptions.map((opt) => {
            const Icon = opt.icon;
            const active = qrType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setQrType(opt.id);
                  setErrorMsg("");
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#27272A] text-white"
                    : "text-[#A1A1AA] hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Layout principal de 2 columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: formulario y personalización */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
            {errorMsg && (
              <div className="flex items-start gap-2 text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            {renderFormByType()}
          </div>

          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5">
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
                  Logo al centro (PNG/JPG)
                </label>
                {logoImg ? (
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
                      accept="image/png,image/jpeg"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Columna derecha: vista previa, descarga e instrucciones */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Vista previa en vivo
              </h2>
              <span className="text-xs px-2 py-0.5 rounded border bg-[#141416] border-[#2E2E32] text-[#A1A1AA]">
                {generatedQr ? generatedQr.type.toUpperCase() : "Sin generar"}
              </span>
            </div>

            <div className="bg-[#141416] border border-[#2E2E32] rounded-xl min-h-[300px] p-6 flex items-center justify-center">
              {styledQrUrl ? (
                <div className="bg-white p-2 rounded-xl shadow-xl">
                  <img
                    src={styledQrUrl}
                    alt="Código QR estilizado"
                    className="w-64 h-64 object-contain"
                  />
                </div>
              ) : (
                <div className="text-center space-y-2 text-[#71717A]">
                  <QrCode className="w-10 h-10 mx-auto opacity-40" />
                  <p className="text-sm">
                    Completa el formulario y genera tu código QR estilizado.
                  </p>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="fileName"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5"
              >
                Nombre del archivo
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  id="fileName"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder={defaultDownloadName}
                  className={inputClass}
                />
                <span className="text-xs font-mono text-[#71717A]">.png</span>
              </div>
            </div>

            <button
              type="button"
              onClick={downloadQRCode}
              disabled={!styledQrUrl}
              className={`w-full py-2.5 px-4 rounded-lg font-medium text-sm flex items-center justify-center gap-2 transition-colors ${
                styledQrUrl
                  ? "bg-blue-600 hover:bg-blue-500 text-white"
                  : "bg-[#27272A] text-[#71717A] cursor-not-allowed"
              }`}
            >
              <Download className="w-4 h-4" />
              <span>Descargar QR PNG</span>
            </button>
          </div>

          <div className="bg-[#141416] border border-[#232326] rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#E4E4E7]">
              <Info className="w-4 h-4 text-blue-400" />
              <span>Instrucciones</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-xs text-[#A1A1AA]">
              <li>Selecciona el tipo de QR que necesitas generar.</li>
              <li>Completa los campos requeridos y personaliza color o logo.</li>
              <li>Haz clic en generar para previsualizar el código QR.</li>
              <li>Asigna un nombre opcional y descárgalo en PNG.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Folios;
