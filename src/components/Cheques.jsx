import React, { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import {
  Barcode,
  Building2,
  Check,
  Download,
  FileText,
  Package,
  Search,
  X,
} from 'lucide-react';
import { catalogData } from '../data/catalogData';

const Cheques = () => {
  const [selectedImage, setSelectedImage] = useState(catalogData[0]);
  const [barcodeValue, setBarcodeValue] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const canvasRef = useRef(null);

  const filteredData = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return catalogData;
    return catalogData.filter(
      (item) =>
        item.name.toLowerCase().includes(query) ||
        item.farmacia.toLowerCase().includes(query)
    );
  }, [searchTerm]);

  const addBarcode = (value, context, x, y, isCancelled) => {
    const barcodeCanvas = document.createElement('canvas');
    try {
      JsBarcode(barcodeCanvas, value, {
        format: 'CODE128',
        width: 1.5,
        height: 70,
        displayValue: true,
        fontSize: 18,
        textMargin: 2,
        marginBottom: 2,
      });
    } catch {
      return;
    }

    const barcodeImage = new Image();
    barcodeImage.src = barcodeCanvas.toDataURL();
    barcodeImage.onload = () => {
      if (isCancelled()) return;
      context.fillStyle = 'white';
      context.fillRect(x, y, barcodeImage.width, barcodeImage.height);
      context.drawImage(barcodeImage, x, y);
    };
  };

  // Actualizar la imagen y el código de barras en el canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !selectedImage) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const baseImage = new Image();
    baseImage.src = selectedImage.image;

    baseImage.onload = () => {
      if (cancelled) return;

      // Calcular el nuevo tamaño con un 15% menos
      const newWidth = baseImage.width * 0.85;
      const newHeight = baseImage.height * 0.85;

      // Ajustar el tamaño del canvas
      canvas.width = newWidth;
      canvas.height = newHeight;

      // Dibujar la imagen escalada en el canvas
      ctx.drawImage(baseImage, 0, 0, newWidth, newHeight);

      if (barcodeValue) {
        addBarcode(
          barcodeValue,
          ctx,
          310 * 0.85,
          560 * 0.85,
          () => cancelled
        );
      }
    };

    return () => {
      cancelled = true;
    };
  }, [selectedImage, barcodeValue]);

  const downloadCheque = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataURL = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataURL;
    link.download = 'cheque.png';
    link.click();
  };

  return (
    <div className="max-w-7xl mx-auto text-[#F4F4F5] space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#232326] pb-4">
        <div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F4F4F5]">
            Generador de Cheques
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            Selecciona una plantilla del catálogo, ingresa el código de barras y descarga en PNG.
          </p>
        </div>
        <span className="inline-flex items-center self-start sm:self-auto px-2.5 py-1 rounded-md text-xs font-medium bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA]">
          {catalogData.length} plantillas disponibles
        </span>
      </div>

      {/* Layout principal de 2 columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: buscador, plantillas, ficha y controles */}
        <div className="lg:col-span-5 space-y-4">
          {/* Buscador y catálogo de plantillas */}
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <label
                htmlFor="chequeSearch"
                className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Plantillas del catálogo
              </label>
              <span className="text-xs text-[#A1A1AA]">
                {filteredData.length} resultado{filteredData.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="chequeSearch"
                type="text"
                placeholder="Buscar por nombre o farmacia..."
                className="w-full bg-[#141416] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg pl-9 pr-9 py-2 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/70 transition-colors"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-[#F4F4F5] p-0.5 rounded transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {filteredData.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
                {filteredData.map((item) => {
                  const isActive = selectedImage?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedImage(item)}
                      className={`group relative text-left rounded-lg border p-2 transition-all ${
                        isActive
                          ? 'bg-[#232326] border-[#1497f5] ring-1 ring-[#1497f5]/40'
                          : 'bg-[#141416] border-[#2E2E32] hover:border-[#3F3F46] hover:bg-[#232326]/60'
                      }`}
                    >
                      {isActive && (
                        <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#1497f5] text-white flex items-center justify-center shadow">
                          <Check className="w-2.5 h-2.5" />
                        </span>
                      )}
                      <div className="bg-[#121214] rounded-md p-1.5 mb-2 flex items-center justify-center h-20 overflow-hidden">
                        <img
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-contain"
                          loading="lazy"
                        />
                      </div>
                      <p className="text-xs font-medium text-[#F4F4F5] truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-[#A1A1AA] truncate">
                        {item.farmacia}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="bg-[#141416] border border-[#2E2E32] rounded-lg p-6 text-center text-sm text-[#A1A1AA]">
                No se encontraron plantillas para &ldquo;{searchTerm}&rdquo;.
              </div>
            )}
          </div>

          {/* Ficha del producto seleccionado */}
          {selectedImage && (
            <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-4 space-y-3">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Ficha del producto
              </h2>
              <div className="space-y-2.5 text-sm">
                <div className="flex items-start gap-2.5">
                  <Package className="w-4 h-4 text-[#A1A1AA] mt-0.5 shrink-0" />
                  <div>
                    <span className="text-[#A1A1AA] text-xs block">Producto</span>
                    <span className="text-[#F4F4F5] font-medium">
                      {selectedImage.name}
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <FileText className="w-4 h-4 text-[#A1A1AA] mt-0.5 shrink-0" />
                  <div>
                    <span className="text-[#A1A1AA] text-xs block">Descripción</span>
                    <span className="text-[#F4F4F5]">
                      {selectedImage.description}
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Building2 className="w-4 h-4 text-[#A1A1AA] mt-0.5 shrink-0" />
                  <div>
                    <span className="text-[#A1A1AA] text-xs block">Farmacia</span>
                    <span className="text-[#F4F4F5]">
                      {selectedImage.farmacia}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Código de barras y descarga */}
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-4 space-y-4">
            <div>
              <label
                htmlFor="barcodeInput"
                className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2"
              >
                Código de barras (CODE128)
              </label>
              <div className="relative">
                <Barcode className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  id="barcodeInput"
                  placeholder="Número para generar código de barras"
                  className="w-full bg-[#141416] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg pl-9 pr-9 py-2.5 text-sm text-[#F4F4F5] placeholder-[#A1A1AA]/70 transition-colors"
                  value={barcodeValue}
                  onChange={(e) => setBarcodeValue(e.target.value)}
                />
                {barcodeValue && (
                  <button
                    type="button"
                    onClick={() => setBarcodeValue('')}
                    aria-label="Limpiar código de barras"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-[#F4F4F5] p-0.5 rounded transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={downloadCheque}
              className="w-full bg-[#1497f5] hover:bg-[#0e84d8] text-white font-medium py-2.5 px-4 rounded-lg transition-colors flex items-center justify-center gap-2 text-sm shadow-sm"
            >
              <Download className="w-4 h-4" />
              Descargar Cheque PNG
            </button>
          </div>
        </div>

        {/* Columna derecha: vista previa en vivo */}
        <div className="lg:col-span-7">
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-4 md:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Vista previa en vivo
              </h2>
              <span
                className={`text-xs px-2 py-0.5 rounded border ${
                  barcodeValue
                    ? 'bg-[#1497f5]/10 border-[#1497f5]/30 text-[#1497f5]'
                    : 'bg-[#141416] border-[#2E2E32] text-[#A1A1AA]'
                }`}
              >
                {barcodeValue ? 'CODE128 aplicado' : 'Sin código de barras'}
              </span>
            </div>

            <div className="bg-[#141416] border border-[#2E2E32] rounded-lg p-3 md:p-4 flex items-center justify-center overflow-auto">
              <canvas
                ref={canvasRef}
                className="max-w-full h-auto rounded border border-[#2E2E32]/60 shadow-lg"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Cheques;
