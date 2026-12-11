import React, { useEffect, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { catalogData } from '../data/catalogData';

const Cheques = () => {
  const [selectedImage, setSelectedImage] = useState(catalogData[0]);
  const [barcodeValue, setBarcodeValue] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filteredData, setFilteredData] = useState(catalogData);

  // Actualizar la imagen y el código de barras
  useEffect(() => {
    const canvas = document.getElementById('canvas');
    const ctx = canvas.getContext('2d');
    const baseImage = new Image();
    baseImage.src = selectedImage.image;
  
    baseImage.onload = () => {
      // Calcular el nuevo tamaño con un 15% menos
      const newWidth = baseImage.width * 0.85;
      const newHeight = baseImage.height * 0.85;
  
      // Ajustar el tamaño del canvas
      canvas.width = newWidth;
      canvas.height = newHeight;
  
      // Dibujar la imagen escalada en el canvas
      ctx.drawImage(baseImage, 0, 0, newWidth, newHeight);
  
      if (barcodeValue) {
        addBarcode(barcodeValue, ctx, 310 * 0.85, 560 * 0.85); // Ajustar la posición del código de barras
      }
    };
  }, [selectedImage, barcodeValue]);
  

  const addBarcode = (barcodeValue, context, x, y) => {30
    const barcodeCanvas = document.createElement('canvas');
    JsBarcode(barcodeCanvas, barcodeValue, {
      format: 'CODE128',
      width: 1.5,
      height: 70,
      displayValue: true,
      fontSize: 18,
      textMargin: 2,
      marginBottom: 2,
    });

    const barcodeImage = new Image();
    barcodeImage.src = barcodeCanvas.toDataURL();
    barcodeImage.onload = () => {
      context.fillStyle = 'white';
      context.fillRect(x, y, barcodeImage.width, barcodeImage.height);
      context.drawImage(barcodeImage, x, y);
    };
  };

  const downloadCheque = () => {
    const canvas = document.getElementById('canvas');
    const dataURL = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataURL;
    link.download = 'cheque.png';
    link.click();
  };

  // Filtrar datos según el término de búsqueda
  useEffect(() => {
    const filtered = catalogData.filter(
      (item) =>
        item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.farmacia.toLowerCase().includes(searchTerm.toLowerCase())
    );
    setFilteredData(filtered);
  }, [searchTerm]);

  return (
    <div
    className="p-8 max-w-md mx-auto"
    style={{
      transform: 'scale(0.85)',
      transformOrigin: 'top left',
      overflowX: 'hidden',
      width: '100%',
      boxSizing: 'border-box',
    }}
  >
      <h2 className="text-2xl font-bold mb-4 text-center">Generar Cheque</h2>

      {/* Campo de búsqueda */}
      <input
  type="text"
  placeholder="Buscar por nombre o farmacia"
  className="mb-2 border rounded p-1 w-full max-w-sm mx-auto"
  value={searchTerm}
  onChange={(e) => setSearchTerm(e.target.value)}
/>

      {/* Carrusel para seleccionar la imagen */}
 
      <div className="flex overflow-x-auto gap-4 mb-4" style={{ maxWidth: '100%', overflowX: 'auto' }}>
  <div className="flex flex-nowrap w-full">
    {filteredData.map((item) => (
      <div
        key={item.id}
        onClick={() => setSelectedImage(item)}
        className={`cursor-pointer border p-2 ${
          selectedImage.id === item.id ? 'border-blue-500' : 'border-gray-300'
        }`}
        style={{ flex: '0 0 auto', width: 'calc(33.33% - 16px)' }}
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

      {/* Mostrar información adicional */}
      {selectedImage && (
        <div className="mb-4">
          <h3 className="text-lg font-semibold">Producto: {selectedImage.name}</h3>
          <p className="text-sm">Descripción: {selectedImage.description}</p>
          <p className="text-sm">Farmacia: {selectedImage.farmacia}</p>
        </div>
      )}

      {/* Input para el código de barras */}
      <input
        type="text"
        id="barcodeInput"
        placeholder="Número para generar código de barras"
        className="mb-4 border rounded p-2 w-full"
        onChange={(e) => setBarcodeValue(e.target.value)}
      />

      {/* Botón para descargar el cheque */}
      <button
        onClick={downloadCheque}
        className="bg-[#1497f5] text-white px-4 py-2 rounded w-full"
      >
        Descargar Cheque
      </button>
      <canvas id="canvas" className="mt-4 border rounded w-full h-auto" />
    </div>
  );
};

export default Cheques;
