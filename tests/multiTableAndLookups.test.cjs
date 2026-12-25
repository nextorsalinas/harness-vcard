const assert = require("assert");
const fs = require("fs");
const { createServer } = require("vite");
const ExcelJS = require("exceljs");
const XLSX = require("xlsx");

async function buildPrueba2LikeWorkbook() {
  const wb = new ExcelJS.Workbook();

  // Hoja 1: Inventario (15 filas con 3 claves repetidas: ART-001, ART-059, ART-084)
  const wsInv = wb.addWorksheet("Inventario");
  wsInv.getCell("A1").value = "INVENTARIO GENERAL";
  ["Clave", "Producto", "Existencia", "Costo unitario", "Valor"].forEach((h, idx) => {
    wsInv.getRow(3).getCell(idx + 1).value = h;
  });
  const invCodes = [
    "ART-001", "ART-002", "ART-003", "ART-004", "ART-005",
    "ART-059", "ART-007", "ART-008", "ART-009", "ART-084",
    "ART-001", "ART-059", "ART-084", "ART-014", "ART-015",
  ];
  invCodes.forEach((code, idx) => {
    const r = 4 + idx;
    const row = wsInv.getRow(r);
    row.getCell(1).value = code;
    row.getCell(2).value = `Artículo ${idx + 1}`;
    row.getCell(3).value = 10 + idx;
    row.getCell(4).value = 100;
    row.getCell(5).value = { formula: `C${r}*D${r}` };
  });

  // Hoja 2: Nomina (16 filas con 4 "No. empleado" repetidos: EMP-010, EMP-015, EMP-041, EMP-053)
  const wsNom = wb.addWorksheet("Nomina");
  wsNom.getCell("A1").value = "NÓMINA QUINCENAL";
  ["No. empleado", "Nombre", "Departamento", "Días", "Sueldo diario", "Neto"].forEach((h, idx) => {
    wsNom.getRow(6).getCell(idx + 1).value = h;
  });
  const empCodes = [
    "EMP-010", "EMP-011", "EMP-012", "EMP-015", "EMP-016", "EMP-017",
    "EMP-041", "EMP-042", "EMP-043", "EMP-053", "EMP-054", "EMP-055",
    "EMP-010", "EMP-015", "EMP-041", "EMP-053",
  ];
  empCodes.forEach((code, idx) => {
    const r = 7 + idx;
    const row = wsNom.getRow(r);
    row.getCell(1).value = code;
    row.getCell(2).value = `Empleado ${idx + 1}`;
    row.getCell(3).value = idx % 2 === 0 ? "Operaciones" : "Ventas";
    row.getCell(4).value = 15;
    row.getCell(5).value = 500;
    row.getCell(6).value = { formula: `D${r}*E${r}` };
  });

  const buf = await wb.xlsx.writeBuffer();
  return buf instanceof Uint8Array ? buf : new Uint8Array(buf);
}

