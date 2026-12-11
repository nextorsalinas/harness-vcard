import * as pdfjsLib from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Error leyendo ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function renderPdfPageToDataUrl(page) {
  const viewport = page.getViewport({ scale: 1.5 });
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas.toDataURL("image/jpeg", 0.85);
}

export async function extractPagesFromFile(file) {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";

  if (["png", "jpg", "jpeg", "webp"].includes(ext)) {
    const imageDataUrl = await readFileAsDataUrl(file);
    return {
      fileType: "image",
      pages: [{ pageNumber: 1, text: "", imageDataUrl }],
    };
  }

  if (["txt", "md", "csv", "json"].includes(ext)) {
    const text = await file.text();
    return {
      fileType: ext,
      pages: [{ pageNumber: 1, text }],
    };
  }

  if (ext === "pdf") {
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const pages = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      const extractedText = textContent.items
        .map((item) => item.str || "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      if (extractedText.length >= 25) {
        pages.push({ pageNumber: i, text: extractedText });
      } else {
        const imageDataUrl = await renderPdfPageToDataUrl(page);
        pages.push({ pageNumber: i, text: "", imageDataUrl });
      }
    }

    return { fileType: "pdf", pages };
  }

  throw new Error(`Formato no soportado: .${ext}`);
}
