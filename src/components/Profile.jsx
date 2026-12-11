import React, { useState } from "react";
import JSZip from "jszip";
import JsBarcode from "jsbarcode";
import { saveAs } from "file-saver";

const Profile = () => {
  const [codeNumbers, setCodeNumbers] = useState("");
  const [fontSize, setFontSize] = useState("20");
  const [dpi, setDpi] = useState("150");

  const handleGenerate = () => {
    const codes = codeNumbers.trim().split("\n");
    const canvas = document.createElement("canvas");
    const zip = new JSZip();

    if (codes.length > 1000) {
      alert("No puedes generar más de 1000 códigos a la vez.");
      return;
    }

    codes.forEach((code, index) => {
      if (code.trim().length === 0) return;

      JsBarcode(canvas, code, {
        format: "CODE128",
        fontSize: parseInt(fontSize),
        width: 2,
        height: 80,
        displayValue: true,
        textMargin: 5,
        fontOptions: "",
        margin: 0,
      });

      canvas.toBlob(
        (blob) => {
          zip.file(`${code.trim()}.gif`, blob);
          if (index === codes.length - 1) {
            zip.generateAsync({ type: "blob" }).then((content) => {
              saveAs(content, "codigos_barras.zip");
            });
          }
        },
        "image/gif"
      );
    });
  };

  return (
    <div className="min-h-screen bg-gray-100 p-4 flex flex-col items-center">
      <div className="w-full max-w-md bg-white p-6 rounded-lg shadow-md">
        <h1 className="text-2xl font-semibold mb-4 text-center">
          Generador de Códigos de Barras
        </h1>

        {/* Área de texto para ingresar los números */}
        <label className="block mb-2 text-gray-700" htmlFor="codeNumbers">
          Ingrese Máx 1000 números:
        </label>
        <textarea
          id="codeNumbers"
          rows="5"
          value={codeNumbers}
          onChange={(e) => setCodeNumbers(e.target.value)}
          className="w-full p-2 mb-4 border rounded resize-none"
          placeholder="Escribe los números aquí, uno por línea"
        />

        {/* Selección de tamaño de fuente */}
        <label className="block mb-2 text-gray-700" htmlFor="fontSize">
          Tamaño de la fuente:
        </label>
        <select
          id="fontSize"
          value={fontSize}
          onChange={(e) => setFontSize(e.target.value)}
          className="w-full p-2 mb-4 border rounded"
        >
          <option value="20">20px</option>
          <option value="14">14px</option>
          <option value="16">16px</option>
          <option value="18">18px</option>
        </select>

        {/* Selección de resolución DPI */}
        <label className="block mb-2 text-gray-700" htmlFor="dpi">
          Resolución (DPI):
        </label>
        <select
          id="dpi"
          value={dpi}
          onChange={(e) => setDpi(e.target.value)}
          className="w-full p-2 mb-4 border rounded"
        >
          <option value="150">150 DPI</option>
          <option value="72">72 DPI</option>
          <option value="96">96 DPI</option>
        </select>

        {/* Botón para generar códigos de barras */}
        <button
          onClick={handleGenerate}
          className="w-full p-2 bg-blue-500 text-white font-semibold rounded hover:bg-blue-600 transition"
        >
          Generar Códigos de Barras
        </button>
      </div>

      {/* Instrucciones de uso */}
      <div className="mt-8 w-full max-w-md bg-gray-200 p-4 rounded-lg">
        <h2 className="text-xl font-semibold mb-2">Instrucciones de Uso:</h2>
        <ul className="list-disc pl-5 text-gray-700">
          <li>Escriba o pegue  hasta 1000 números, uno por línea.</li>
          <li>Seleccione el tamaño de la fuente y la resolución deseada.</li>
          <li>Presione "Generar Códigos de Barras" para descargar un archivo ZIP con las imagenes generadas.</li>
          <li>El nombre de cada imagen sera el numero ingresado.</li>
        </ul>
      </div>
    </div>
  );
};

export default Profile;
