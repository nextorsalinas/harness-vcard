import React, { useState, useRef, useEffect } from 'react';
import JsBarcode from 'jsbarcode';
import baseImage from "../assets/base.png";
import { renderStyledQrDataUrl } from "../utils/styledQr";

const TarjetaAcceso = () => {
    const [clientId, setClientId] = useState('');
    const [qrText, setQrText] = useState('');
    const [passwordText, setPasswordText] = useState('');
    const [generatedLink, setGeneratedLink] = useState('');
    const [generatedDoctorName, setGeneratedDoctorName] = useState('');
    const [generatedPassword, setGeneratedPassword] = useState('');
    const canvasRef = useRef(null);
    const barcodeRef = useRef(null);

    // Tamaño del QR
    const qrSize = 480;

    useEffect(() => {
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        const imageElement = new Image();
        imageElement.src = baseImage;
        imageElement.onload = () => {
            canvas.width = imageElement.width;
            canvas.height = imageElement.height;
            context.drawImage(imageElement, 0, 0);
        };
    }, []);

    const generateQRCode = async () => {
        try {
            const canvas = canvasRef.current;
            const context = canvas.getContext('2d');

            // Crear URL a partir del clientId
            const url = `https://doctorcercademi.com.mx/vcard/?view=medvcard&client_id=${clientId}`;
            
            // Guardar datos generados para mostrar en pantalla
            setGeneratedLink(url);
            setGeneratedDoctorName(qrText);
            setGeneratedPassword(passwordText);

            // Generar QR estilizado
            const styledQrDataUrl = await renderStyledQrDataUrl({
                data: url,
                width: qrSize,
                height: qrSize,
                margin: 20,
            });
            const qrImage = new Image();
            qrImage.src = styledQrDataUrl;

            qrImage.onload = () => {
                context.clearRect(0, 0, canvas.width, canvas.height);

                // Dibujar la imagen base en el canvas
                const imageElement = new Image();
                imageElement.src = baseImage;
                imageElement.onload = () => {
                    context.drawImage(imageElement, 0, 0);

                    // Dibujar QR sobre la imagen
                    context.drawImage(qrImage, 65, 186, qrSize, qrSize);

                    // Dibujar el texto del nombre del doctor
                    if (qrText) {
                        context.font = 'bold 40px Poppins';
                        context.fillStyle = '#000';
                        context.textAlign = 'center';
                        context.fillText(qrText, canvas.width / 2, 186 + qrSize + 80);
                    }

                    // Dibujar el texto del password
                    context.font = 'bold 30px Poppins';
                    context.fillStyle = '#FF0000';
                    context.textAlign = 'center';
                    context.fillText(passwordText, canvas.width / 2, 186 + qrSize + 150);

                    // Generar el código de barras
                    if (barcodeRef.current) {
                        JsBarcode(barcodeRef.current, clientId, { format: 'CODE128', width: 2, height: 100 });
                    }
                };
            };

            // Limpiar los campos de entrada después de generar la tarjeta
            setClientId('');
            setQrText('');
            setPasswordText('');

        } catch (error) {
            console.error('Error generando el código QR:', error);
        }
    };

    const downloadImage = () => {
        const canvas = canvasRef.current;
        const dataURL = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = dataURL;
        link.download = 'tarjeta_acceso.png';
        link.click();
    };

    return (
        <div className="flex flex-col items-center p-1 bg-gray-100 text-gray-900">
            <h1 className="text-1xl font-bold mb-6">ID de Acceso a plataforma</h1>
            <div className="flex w-full max-w-6xl p-3 rounded-lg shadow-lg bg-white">
                <div className="flex-1 pr-4">
                    <div className="mb-4">
                        <label className="block mb-2 font-semibold">Id V-card Médico:</label>
                        <input
                            type="text"
                            value={clientId}
                            onChange={(e) => setClientId(e.target.value)}
                            className="w-full border p-2 rounded-lg border-gray-300"
                        />
                    </div>
                    <div className="mb-4">
                        <label className="block mb-2 font-semibold">Nombre del Doctor:</label>
                        <input
                            type="text"
                            value={qrText}
                            onChange={(e) => setQrText(e.target.value)}
                            className="w-full border p-2 rounded-lg border-gray-300"
                        />
                    </div>
                    <div className="mb-4">
                        <label className="block mb-2 font-semibold">Password:</label>
                        <input
                            type="text"
                            value={passwordText}
                            onChange={(e) => setPasswordText(e.target.value)}
                            className="w-full border p-2 rounded-lg border-gray-300"
                        />
                    </div>
                    <button
                        onClick={generateQRCode}
                        className="w-full bg-blue-600 text-white font-semibold py-2 rounded-lg hover:bg-blue-700 mb-2"
                    >
                        Generar Tarjeta de Acceso
                    </button>
                    <button
                        onClick={downloadImage}
                        className="w-full bg-blue-800 text-white font-semibold py-2 rounded-lg hover:bg-blue-700"
                    >
                        Descargar Card
                    </button>
                </div>

                <div className="flex-1 pl-4 flex justify-center items-center">
                    <canvas ref={canvasRef} className="max-w-full max-h-96 h-auto mb-4 border"></canvas>
                </div>
            </div>

            {/* Mostrar detalles generados */}
            <div className="mt-6 w-full max-w-6xl p-6 rounded-lg shadow-lg bg-white">
    {/* Mostrar un enlace funcional para el Link QR */}
    <p>
        <strong>Link de usuario:</strong>{' '}
        {generatedLink ? (
            <a
                href={generatedLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 underline hover:text-blue-800"
            >
                {generatedLink}
            </a>
        ) : (
            ""
        )}
    </p>

    <p><strong>Nombre del Doctor:</strong> {generatedDoctorName }</p>
    <p><strong>Password:</strong> {generatedPassword}</p>
</div>

        </div>
    );
};

export default TarjetaAcceso;
