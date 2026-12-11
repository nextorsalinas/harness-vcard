// src/components/FileConverter.js
import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';

const FileConverter = () => {
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState('');
  const [outputFormat, setOutputFormat] = useState('xlsx');
  const [isConverting, setIsConverting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;
    
    setError('');
    setSuccessMessage('');
    
    // Validar tipo de archivo
    const extension = selectedFile.name.split('.').pop().toLowerCase();
    if (!['xls', 'xlsx', 'csv', 'tsv'].includes(extension)) {
      setError('Formato de archivo no soportado. Por favor, suba un archivo XLS, XLSX, CSV o TSV.');
      return;
    }
    
    setFile(selectedFile);
    setFileName(selectedFile.name);
    setFileType(extension);
  };

  const convertFile = () => {
    if (!file) {
      setError('Por favor, seleccione un archivo primero');
      return;
    }
    
    setIsConverting(true);
    setError('');
    setSuccessMessage('');
    
    const reader = new FileReader();
    
    reader.onload = (e) => {
      try {
        let workbook;
        const data = e.target.result;
        
        // Procesar según el tipo de archivo
        if (fileType === 'xls' || fileType === 'xlsx') {
          workbook = XLSX.read(data, { type: 'binary' });
        } else {
          // Para CSV/TSV - detectar delimitador
          const firstLine = data.split('\n')[0];
          const delimiter = firstLine.includes('\t') ? '\t' : ',';
          workbook = XLSX.read(data, { type: 'binary', delimiter });
        }
        
        // Convertir según el formato de salida seleccionado
        let outputData;
        let outputExtension;
        let mimeType;
        
        switch (outputFormat) {
          case 'xlsx':
            outputData = XLSX.write(workbook, { bookType: 'xlsx', type: 'binary' });
            outputExtension = 'xlsx';
            mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
            break;
          
          case 'csv':
            const firstSheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[firstSheetName];
            // Agrega BOM para UTF-8
            outputData = '\uFEFF' + XLSX.utils.sheet_to_csv(worksheet);
            outputExtension = 'csv';
            mimeType = 'text/csv;charset=utf-8';
            break;
            
          case 'json':
            const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
            // Agrega BOM para UTF-8
            outputData = '\uFEFF' + JSON.stringify(XLSX.utils.sheet_to_json(firstSheet), null, 2);
            outputExtension = 'json';
            mimeType = 'application/json;charset=utf-8';
            break;
            
          default:
            throw new Error('Formato de salida no soportado');
        }
        
        // Descargar el archivo convertido
        const outputFileName = `${fileName.replace(/\.[^/.]+$/, '')}_converted.${outputExtension}`;
        
        if (outputFormat === 'xlsx') {
          // Convertir a blob para descarga
          const buffer = new ArrayBuffer(outputData.length);
          const view = new Uint8Array(buffer);
          for (let i = 0; i < outputData.length; i++) {
            view[i] = outputData.charCodeAt(i) & 0xFF;
          }
          const blob = new Blob([buffer], { type: mimeType });
          downloadFile(blob, outputFileName);
        } else {
          // Para CSV y JSON
          const blob = new Blob([outputData], { type: mimeType });
          downloadFile(blob, outputFileName);
        }
        
        setSuccessMessage(`Archivo convertido exitosamente a ${outputExtension.toUpperCase()}!`);
        
      } catch (err) {
        setError(`Error al convertir el archivo: ${err.message}`);
        console.error(err);
      } finally {
        setIsConverting(false);
      }
    };
    
    reader.onerror = () => {
      setError('Error al leer el archivo');
      setIsConverting(false);
    };
    
    // Leer el archivo según su tipo
    if (fileType === 'xls' || fileType === 'xlsx') {
      reader.readAsBinaryString(file);
    } else {
      reader.readAsText(file);
    }
  };

  const downloadFile = (blob, fileName) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const selectedFile = e.dataTransfer.files[0];
      const extension = selectedFile.name.split('.').pop().toLowerCase();
      
      if (['xls', 'xlsx', 'csv', 'tsv'].includes(extension)) {
        setFile(selectedFile);
        setFileName(selectedFile.name);
        setFileType(extension);
        setError('');
        setSuccessMessage('');
      } else {
        setError('Formato de archivo no soportado. Por favor, suba un archivo XLS, XLSX, CSV o TSV.');
      }
    }
  };

  const getFileIcon = (type) => {
    switch (type) {
      case 'xls': return (
        <div className="w-12 h-12 rounded-lg bg-blue-100 flex items-center justify-center">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
      );
      case 'xlsx': return (
        <div className="w-12 h-12 rounded-lg bg-green-100 flex items-center justify-center">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
      );
      case 'csv': return (
        <div className="w-12 h-12 rounded-lg bg-yellow-100 flex items-center justify-center">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-yellow-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
      );
      case 'tsv': return (
        <div className="w-12 h-12 rounded-lg bg-purple-100 flex items-center justify-center">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        </div>
      );
      default: return (
        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
        </div>
      );
    }
  };

  const clearFile = () => {
    setFile(null);
    setFileName('');
    setFileType('');
    setError('');
    setSuccessMessage('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-blue-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-10">
         
          <p className="mt-3 text-xl text-gray-600">
            Convierte archivos de Excel, CSV y TSV a diferentes formatos
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          <div className="p-6 sm:p-8">
            {/* Área de subida de archivos */}
            <div 
              className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors duration-300
                ${file ? 'border-green-300 bg-green-50' : 'border-indigo-300 bg-indigo-50 hover:bg-indigo-100'}`}
              onDragOver={handleDragOver}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {file ? (
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-4">
                    {getFileIcon(fileType)}
                    <div className="text-left">
                      <h3 className="font-medium text-gray-900 truncate">{fileName}</h3>
                      <p className="text-sm text-gray-500">Tipo: {fileType.toUpperCase()}</p>
                    </div>
                  </div>
                  <button 
                    onClick={clearFile}
                    className="p-2 rounded-full hover:bg-gray-100 text-gray-500 hover:text-red-500 transition-colors"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                    </svg>
                  </button>
                </div>
              ) : (
                <>
                  <svg xmlns="http://www.w3.org/2000/svg" className="mx-auto h-12 w-12 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                  <div className="mt-4 text-sm text-gray-600">
                    <label className="relative cursor-pointer font-medium text-indigo-600 hover:text-indigo-500">
                      <span>Sube un archivo</span>
                      <input 
                        type="file" 
                        ref={fileInputRef}
                        onChange={handleFileChange} 
                        accept=".xls,.xlsx,.csv,.tsv" 
                        className="sr-only" 
                      />
                    </label>
                    <p className="pl-1">o arrástralo aquí</p>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    Formatos soportados: XLS, XLSX, CSV, TSV (Tamaño máximo: 10MB)
                  </p>
                </>
              )}
            </div>

            {/* Mensajes de estado */}
            {error && (
              <div className="mt-4 p-3 bg-red-50 text-red-700 rounded-lg flex items-center">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
                {error}
              </div>
            )}
            
            {successMessage && (
              <div className="mt-4 p-3 bg-green-50 text-green-700 rounded-lg flex items-center">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
                {successMessage}
              </div>
            )}

            {/* Opciones de conversión */}
            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Formato de entrada
                </label>
                <div className="relative">
                  <div className="bg-gray-100 border border-gray-300 rounded-lg py-2 px-3 text-gray-500">
                    {fileType ? fileType.toUpperCase() : 'Seleccione un archivo'}
                  </div>
                </div>
              </div>
              
              <div>
                <label htmlFor="outputFormat" className="block text-sm font-medium text-gray-700 mb-1">
                  Convertir a
                </label>
                <select
                  id="outputFormat"
                  value={outputFormat}
                  onChange={(e) => setOutputFormat(e.target.value)}
                  className="block w-full pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm rounded-lg"
                >
                  <option value="xlsx">Excel (XLSX)</option>
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                </select>
              </div>
            </div>

            {/* Botón de conversión */}
            <div className="mt-8">
              <button
                onClick={convertFile}
                disabled={isConverting || !file}
                className={`w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-sm font-medium text-white 
                  ${isConverting ? 'bg-yellow-500 hover:bg-yellow-600' : 
                    file ? 'bg-indigo-600 hover:bg-indigo-700' : 
                    'bg-gray-300 cursor-not-allowed'} 
                  focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 transition-colors`}
              >
                {isConverting ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Convirtiendo...
                  </>
                ) : (
                  <>
                    <svg xmlns="http://www.w3.org/2000/svg" className="-ml-1 mr-3 h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Convertir y Descargar
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Información adicional */}
          <div className="bg-gray-50 px-6 py-4 sm:px-8">
            <div className="flex items-start">
              
            </div>
          </div>
        </div>

        {/* Formatos soportados */}
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="bg-white rounded-lg shadow p-5 flex flex-col items-center text-center">
            <div className="bg-blue-100 p-3 rounded-full">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <h4 className="mt-3 font-medium text-gray-900">Excel</h4>
            <p className="mt-1 text-sm text-gray-500">.xls, .xlsx</p>
          </div>
          
          <div className="bg-white rounded-lg shadow p-5 flex flex-col items-center text-center">
            <div className="bg-yellow-100 p-3 rounded-full">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-yellow-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <h4 className="mt-3 font-medium text-gray-900">CSV</h4>
            <p className="mt-1 text-sm text-gray-500">.csv</p>
          </div>
          
          <div className="bg-white rounded-lg shadow p-5 flex flex-col items-center text-center">
            <div className="bg-purple-100 p-3 rounded-full">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <h4 className="mt-3 font-medium text-gray-900">TSV</h4>
            <p className="mt-1 text-sm text-gray-500">.tsv</p>
          </div>
          
          <div className="bg-white rounded-lg shadow p-5 flex flex-col items-center text-center">
            <div className="bg-green-100 p-3 rounded-full">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
            </div>
            <h4 className="mt-3 font-medium text-gray-900">Descargar</h4>
            <p className="mt-1 text-sm text-gray-500">.xlsx, .csv, .json</p>
          </div>
        </div>

        {/* Nota */}
        <div className="mt-8 text-center text-sm text-gray-500">
          <p>Conversión realizada completamente en tu navegador - Tus archivos nunca salen de tu dispositivo</p>
        </div>
      </div>
    </div>
  );
};

export default FileConverter;