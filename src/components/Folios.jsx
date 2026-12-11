import React, { useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import html2canvas from "html2canvas";

const Folios = () => {
  // Estados para los diferentes tipos de QR
  const [qrType, setQrType] = useState("whatsapp");
  const [whatsappData, setWhatsappData] = useState({
    phone: "",
    message: ""
  });
  const [webData, setWebData] = useState({
    url: "",
    branded: false,
    logoUrl: ""
  });
  const [vcardData, setVcardData] = useState({
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    company: "",
    title: ""
  });
  const [fileName, setFileName] = useState("");
  const [generatedQr, setGeneratedQr] = useState(null);
  const [qrColor, setQrColor] = useState("#000000"); // Color por defecto negro
  const [logoImg, setLogoImg] = useState(null); // Logo en base64

  const handleWhatsappSubmit = (e) => {
    e.preventDefault();
    if (!whatsappData.phone || !whatsappData.message) {
      alert("Por favor completa todos los campos");
      return;
    }
    // Agregamos el código de México (52) al número
    const formattedPhone = `52${whatsappData.phone}`;
    const whatsappUrl = `https://wa.me/${formattedPhone}?text=${encodeURIComponent(whatsappData.message)}`;
    setGeneratedQr({
      type: "whatsapp",
      data: whatsappUrl,
      downloadData: whatsappUrl
    });
  };

  const handleWebSubmit = (e) => {
    e.preventDefault();
    if (!webData.url) {
      alert("Por favor ingresa una URL válida");
      return;
    }
    setGeneratedQr({
      type: webData.branded ? "branded-web" : "web",
      data: webData.url,
      downloadData: webData.url,
      logoUrl: webData.logoUrl
    });
  };

  const handleVcardSubmit = (e) => {
    e.preventDefault();
    if (!vcardData.firstName || !vcardData.phone) {
      alert("Por favor completa al menos nombre y teléfono");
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
      downloadData: vcard
    });
  };

  const downloadQRCode = () => {
    if (!generatedQr || !fileName) {
      alert("Primero genera un QR y asigna un nombre al archivo");
      return;
    }

    const qrElement = document.getElementById("qr-code");
    html2canvas(qrElement).then(canvas => {
      const link = document.createElement("a");
      link.href = canvas.toDataURL("image/png");
      link.download = `${fileName}.png`;
      link.click();
    });
  };

  const renderFormByType = () => {
    switch (qrType) {
      case "whatsapp":
        return (
          <form onSubmit={handleWhatsappSubmit} className="bg-white p-4 rounded-md w-full max-w-sm">
            <div className="mb-4">
              <input
                type="text"
                id="phone"
                value={whatsappData.phone}
                onChange={(e) => {
                    const onlyNums = e.target.value.replace(/[^\d]/g, '');
                    if (onlyNums.length <= 10) {
                      setWhatsappData({...whatsappData, phone: onlyNums});
                    }
                  }}
                  placeholder="5512345678"
                  className="w-full p-2 border rounded"
                  maxLength="10"
                  required
              />
            </div>
            <div className="mb-4">
              <textarea
                id="message"
                value={whatsappData.message}
                onChange={(e) => setWhatsappData({...whatsappData, message: e.target.value})}
                className="w-full p-2 border rounded"
                rows="3"
                required
              />
            </div>
            <button type="submit" className="w-full p-2 bg-green-600 text-white rounded hover:bg-green-700">
              Generar
            </button>
          </form>
        );
      case "web":
        return (
          <form onSubmit={handleWebSubmit} className="bg-white p-4 rounded-md w-full max-w-sm">
            <div className="mb-4">
              <label className="block mb-2 text-gray-700" htmlFor="url">URL del sitio web:</label>
              <input
                type="url"
                id="url"
                value={webData.url}
                onChange={(e) => setWebData({...webData, url: e.target.value})}
                placeholder="https://ejemplo.com"
                className="w-full p-2 border rounded"
                required
              />
            </div>
            <div className="mb-4">
              <label className="flex items-center">
                <input
                  type="checkbox"
                  checked={webData.branded}
                  onChange={(e) => setWebData({...webData, branded: e.target.checked})}
                  className="mr-2"
                />
                <span className="text-gray-700">Branded QR (con logo)</span>
              </label>
            </div>
            {webData.branded && (
              <div className="mb-4">
                <label className="block mb-2 text-gray-700" htmlFor="logoUrl">URL de la imagen del logo:</label>
                <input
                  type="url"
                  id="logoUrl"
                  value={webData.logoUrl}
                  onChange={(e) => setWebData({...webData, logoUrl: e.target.value})}
                  placeholder="https://ejemplo.com/logo.png"
                  className="w-full p-2 border rounded"
                />
                <p className="text-xs text-gray-500 mt-1">Nota: El logo debe ser una imagen accesible públicamente</p>
              </div>
            )}
            <button type="submit" className="w-full p-2 bg-blue-600 text-white font-semibold rounded hover:bg-blue-700 transition">
              Generar QR Web
            </button>
          </form>
        );
      case "vcard":
        return (
          <form onSubmit={handleVcardSubmit} className="bg-white p-6 rounded shadow-md w-full max-w-sm">
            <h2 className="text-xl font-semibold mb-4">VCard QR</h2>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block mb-2 text-gray-700" htmlFor="firstName">Nombre:</label>
                <input
                  type="text"
                  id="firstName"
                  value={vcardData.firstName}
                  onChange={(e) => setVcardData({...vcardData, firstName: e.target.value})}
                  className="w-full p-2 border rounded"
                  required
                />
              </div>
              <div>
                <label className="block mb-2 text-gray-700" htmlFor="lastName">Apellido:</label>
                <input
                  type="text"
                  id="lastName"
                  value={vcardData.lastName}
                  onChange={(e) => setVcardData({...vcardData, lastName: e.target.value})}
                  className="w-full p-2 border rounded"
                />
              </div>
            </div>
            <div className="mb-4">
              <label className="block mb-2 text-gray-700" htmlFor="phone">Teléfono:</label>
              <input
                type="tel"
                id="phone"
                value={vcardData.phone}
                onChange={(e) => setVcardData({...vcardData, phone: e.target.value})}
                className="w-full p-2 border rounded"
                required
              />
            </div>
            <div className="mb-4">
              <label className="block mb-2 text-gray-700" htmlFor="email">Email:</label>
              <input
                type="email"
                id="email"
                value={vcardData.email}
                onChange={(e) => setVcardData({...vcardData, email: e.target.value})}
                className="w-full p-2 border rounded"
              />
            </div>
            <div className="mb-4">
              <label className="block mb-2 text-gray-700" htmlFor="company">Empresa:</label>
              <input
                type="text"
                id="company"
                value={vcardData.company}
                onChange={(e) => setVcardData({...vcardData, company: e.target.value})}
                className="w-full p-2 border rounded"
              />
            </div>
            <div className="mb-4">
              <label className="block mb-2 text-gray-700" htmlFor="title">Título/Cargo:</label>
              <input
                type="text"
                id="title"
                value={vcardData.title}
                onChange={(e) => setVcardData({...vcardData, title: e.target.value})}
                className="w-full p-2 border rounded"
              />
            </div>
            <button type="submit" className="w-full p-2 bg-purple-600 text-white font-semibold rounded hover:bg-purple-700 transition">
              Generar QR VCard
            </button>
          </form>
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 p-4 flex flex-col items-center">
      <h1 className="text-2xl font-bold text-gray-800 mb-6">GENERADOR DE CÓDIGOS QR</h1>

      {/* Selector de tipo de QR */}
      <div className="mb-6 flex gap-2">
        <button
          onClick={() => setQrType("whatsapp")}
          className={`px-4 py-2 rounded ${qrType === "whatsapp" ? 'bg-green-600 text-white' : 'bg-white text-gray-800'}`}
        >
          WhatsApp
        </button>
        <button
          onClick={() => setQrType("web")}
          className={`px-4 py-2 rounded ${qrType === "web" ? 'bg-blue-600 text-white' : 'bg-white text-gray-800'}`}
        >
          Web
        </button>
        <button
          onClick={() => setQrType("vcard")}
          className={`px-4 py-2 rounded ${qrType === "vcard" ? 'bg-purple-600 text-white' : 'bg-white text-gray-800'}`}
        >
          VCard
        </button>
      </div>

      {/* Formulario según el tipo seleccionado */}
      {renderFormByType()}

      {/* Opciones de personalización QR */}
      <div className="w-full max-w-sm mb-6 flex flex-col gap-4 bg-white rounded shadow p-4">
        <div>
          <label className="block mb-1 text-gray-700">Color del QR:</label>
          <input
            type="color"
            value={qrColor}
            onChange={e => setQrColor(e.target.value)}
            className="w-12 h-8 p-0 border-none bg-transparent cursor-pointer"
          />
        </div>
        <div>
          <label className="block mb-1 text-gray-700">Logo al centro (PNG/JPG):</label>
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={e => {
              const file = e.target.files[0];
              if (file) {
                const reader = new FileReader();
                reader.onload = ev => setLogoImg(ev.target.result);
                reader.readAsDataURL(file);
              } else {
                setLogoImg(null);
              }
            }}
          />
        </div>
      </div>

      {/* Visualización del QR generado */}
      {generatedQr && (
        <div className="mt-8 bg-white p-6 rounded shadow-md w-full max-w-sm flex flex-col items-center">
          <h2 className="text-xl font-semibold mb-4">Código QR Generado</h2>
          <div id="qr-code" className="p-2 bg-white rounded mb-4 relative flex items-center justify-center" style={{width:220, height:220}}>
            <QRCodeCanvas 
              value={generatedQr.downloadData} 
              size={200}
              level="M"
              includeMargin={false}
              renderAs="canvas"
              fgColor={qrColor}
              style={{display:'block', margin:'0 auto'}}
            />
            {/* Logo superpuesto */}
            {logoImg && (
              <img
                src={logoImg}
                alt="logo"
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: 60,
                  height: 60,
                  borderRadius: 12,
                  objectFit: 'contain',
                  boxShadow: '0 0 8px #fff',
                  background: '#fff'
                }}
              />
            )}
          </div>

          <div className="w-full mb-4">
            <label className="block mb-2 text-gray-700" htmlFor="fileName">Nombre del archivo (sin extensión):</label>
            <input
              type="text"
              id="fileName"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="Nombre del archivo"
              className="w-full p-2 border rounded"
              required
            />
          </div>

          <button 
            onClick={downloadQRCode}
            className="w-full p-2 bg-indigo-600 text-white font-semibold rounded hover:bg-indigo-700 transition"
          >
            Descargar QR como PNG
          </button>
        </div>
      )}

      {/* Instrucciones */}
      <div className="mt-8 p-4 bg-gray-200 rounded shadow-md w-full max-w-sm">
        <h2 className="text-lg font-semibold text-gray-700 mb-4">Instrucciones:</h2>
        <ul className="list-disc pl-5 text-gray-700">
          <li>Selecciona el tipo de QR que necesitas generar</li>
          <li>Completa los campos requeridos para el tipo seleccionado</li>
          <li>Haz clic en el botón para generar el QR</li>
          <li>Asigna un nombre al archivo y descarga tu QR</li>
        </ul>
      </div>
    </div>
  );
};

export default Folios;