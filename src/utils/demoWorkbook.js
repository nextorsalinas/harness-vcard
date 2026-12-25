/**
 * Genera 100% localmente en el navegador un Excel "sucio" realista de ERP
 * (títulos combinados, tasa IVA en celda B3, fila decorativa de grupos,
 * 120 ventas en 12 meses con fórmulas cacheadas, formato moneda/fecha y
 * filas resumen TOTALES / PROMEDIO / MÁXIMO / MÍNIMO) para la demo en 1 clic.
 */

const VENDORS = ["María Torres", "Ana López", "Sofía Méndez", "Carlos Ruiz", "Jorge Díaz"];
const REGIONS = ["Occidente", "Norte", "Centro", "Sur"];
const PRODUCTS = [
  { name: "Licencia Anual Pro", price: 14500 },
  { name: "Implementación ERP", price: 28000 },
  { name: "Soporte Dedicado", price: 8900 },
  { name: "Módulo Auditoría", price: 11200 },
  { name: "Capacitación Equipo", price: 6400 },
];

// PRNG determinístico para que el archivo demo sea siempre idéntico y reproducible
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function createDemoWorkbookBytes() {
  const mod = await import("exceljs");
  const ExcelJS = mod.default || mod;
  const wb = new ExcelJS.Workbook();
  wb.created = new Date("2026-01-15T12:00:00Z");

  const ws = wb.addWorksheet("Ventas");
  const IVA_RATE = 0.16;

  // Filas 1-3: banners de título combinados + tasa IVA editable
  ws.mergeCells("A1:K1");
  ws.getCell("A1").value = "REPORTE DE VENTAS 2026 — DEMO ARQUEO";
  ws.getCell("A1").font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };

  ws.mergeCells("A2:K2");
  ws.getCell("A2").value = "Datos ficticios de ejemplo con celdas combinadas, fórmulas y filas resumen. IVA en B3.";
  ws.getCell("A2").font = { italic: true, size: 9, color: { argb: "FF475569" } };

  ws.getCell("A3").value = "Tasa IVA";
  ws.getCell("A3").font = { bold: true, size: 10 };
  ws.getCell("B3").value = IVA_RATE;
  ws.getCell("B3").numFmt = "0%";

  // Fila 4: encabezados decorativos combinados (Capa 0 los limpia sin prefijos redundantes)
  ws.mergeCells("A4:D4");
  ws.getCell("A4").value = "DATOS DE LA VENTA";
  ws.mergeCells("E4:G4");
  ws.getCell("E4").value = "PRODUCTO";
  ws.mergeCells("H4:K4");
  ws.getCell("H4").value = "IMPORTES";
  for (const col of ["A4", "E4", "H4"]) {
    ws.getCell(col).font = { bold: true, size: 9, color: { argb: "FFFFFFFF" } };
    ws.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF334155" } };
    ws.getCell(col).alignment = { horizontal: "center" };
  }

  // Fila 5: encabezados reales
  const headers = [
    "Folio",
    "Fecha",
    "Vendedor",
    "Región",
    "Producto",
    "Cantidad",
    "Precio unitario",
    "Subtotal",
    "IVA",
    "Total",
    "Nivel",
  ];
  const hRow = ws.getRow(5);
  headers.forEach((h, idx) => {
    const c = hRow.getCell(idx + 1);
    c.value = h;
    c.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
  });

  const rand = mulberry32(202604);
  const ROW_COUNT = 120;
  const firstDataRow = 6;
  const lastDataRow = firstDataRow + ROW_COUNT - 1;

  let sumQty = 0;
  let sumSub = 0;
  let sumIva = 0;
  let sumTot = 0;
  let maxTot = 0;
  let minTot = Infinity;
  const vendorStats = new Map(VENDORS.map((v) => [v, { count: 0, total: 0 }]));

  for (let i = 0; i < ROW_COUNT; i++) {
    const rNum = firstDataRow + i;
    const monthIdx = i % 12;
    const day = 1 + Math.floor(rand() * 27);
    const fecha = new Date(Date.UTC(2026, monthIdx, day));
    const vendor = VENDORS[Math.floor(rand() * VENDORS.length)];
    const region = REGIONS[Math.floor(rand() * REGIONS.length)];
    const prod = PRODUCTS[Math.floor(rand() * PRODUCTS.length)];
    const qty = 1 + Math.floor(rand() * 8);
    const subtotal = Number((qty * prod.price).toFixed(2));
    const iva = Number((subtotal * IVA_RATE).toFixed(2));
    const total = Number((subtotal + iva).toFixed(2));
    const nivel = total >= 65000 ? "Alto" : total >= 25000 ? "Medio" : "Estándar";

    sumQty += qty;
    sumSub += subtotal;
    sumIva += iva;
    sumTot += total;
    if (total > maxTot) maxTot = total;
    if (total < minTot) minTot = total;

    const vs = vendorStats.get(vendor);
    vs.count += 1;
    vs.total = Number((vs.total + total).toFixed(2));

    const row = ws.getRow(rNum);
    row.getCell(1).value = `VTA-${String(i + 1).padStart(4, "0")}`;
    row.getCell(2).value = fecha;
    row.getCell(2).numFmt = "dd/mm/yyyy";
    row.getCell(3).value = vendor;
    row.getCell(4).value = region;
    row.getCell(5).value = prod.name;
    row.getCell(6).value = qty;
    row.getCell(6).numFmt = "#,##0";
    row.getCell(7).value = prod.price;
    row.getCell(7).numFmt = "$#,##0.00";
    row.getCell(8).value = { formula: `F${rNum}*G${rNum}`, result: subtotal };
    row.getCell(8).numFmt = "$#,##0.00";
    row.getCell(9).value = { formula: `H${rNum}*$B$3`, result: iva };
    row.getCell(9).numFmt = "$#,##0.00";
    row.getCell(10).value = { formula: `H${rNum}+I${rNum}`, result: total };
    row.getCell(10).numFmt = "$#,##0.00";
    row.getCell(11).value = {
      formula: `IF(J${rNum}>=65000,"Alto",IF(J${rNum}>=25000,"Medio","Estándar"))`,
      result: nivel,
    };
  }

  sumSub = Number(sumSub.toFixed(2));
  sumIva = Number(sumIva.toFixed(2));
  sumTot = Number(sumTot.toFixed(2));

  // Filas resumen al pie con celdas combinadas A:E (como en reportes reales)
  const summarySpecs = [
    {
      label: "TOTALES",
      fn: "SUM",
      vals: [sumQty, null, sumSub, sumIva, sumTot],
      bg: "FFDCFCE7",
    },
    {
      label: "PROMEDIO",
      fn: "AVERAGE",
      vals: [
        Number((sumQty / ROW_COUNT).toFixed(2)),
        null,
        Number((sumSub / ROW_COUNT).toFixed(2)),
        Number((sumIva / ROW_COUNT).toFixed(2)),
        Number((sumTot / ROW_COUNT).toFixed(2)),
      ],
      bg: "FFF1F5F9",
    },
    {
      label: "MÁXIMO",
      fn: "MAX",
      vals: [8, null, null, null, maxTot],
      bg: "FFF1F5F9",
    },
    {
      label: "MÍNIMO",
      fn: "MIN",
      vals: [1, null, null, null, minTot],
      bg: "FFF1F5F9",
    },
  ];

  summarySpecs.forEach((spec, idx) => {
    const rNum = lastDataRow + 1 + idx;
    ws.mergeCells(`A${rNum}:E${rNum}`);
    const row = ws.getRow(rNum);
    row.getCell(1).value = spec.label;
    row.getCell(1).font = { bold: true, size: 10 };
    const colLetters = ["F", "G", "H", "I", "J"];
    spec.vals.forEach((val, vIdx) => {
      if (val === null) return;
      const colIdx = 6 + vIdx;
      const colL = colLetters[vIdx];
      const cell = row.getCell(colIdx);
      cell.value = { formula: `${spec.fn}(${colL}${firstDataRow}:${colL}${lastDataRow})`, result: val };
      cell.font = { bold: true, size: 10 };
      cell.numFmt = colIdx === 6 ? "#,##0" : "$#,##0.00";
    });
    for (let c = 1; c <= 11; c++) {
      row.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: spec.bg } };
    }
  });

  // Segunda hoja: Resumen por vendedor
  const wsRes = wb.addWorksheet("Resumen");
  wsRes.mergeCells("A1:C1");
  wsRes.getCell("A1").value = "RESUMEN POR VENDEDOR";
  wsRes.getCell("A1").font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  wsRes.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };

  const resH = wsRes.getRow(2);
  ["Vendedor", "Ventas", "Total con IVA"].forEach((t, i) => {
    resH.getCell(i + 1).value = t;
    resH.getCell(i + 1).font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    resH.getCell(i + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
  });

  let resRowNum = 3;
  for (const [vendor, st] of vendorStats.entries()) {
    const r = wsRes.getRow(resRowNum);
    r.getCell(1).value = vendor;
    r.getCell(2).value = st.count;
    r.getCell(2).numFmt = "#,##0";
    r.getCell(3).value = st.total;
    r.getCell(3).numFmt = "$#,##0.00";
    resRowNum += 1;
  }

  const totR = wsRes.getRow(resRowNum);
  totR.getCell(1).value = "TOTAL";
  totR.getCell(1).font = { bold: true };
  totR.getCell(2).value = { formula: `SUM(B3:B${resRowNum - 1})`, result: ROW_COUNT };
  totR.getCell(2).font = { bold: true };
  totR.getCell(3).value = { formula: `SUM(C3:C${resRowNum - 1})`, result: sumTot };
  totR.getCell(3).font = { bold: true };
  totR.getCell(3).numFmt = "$#,##0.00";

  const outBuf = await wb.xlsx.writeBuffer();
  const bytes = outBuf instanceof Uint8Array ? outBuf : new Uint8Array(outBuf);
  return {
    name: "reporte_ventas_demo_2026.xlsx",
    bytes,
  };
}