async function buildVentasAndGastosWorkbook({
  withBlankRows = true,
  gastosHasFormulaMxn = false,
  gastosConceptoFirst = false,
} = {}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Reporte");

  // Área superior de metadatos + tipo de cambio en C2
  ws.getCell("A1").value = "REPORTE OPERATIVO MENSUAL";
  ws.getCell("B2").value = "Tipo de cambio USD";
  ws.getCell("C2").value = 18.5;

  // Tabla 1: Ventas (80 filas)
  ws.getCell("A4").value = "Ventas";
  const ventasHeaders = ["Folio", "Fecha", "Cliente", "Producto", "Cantidad", "Precio", "Total"];
  ventasHeaders.forEach((h, idx) => {
    ws.getRow(5).getCell(idx + 1).value = h;
  });

  const clientes = ["Acme", "Norte SA", "Delta", "Omega"];
  const productos = [
    { name: "Licencia", price: 1200 },
    { name: "Soporte", price: 850 },
    { name: "Capacitación", price: 600 },
  ];

  let expectedVentasTotal = 0;
  for (let i = 0; i < 80; i++) {
    const r = 6 + i;
    const qty = (i % 5) + 1;
    const prod = productos[i % productos.length];
    const rowTotal = qty * prod.price;
    expectedVentasTotal += rowTotal;

    const row = ws.getRow(r);
    row.getCell(1).value = `VTA-${String(i + 1).padStart(3, "0")}`;
    row.getCell(2).value = `2026-0${(i % 3) + 1}-${String((i % 25) + 1).padStart(2, "0")}`;
    row.getCell(3).value = clientes[i % clientes.length];
    row.getCell(4).value = prod.name;
    row.getCell(5).value = qty;
    row.getCell(6).value = prod.price;
    row.getCell(7).value = { formula: `E${r}*F${r}` }; // sin caché
  }

  // Fila total de Ventas (fila 86)
  const ventasTotalRow = 86;
  ws.getRow(ventasTotalRow).getCell(1).value = "Total Ventas";
  ws.getRow(ventasTotalRow).getCell(7).value = { formula: "SUM(G6:G85)" };

  // Separación (filas en blanco opcionales) + Título + Nuevo encabezado para Gastos (25 filas)
  const gastosTitleRow = withBlankRows ? 89 : 87;
  ws.getRow(gastosTitleRow).getCell(1).value = "Gastos";

  const gastosHeaderRow = gastosTitleRow + 1;
  const gastosHeaders = gastosConceptoFirst
    ? ["Concepto", "Categoría", "Fecha", "Moneda", "Monto"]
    : gastosHasFormulaMxn
      ? ["Fecha", "Concepto", "Categoría", "Moneda", "Monto", "Monto MXN"]
      : ["Fecha", "Concepto", "Categoría", "Moneda", "Monto"];
  gastosHeaders.forEach((h, idx) => {
    ws.getRow(gastosHeaderRow).getCell(idx + 1).value = h;
  });

  const conceptos = ["Renta oficina", "Licencia nube", "Viáticos", "Papelería", "Mensajería"];
  const categorias = ["Operación", "TI", "Comercial"];
  const textAmountFormatters = [
    (n) => `$${n.toLocaleString("en-US")}.00`,
    (n) => `${n} pesos`,
    (n) => `$${n} USD`,
    (n) => `USD ${n}`,
    (n) => `MXN ${n.toLocaleString("en-US")}`,
    (n) => n,
  ];

  let expectedGastosMxn = 0;
  for (let i = 0; i < 25; i++) {
    const r = gastosHeaderRow + 1 + i;
    const isUsd = i % 3 === 0;
    const moneda = isUsd ? "USD" : "MXN";
    const baseAmt = isUsd ? 100 + (i % 5) * 25 : 500 + (i % 6) * 150;
    expectedGastosMxn += isUsd ? baseAmt * 18.5 : baseAmt;

    // Formatos variados de texto con moneda y número
    let montoCell;
    if (isUsd) {
      montoCell = i % 2 === 0 ? `$${baseAmt} USD` : `USD ${baseAmt}`;
    } else {
      const fmt = textAmountFormatters[i % 2 === 0 ? 0 : i % 4 === 1 ? 1 : 4];
      montoCell = fmt(baseAmt);
    }

    const row = ws.getRow(r);
    const fechaVal = `${String((i % 25) + 1).padStart(2, "0")}/0${(i % 2) + 1}/2026`;
    // En la variante Concepto primero, usar alta unicidad (>=70%) con repetidos para asegurar que Concepto nunca se vuelva ID
    const conceptoVal = gastosConceptoFirst
      ? i < 20
        ? `Gasto operativo ${i + 1}`
        : `Gasto operativo ${(i % 5) + 1}`
      : conceptos[i % conceptos.length];
    const categoriaVal = categorias[i % categorias.length];

    if (gastosConceptoFirst) {
      row.getCell(1).value = conceptoVal;
      row.getCell(2).value = categoriaVal;
      row.getCell(3).value = fechaVal;
      row.getCell(4).value = moneda;
      row.getCell(5).value = montoCell;
    } else {
      row.getCell(1).value = fechaVal;
      row.getCell(2).value = conceptoVal;
      row.getCell(3).value = categoriaVal;
      row.getCell(4).value = moneda;
      row.getCell(5).value = montoCell;
      if (gastosHasFormulaMxn) {
        row.getCell(6).value = { formula: `IF(D${r}="USD", E${r}*$C$2, E${r})` };
      }
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  return {
    bytes: buf instanceof Uint8Array ? buf : new Uint8Array(buf),
    expectedVentasTotal,
    expectedGastosMxn: Number(expectedGastosMxn.toFixed(2)),
  };
}

async function run() {
  const server = await createServer({
    logLevel: "silent",
    server: { middlewareMode: true },
    optimizeDeps: { disabled: true },
  });
  try {
    const { extractFileSchema } = await server.ssrLoadModule("/src/utils/excelProfiler.js");
    const { buildLocalCleanPlan, exportCleanWorkbookXlsx } = await server.ssrLoadModule(
      "/src/utils/excelNormalizer.js"
    );
    const { createDemoWorkbookBytes } = await server.ssrLoadModule("/src/utils/demoWorkbook.js");

    // 1. Prueba principal (prueba3): una hoja con Ventas (80 filas) + Gastos (25 filas), tipo de cambio en C2
    const fixture = await buildVentasAndGastosWorkbook({ withBlankRows: true, gastosHasFormulaMxn: false });
    const schema = extractFileSchema("reporte_mixto.xlsx", fixture.bytes);
    assert.strictEqual(schema.sheets.length, 2, "extractFileSchema debe detectar 2 tablas (Ventas y Gastos)");
    assert.strictEqual(schema.sheets[0].sheetName, "Ventas");
    assert.strictEqual(schema.sheets[0].totalRowsReal, 80, "Ventas en vista previa debe tener 80 filas");
    assert.strictEqual(schema.sheets[1].sheetName, "Gastos");
    assert.strictEqual(schema.sheets[1].totalRowsReal, 25, "Gastos en vista previa debe tener 25 filas");

    const plan = buildLocalCleanPlan(
      { name: "reporte_mixto.xlsx", bytes: fixture.bytes, schema, sheetOverrides: {} },
      { includeAuditSheet: true, includeCharts: true }
    );
    assert.strictEqual(plan.blockingIssues.length, 0, "No debe haber bloqueos en reporte_mixto");
    assert.deepStrictEqual(
      plan.sheets.map((s) => s.name),
      ["Ventas_v4", "Gastos_v4", "Graficas", "Auditoria"]
    );

    const exported = await exportCleanWorkbookXlsx(
      "reporte_mixto.xlsx",
      fixture.bytes,
      {},
      { includeAuditSheet: true, includeCharts: true }
    );

    const outWb = XLSX.read(exported.bytes, { type: "array" });
    assert.deepStrictEqual(outWb.SheetNames, ["Ventas_v4", "Gastos_v4", "Graficas", "Auditoria"]);

    const ventasRows = XLSX.utils.sheet_to_json(outWb.Sheets["Ventas_v4"], { defval: "" });
    const gastosRows = XLSX.utils.sheet_to_json(outWb.Sheets["Gastos_v4"], { defval: "" });

    assert.strictEqual(ventasRows.length, 80, "Ventas_v4 debe tener exactamente 80 filas");
    assert.strictEqual(gastosRows.length, 25, "Gastos_v4 debe tener exactamente 25 filas");

    // Verificar sumas exactas de Ventas
    const ventasSum = ventasRows.reduce((a, r) => a + (typeof r.Total === "number" ? r.Total : 0), 0);
    assert.strictEqual(ventasSum, fixture.expectedVentasTotal, "Suma Total de Ventas debe cuadrar");

    // Verificar Gastos: montos convertidos a número + Monto MXN calculado usando C2 (18.50)
    assert(
      gastosRows.every((r) => typeof r.Monto === "number" && Number.isFinite(r.Monto)),
      "Todos los montos en texto de Gastos deben convertirse a número"
    );
    assert(
      gastosRows.every((r) => typeof r["Monto MXN"] === "number" && Number.isFinite(r["Monto MXN"])),
      "Todas las filas de Gastos deben tener Monto MXN calculado con C2"
    );
    const gastosMxnSum = Number(
      gastosRows.reduce((a, r) => a + r["Monto MXN"], 0).toFixed(2)
    );
    assert.strictEqual(gastosMxnSum, fixture.expectedGastosMxn, "Suma Monto MXN debe coincidir con C2=18.50");

    // Verificar que NO marca como duplicados los conceptos o categorías repetidos en Gastos
    const gastosDups = exported.audit.findings.duplicateIds.filter((d) => d.sheet === "Gastos");
    assert.strictEqual(
      gastosDups.length,
      0,
      "No debe marcar como IDs duplicados los conceptos o categorías repetidos en Gastos"
    );

    // Verificar gráficas independientes para Ventas y Gastos (usando Total y Monto MXN)
    assert(
      exported.charts.some((c) => c.sourceSheet === "Ventas" && c.metricCol === "Total"),
      "Debe generar gráficas de Ventas sobre Total"
    );
    assert(
      exported.charts.some((c) => c.sourceSheet === "Gastos" && c.metricCol === "Monto MXN"),
      "Debe generar gráficas de Gastos sobre Monto MXN"
    );
    assert.deepStrictEqual(
      plan.charts.map((c) => c.title),
      exported.charts.map((c) => c.title),
      "Las gráficas del Plan y del Excel exportado deben coincidir 100%"
    );

    // Verificar cuadre de Ventas en Auditoría
    assert(
      exported.audit.checksums.some((c) => c.column === "Ventas: Total" && c.matched === true && c.diff === 0),
      "Ventas debe cuadrar contra Total Ventas"
    );

    console.log(
      `PASS 1: Multi-tabla prueba3 (Ventas=${ventasRows.length}, Gastos=${gastosRows.length}, Monto MXN=$${gastosMxnSum}, dupGastos=0, charts=${exported.charts.length})`
    );

    // 2. Variante prueba3: separación directa después de Total Ventas + fórmula $C$2 en Gastos + 0 duplicados en Gastos
    const fixtureDirect = await buildVentasAndGastosWorkbook({
      withBlankRows: false,
      gastosHasFormulaMxn: true,
    });
    const expDirect = await exportCleanWorkbookXlsx(
      "reporte_directo.xlsx",
      fixtureDirect.bytes,
      {},
      { includeAuditSheet: true, includeCharts: true }
    );
    const outDirect = XLSX.read(expDirect.bytes, { type: "array" });
    const vDirect = XLSX.utils.sheet_to_json(outDirect.Sheets["Ventas_v4"], { defval: "" });
    const gDirect = XLSX.utils.sheet_to_json(outDirect.Sheets["Gastos_v4"], { defval: "" });
    assert.strictEqual(vDirect.length, 80, "Ventas (sin blank) debe tener 80 filas");
    assert.strictEqual(gDirect.length, 25, "Gastos (con fórmula $C$2) debe tener 25 filas");
    assert.strictEqual(
      expDirect.audit.findings.duplicateIds.filter((d) => d.sheet === "Gastos").length,
      0,
      "Gastos (variante directa) debe tener 0 IDs duplicados"
    );
    const gDirectSum = Number(gDirect.reduce((a, r) => a + r["Monto MXN"], 0).toFixed(2));
    assert.strictEqual(gDirectSum, fixtureDirect.expectedGastosMxn, "Fórmula $C$2 en tabla 2 debe evaluar exacto");
    console.log(`PASS 2: Multi-tabla tras fila Total sin blanco + fórmula $C$2 (Ventas=80, Gastos=25, dupGastos=0, MXN=$${gDirectSum})`);

    // 3. Variante prueba3: Gastos con "Concepto" como primera columna y alta unicidad (80%) -> sigue en 0 IDs duplicados
    const fixtureConceptoFirst = await buildVentasAndGastosWorkbook({
      withBlankRows: true,
      gastosConceptoFirst: true,
    });
    const expConceptoFirst = await exportCleanWorkbookXlsx(
      "reporte_gastos_concepto_col1.xlsx",
      fixtureConceptoFirst.bytes,
      {},
      { includeAuditSheet: true, includeCharts: true }
    );
    const gastosConceptoDups = expConceptoFirst.audit.findings.duplicateIds.filter((d) => d.sheet === "Gastos");
    assert.strictEqual(
      gastosConceptoDups.length,
      0,
      "Concepto como primera columna de Gastos nunca debe marcarse como ID duplicado"
    );
    console.log("PASS 3: Gastos con Concepto en columna 1 (0 IDs duplicados)");

    // 4. Regresión prueba2: "No. empleado" en Nomina y "Clave" en Inventario -> 7 IDs repetidos sin borrar filas
    const prueba2Bytes = await buildPrueba2LikeWorkbook();
    const expP2 = await exportCleanWorkbookXlsx(
      "prueba2_fixture.xlsx",
      prueba2Bytes,
      {},
      { includeAuditSheet: true, includeCharts: true }
    );
    const outP2 = XLSX.read(expP2.bytes, { type: "array" });
    const invP2Rows = XLSX.utils.sheet_to_json(outP2.Sheets["Inventario_v4"], { defval: "" });
    const nomP2Rows = XLSX.utils.sheet_to_json(outP2.Sheets["Nomina_v4"], { defval: "" });
    assert.strictEqual(invP2Rows.length, 15, "Inventario no debe borrar filas con IDs repetidos");
    assert.strictEqual(nomP2Rows.length, 16, "Nomina no debe borrar filas con IDs repetidos");

    const p2Dups = expP2.audit.findings.duplicateIds;
    assert.strictEqual(p2Dups.length, 7, "prueba2 debe marcar exactamente 7 IDs repetidos (3 Inventario + 4 Nomina)");
    const invDupIds = p2Dups
      .filter((d) => d.sheet === "Inventario")
      .map((d) => d.id)
      .sort();
    const nomDups = p2Dups.filter((d) => d.sheet === "Nomina");
    const nomDupIds = nomDups.map((d) => d.id).sort();
    assert.deepStrictEqual(invDupIds, ["ART-001", "ART-059", "ART-084"]);
    assert.deepStrictEqual(nomDupIds, ["EMP-010", "EMP-015", "EMP-041", "EMP-053"]);
    assert(
      nomDups.every((d) => d.col === "No. empleado"),
      'Los duplicados de Nomina deben detectarse sobre la columna "No. empleado"'
    );
    console.log(
      `PASS 4: Regresión prueba2 (7 IDs repetidos: Inventario=[${invDupIds.join(", ")}], Nomina=[${nomDupIds.join(", ")}], sin borrar filas)`
    );

    // 5. Verificación directa contra prueba2_sucia.xlsx real si está presente en el entorno
    const realPrueba2Path = [
      "/home/antigravity/upload/003aa3c3-2eef-42f6-bf6c-c0dc31bbc8af/prueba2_sucia.xlsx",
      "/home/antigravity/upload/c7f265e1-05d1-465c-b8f8-8f2c192e4db4/prueba2_sucia.xlsx",
    ].find((p) => fs.existsSync(p));
    if (realPrueba2Path) {
      const realBytes = new Uint8Array(fs.readFileSync(realPrueba2Path));
      const expReal = await exportCleanWorkbookXlsx(
        "prueba2_sucia.xlsx",
        realBytes,
        {},
        { includeAuditSheet: true, includeCharts: true }
      );
      const outReal = XLSX.read(expReal.bytes, { type: "array" });
      const realInv = XLSX.utils.sheet_to_json(outReal.Sheets["Inventario_v4"], { defval: "" });
      const realNom = XLSX.utils.sheet_to_json(outReal.Sheets["Nomina_v4"], { defval: "" });
      assert.strictEqual(realInv.length, 90, "prueba2_sucia Inventario debe conservar las 90 filas");
      assert.strictEqual(realNom.length, 60, "prueba2_sucia Nomina debe conservar las 60 filas");

      const realDups = expReal.audit.findings.duplicateIds;
      assert.strictEqual(realDups.length, 7, "prueba2_sucia real debe marcar 7 IDs repetidos");
      assert.deepStrictEqual(
        realDups
          .filter((d) => d.sheet === "Inventario")
          .map((d) => d.id)
          .sort(),
        ["ART-001", "ART-059", "ART-084"]
      );
      const realNomDups = realDups.filter((d) => d.sheet === "Nomina");
      assert.deepStrictEqual(
        realNomDups.map((d) => d.id).sort(),
        ["EMP-010", "EMP-015", "EMP-041", "EMP-053"]
      );
      assert(
        realNomDups.every((d) => d.col === "No. empleado"),
        'prueba2_sucia Nomina debe usar "No. empleado" como columna ID'
      );
      const realInvSum = realInv.reduce((a, r) => a + (typeof r.Valor === "number" ? r.Valor : 0), 0);
      const realNomSum = realNom.reduce((a, r) => a + (typeof r.Neto === "number" ? r.Neto : 0), 0);
      assert.strictEqual(realInvSum, 1270295, "Valor de Inventario en prueba2_sucia debe sumar 1,270,295");
      assert.strictEqual(realNomSum, 376895, "Neto de Nomina en prueba2_sucia debe sumar 376,895");
      console.log(
        `PASS 5: prueba2_sucia.xlsx real (Inventario=90 Valor=$${realInvSum}, Nomina=60 Neto=$${realNomSum}, 7 IDs repetidos)`
      );
    }

    // 6. Regresión demoWorkbook.js
    const demo = await createDemoWorkbookBytes();
    const resDemo = await exportCleanWorkbookXlsx(demo.name, demo.bytes, {}, { includeAuditSheet: true, includeCharts: true });
    assert.strictEqual(resDemo.audit.outputs[0].rows, 120);
    assert(resDemo.audit.checksums.every((c) => c.matched === true && c.statusLabel === "CUADRA"));
    console.log("PASS 6: demoWorkbook.js (120 filas, CUADRA)");

    // 7. Bloqueo únicamente por fórmulas no soportadas
    const wbBad = new ExcelJS.Workbook();
    const wsBad = wbBad.addWorksheet("Datos");
    wsBad.addRow(["Item", "Total"]);
    wsBad.addRow(["A", { formula: 'WEBSERVICE("https://example.com")' }]);
    const bufBad = new Uint8Array(await wbBad.xlsx.writeBuffer());
    let blockedMsg = "";
    try {
      await exportCleanWorkbookXlsx("bad.xlsx", bufBad, {}, { includeAuditSheet: true, includeCharts: true });
    } catch (err) {
      blockedMsg = err.message;
    }
    assert(/Exportación bloqueada/i.test(blockedMsg) && /WEBSERVICE/.test(blockedMsg));
    console.log("PASS 7: Bloqueo por fórmula no soportada (WEBSERVICE)");

    console.log("\nALL TESTS PASSED!");
  } finally {
    await server.close();
  }
}

run().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
