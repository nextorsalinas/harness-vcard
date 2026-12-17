import React, { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import JsBarcode from "jsbarcode";
import { saveAs } from "file-saver";
import {
  ScanBarcode,
  Download,
  RotateCcw,
  Info,
  AlertCircle,
} from "lucide-react";

const Profile = () => {
  const [codeNumbers, setCodeNumbers] = useState("");
  const [fontSize, setFontSize] = useState("20");
  const [dpi, setDpi] = useState("150");
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const previewCanvasRef = useRef(null);

  const validCodes = useMemo(
    () =>
      codeNumbers
        .split(/\r?\n/)
        .map((c) => c.trim())
        .filter(Boolean),
    [codeNumbers]
  );

  const tooManyCodes = validCodes.length > 1000;
  const firstCode = validCodes[0] || "";

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !firstCode) return;

    try {
      JsBarcode(canvas, firstCode, {
        format: "CODE128",
        fontSize: parseInt(fontSize, 10),
        width: 2,
        height: 80,
        displayValue: true,
        textMargin: 5,
        fontOptions: "",
        margin: 0,
      });
    } catch {
      // Ignore invalid preview characters while typing
    }
  }, [firstCode, fontSize]);

  const handleGenerate = async () => {
    setErrorMsg("");

    if (validCodes.length === 0) {
      setErrorMsg("Ingresa al menos un código para generar el archivo ZIP.");
      return;
    }

    if (validCodes.length > 1000) {
      setErrorMsg("No puedes generar más de 1000 códigos a la vez.");
      return;
    }

    setGenerating(true);
    try {
      const canvas = document.createElement("canvas");
      const zip = new JSZip();
      const parsedFontSize = parseInt(fontSize, 10);

      for (const code of validCodes) {
        JsBarcode(canvas, code, {
          format: "CODE128",
          fontSize: parsedFontSize,
          width: 2,
          height: 80,
          displayValue: true,
          textMargin: 5,
          fontOptions: "",
          margin: 0,
        });

        const blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/gif")
        );
        if (blob) {
          zip.file(`${code}.gif`, blob);
        }
      }

      const content = await zip.generateAsync({ type: "blob" });
      saveAs(content, "codigos_barras.zip");
    } catch (err) {
      setErrorMsg(
        err?.message || "Ocurrió un error al generar los códigos de barras."
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto text-[#F4F4F5] space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#232326] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center text-blue-400">
            <ScanBarcode className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F4F4F5]">
              Códigos de Barra
            </h1>
            <p className="text-xs md:text-sm text-[#A1A1AA]">
              Generación masiva CODE128 en formato GIF (ZIP)
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center self-start sm:self-auto px-2.5 py-1 rounded-md text-xs font-medium border ${
            tooManyCodes
              ? "bg-red-500/10 border-red-500/30 text-red-400"
              : "bg-[#1C1C1F] border-[#2E2E32] text-[#A1A1AA]"
          }`}
        >
          {validCodes.length} / 1000 códigos
        </span>
      </div>

      {/* Layout principal de 2 columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: entrada y configuración */}
        <div className="lg:col-span-6">
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="codeNumbers"
                className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]"
              >
                Lista de códigos (máx. 1000)
              </label>
              {codeNumbers && (
                <button
                  type="button"
                  onClick={() => {
                    setCodeNumbers("");
                    setErrorMsg("");
                  }}
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-[#141416] border border-[#2E2E32] text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpiar
                </button>
              )}
            </div>

            <textarea
              id="codeNumbers"
              rows={7}
              value={codeNumbers}
              onChange={(e) => {
                setCodeNumbers(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              placeholder="Escribe o pega los números aquí, uno por línea..."
              className="w-full bg-[#141416] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg p-3 text-sm font-mono text-[#F4F4F5] placeholder-[#71717A] resize-y transition-colors"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="fontSize"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2"
                >
                  Tamaño de fuente
                </label>
                <select
                  id="fontSize"
                  value={fontSize}
                  onChange={(e) => setFontSize(e.target.value)}
                  className="w-full bg-[#141416] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg px-3 py-2.5 text-sm text-[#F4F4F5] transition-colors"
                >
                  <option value="14">14px</option>
                  <option value="16">16px</option>
                  <option value="18">18px</option>
                  <option value="20">20px</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="dpi"
                  className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-2"
                >
                  Resolución (DPI)
                </label>
                <select
                  id="dpi"
                  value={dpi}
                  onChange={(e) => setDpi(e.target.value)}
                  className="w-full bg-[#141416] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg px-3 py-2.5 text-sm text-[#F4F4F5] transition-colors"
                >
                  <option value="72">72 DPI</option>
                  <option value="96">96 DPI</option>
                  <option value="150">150 DPI</option>
                </select>
              </div>
            </div>

            {(tooManyCodes || errorMsg) && (
              <div className="flex items-start gap-2 text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {errorMsg || "No puedes generar más de 1000 códigos a la vez."}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={validCodes.length === 0 || tooManyCodes || generating}
              className={`w-full py-2.5 px-4 rounded-lg font-medium text-sm flex items-center justify-center gap-2 transition-colors ${
                validCodes.length > 0 && !tooManyCodes && !generating
                  ? "bg-blue-600 hover:bg-blue-500 text-white"
                  : "bg-[#27272A] text-[#71717A] cursor-not-allowed"
              }`}
            >
              <Download className="w-4 h-4" />
              <span>
                {generating
                  ? "Generando ZIP..."
                  : "Generar y Descargar ZIP"}
              </span>
            </button>
          </div>
        </div>

        {/* Columna derecha: vista previa e instrucciones */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Vista previa en vivo
              </h2>
              <span className="text-xs px-2 py-0.5 rounded border bg-[#141416] border-[#2E2E32] text-[#A1A1AA]">
                {firstCode ? "CODE128" : "Sin código"}
              </span>
            </div>

            <div className="bg-[#141416] border border-[#2E2E32] rounded-xl min-h-[220px] p-6 flex items-center justify-center overflow-x-auto">
              {firstCode ? (
                <div className="bg-white p-4 rounded-xl shadow-xl inline-flex items-center justify-center">
                  <canvas ref={previewCanvasRef} className="max-w-full h-auto" />
                </div>
              ) : (
                <div className="text-center space-y-2 text-[#71717A]">
                  <ScanBarcode className="w-10 h-10 mx-auto opacity-40" />
                  <p className="text-sm">
                    Ingresa un número para previsualizar el primer código de barras.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#141416] border border-[#232326] rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#E4E4E7]">
              <Info className="w-4 h-4 text-blue-400" />
              <span>Instrucciones de uso</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-xs text-[#A1A1AA]">
              <li>Escribe o pega hasta 1000 números, uno por línea.</li>
              <li>Selecciona el tamaño de la fuente y la resolución deseada.</li>
              <li>
                Presiona &ldquo;Generar y Descargar ZIP&rdquo; para obtener las
                imágenes GIF generadas.
              </li>
              <li>El nombre de cada archivo será el número ingresado.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
