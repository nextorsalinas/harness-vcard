
import React, { useEffect, useState } from 'react';
import JsBarcode from 'jsbarcode';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { catalogData } from '../data/catalogData';

const ChequeLote = () => {
  const [selectedImage, setSelectedImage] = useState(catalogData[0]);
  const [barcodeNumbers, setBarcodeNumbers] = useState('');
  const [filteredData, setFilteredData] = useState(catalogData);
  const [searchTerm, setSearchTerm] = useState('');

  const generateImage = (barcodeValue) => {
    return new Promise((resolve) => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const baseImage = new Image();
      baseImage.src = selectedImage.image;
  
      baseImage.onload = () => {
        const newWidth = baseImage.width * 0.85;
        const newHeight = baseImage.height * 0.85;
  
        canvas.width = newWidth;
        canvas.height = newHeight;
  
        ctx.drawImage(baseImage, 0, 0, newWidth, newHeight);
  
        if (barcodeValue) {
          const barcodeCanvas = document.createElement('canvas');
          JsBarcode(barcodeCanvas, barcodeValue, {
            format: 'CODE128',
            width: 1.1, // **Ancho de cada línea del código de barras**
            height: 50, // **Altura del código de barras**
            displayValue: true,
            fontSize: 12, // **Tamaño del texto debajo del código de barras**
            textMargin: .5, // **Margen entre el texto y las barras**
          });
  
          const barcodeImage = new Image();
          barcodeImage.src = barcodeCanvas.toDataURL();
          barcodeImage.onload = () => {
            ctx.fillStyle = 'white';
            // **Posición del fondo blanco detrás del código de barras (ajustar x, y, width y height según sea necesario)**
            ctx.fillRect(310, canvas.height - 130, barcodeImage.width, barcodeImage.height);
  
            // **Posición del código de barras (x, y): ajusta "50" y "canvas.height - 100" para cambiar la ubicación**
            ctx.drawImage(barcodeImage, 310, canvas.height - 130);
            resolve(canvas.toDataURL('image/png'));
          };
        } else {
          resolve(canvas.toDataURL('image/png'));
        }
      };
    });
  };
  

  const generateCheques = async () => {
    const numbers = barcodeNumbers.split('\n').map((num) => num.trim()).filter(Boolean);
    if (numbers.length > 1000) {
      alert('Solo se permiten un máximo de 1000 números.');
      return;
    }

    const zip = new JSZip();

    for (const num of numbers) {
      const dataURL = await generateImage(num);
      zip.file(`${num}.png`, dataURL.split(',')[1], { base64: true });
    }

    zip.generateAsync({ type: 'blob' }).then((content) => {
      saveAs(content, 'cheques.zip');
    });
  };

  useEffect(() => {
    const filtered = catalogData.filter(
      (item) =>
        item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.farmacia.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredData(filtered);
  }, [searchTerm]);

  return (
    <div className="p-8 max-w-md mx-auto">
      <h2 className="text-2xl font-bold mb-4 text-center">Generar Cheques por Lote</h2>

      <input
        type="text"
        placeholder="Buscar por nombre o farmacia"
        className="mb-2 border rounded p-1 w-full"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
      />

<div className="flex overflow-x-auto gap-4 mb-4" style={{ maxWidth: '100%', overflowX: 'auto' }}>
  <div className="flex flex-nowrap w-full">
    {filteredData.map((item) => (
      <div
        key={item.id}
        onClick={() => setSelectedImage(item)}
        className={`cursor-pointer border p-2 ${
          selectedImage.id === item.id ? 'border-blue-500' : 'border-gray-300'
        }`}
        style={{ flex: '0 0 auto', width: 'calc(50% - 16px)' }}
      >
        <img
          src={item.image}
          alt={item.name}
          className="w-full h-32 object-contain"
        />
      </div>
    ))}
  </div>
</div>

      <div className="mb-4">
        <h3 className="text-lg font-semibold">Producto: {selectedImage.name}</h3>
        <p className="text-sm">Descripción: {selectedImage.description}</p>
        <p className="text-sm">Farmacia: {selectedImage.farmacia}</p>
      </div>

      <textarea
        placeholder="Introduce números separados por líneas (uno por línea, máximo 1000)"
        className="mb-4 border rounded p-2 w-full h-32"
        onChange={(e) => setBarcodeNumbers(e.target.value)}
      />

      <button
        onClick={generateCheques}
        className="bg-[#1497f5] text-white px-4 py-2 rounded w-full"
      >
        Generar y Descargar Cheques
      </button>
    </div>
  );
};

export default ChequeLote;
