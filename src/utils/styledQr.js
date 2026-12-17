import QRCodeStyling from "qr-code-styling";

export function createStyledQrInstance({
  data = "",
  width = 300,
  height = 300,
  margin = 30,
  color = "#000000",
  logo = "",
} = {}) {
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(color) ? color : "#000000";
  return new QRCodeStyling({
    width,
    height,
    margin,
    type: "canvas",
    data,
    image: logo || "",
    imageOptions: {
      crossOrigin: "anonymous",
      margin: 10,
      imageSize: 0.2,
    },
    dotsOptions: {
      type: "dots",
      color: safeColor,
    },
    cornersSquareOptions: {
      type: "extra-rounded",
      color: safeColor,
    },
    backgroundOptions: {
      color: "#ffffff",
    },
  });
}

export async function renderStyledQrDataUrl({
  data,
  width = 300,
  height = 300,
  margin = 30,
  color = "#000000",
  logo = "",
} = {}) {
  if (!data) return "";
  const qr = createStyledQrInstance({
    data,
    width,
    height,
    margin,
    color,
    logo,
  });
  const blob = await qr.getRawData("png");
  if (!blob) return "";

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
