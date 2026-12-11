import React, { useEffect, useRef, useState } from "react";
import QRCodeStyling from "qr-code-styling";

const Dashboard = () => {
  const qrRef = useRef(null);
  const [text, setText] = useState('');
  const [qrColor, setQrColor] = useState('#000000');
  const [domain, setDomain] = useState('psicofarma');
  const [logo, setLogo] = useState(null);
  const [qrInstance, setQrInstance] = useState(null);

  const baseURLs = {
    psicofarma: "https://www.psicofarma.tech/vcard/index.php?view=vcadmin&link=",
    biogentec: "https://www.biogentec.com.mx/vcard/index.php?view=vcadmin&link="
  };

  useEffect(() => {
    if (!qrInstance) {
      const qr = new QRCodeStyling({
        width: 300,
        height: 300,
        margin: 30, // margen blanco alrededor
        type: "canvas",
        data: "",
        image: "",
        imageOptions: {
          crossOrigin: "anonymous",
          margin: 10,
          imageSize: 0.2,
        },
        dotsOptions: {
          type: "dots",
          color: qrColor,
        },
        cornersSquareOptions: {
          type: "extra-rounded",
          color: qrColor,
        },
        backgroundOptions: {
          color: "#ffffff",
        },
      });
      setQrInstance(qr);
    }
  }, [qrInstance]);

  useEffect(() => {
    if (qrInstance && text.trim()) {
      const baseURL = baseURLs[domain];
      const fullURL = baseURL + text;
      qrInstance.update({
        data: fullURL,
        image: logo || "",
        dotsOptions: {
          type: "dots",
          color: qrColor,
        },
        cornersSquareOptions: {
          type: "extra-rounded",
          color: qrColor,
        }
      });
      qrInstance.append(qrRef.current);
    }
  }, [text, qrColor, domain, logo, qrInstance]);

  const handleGenerate = () => {
    if (!text.trim()) {
      alert("Introduce un nombre de usuario.");
      return;
    }
    qrRef.current.innerHTML = ""; // limpiar QR anterior
    const baseURL = baseURLs[domain];
    const fullURL = baseURL + text;

    qrInstance.update({ data: fullURL });
    qrInstance.append(qrRef.current);
  };

  const handleDownload = () => {
    if (qrInstance) {
      qrInstance.download({
        name: `QR.${text || "code"}`,
        extension: "png",
      });
    }
  };

  const handleLogoUpload = (event) => {
    const file = event.target.files[0];
    const reader = new FileReader();
    reader.onload = (e) => setLogo(e.target.result);
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ padding: '20px', textAlign: 'center', backgroundColor: '#f0f4f8' }}>
      <h2>Generación de código QR estilizado</h2>

      <div style={{ margin: '20px 0' }}>
        <label>Selecciona la empresa: </label>
        <select
          value={domain}
          onChange={(e) => setDomain(e.target.value)}
          style={{ padding: '8px', borderRadius: '5px' }}
        >
          <option value="psicofarma">Psicofarma</option>
          <option value="biogentec">Biogentec</option>
        </select>
      </div>

      <input
        type="text"
        placeholder="Ejemplo: manuel.lopez"
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{ width: '80%', padding: '10px', margin: '20px 0' }}
      />

      <div style={{ margin: '20px 0' }}>
        <label>Color del QR: </label>
        <input type="color" value={qrColor} onChange={(e) => setQrColor(e.target.value)} />
      </div>

      <div style={{ margin: '20px 0' }}>
        <label>Logo (opcional): </label>
        <input type="file" accept="image/*" onChange={handleLogoUpload} />
      </div>

      <button onClick={handleGenerate} style={buttonStyle}>Generar código QR</button>

      <button onClick={handleDownload} style={buttonStyle}>Descargar código QR</button>

      <div ref={qrRef} style={{ marginTop: '30px' }} />
    </div>
  );
};

const buttonStyle = {
  backgroundColor: '#007bff',
  color: '#fff',
  border: 'none',
  padding: '10px 20px',
  margin: '10px 5px',
  cursor: 'pointer',
  borderRadius: '5px',
};

export default Dashboard;
