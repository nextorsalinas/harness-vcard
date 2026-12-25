/**
 * Utilidades de auditoría criptográfica (SHA-256) y recetas determinísticas
 * locales (.recipe.json) para Build Report.
 */

export async function computeSha256Hex(uint8) {
  if (!uint8 || uint8.length === 0) return "";
  const bytes = uint8 instanceof Uint8Array ? uint8 : new Uint8Array(uint8);

  if (typeof globalThis.crypto?.subtle?.digest === "function") {
    const hashBuf = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  // Fallback seguro si no hay WebCrypto (ej. entornos sin HTTPS)
  let h1 = 0xdeadbeef ^ bytes.length;
  let h2 = 0x41c6ce57 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `local_${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

export async function buildInputFingerprints(effectiveFiles) {
  const list = [];
  for (const f of effectiveFiles || []) {
    const sha256 = await computeSha256Hex(f.bytes);
    list.push({
      fileName: f.name,
      sizeBytes: f.bytes?.length || f.size || 0,
      sha256,
      isAnonymized: Boolean(f.isAnonymized),
      sheets: (f.schema?.sheets || []).map((s) => ({
        sheetName: s.sheetName,
        rows: s.profile?.totalRows ?? s.totalRowsReal ?? 0,
        columns: s.columns || [],
      })),
    });
  }
  return list;
}

export function buildRecipePayload({
  name,
  prompt,
  plan,
  code,
  effectiveFiles,
  sheetConfigs,
  options,
}) {
  return {
    format: "arqueo-excel-recipe-v1",
    name: (name || plan?.filename || "receta_reporte").replace(/\.xlsx$/i, ""),
    createdAt: new Date().toISOString(),
    prompt: prompt || "",
    plan: plan || null,
    code: code || "",
    expectedInputs: (effectiveFiles || []).map((f) => ({
      fileName: f.name,
      sheets: (f.schema?.sheets || []).map((s) => ({
        sheetName: s.sheetName,
        columns: s.columns || [],
      })),
    })),
    sheetConfigs: sheetConfigs || {},
    options: options || {},
  };
}

export function parseRecipeOrPlanJson(text) {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Formato JSON inválido.");
  }
  if (
    (parsed.format === "arqueo-excel-recipe-v1" || parsed.format === "arnes-excel-recipe-v1") &&
    typeof parsed.code === "string" &&
    parsed.code.trim()
  ) {
    return {
      kind: "recipe",
      recipe: {
        ...parsed,
        expectedInputs: Array.isArray(parsed.expectedInputs) ? parsed.expectedInputs : [],
        sheetConfigs: parsed.sheetConfigs || {},
        options: parsed.options || {},
      },
    };
  }
  if (parsed.plan || parsed.prompt) {
    return {
      kind: "plan",
      prompt: parsed.prompt || "",
      plan: parsed.plan || null,
    };
  }
  throw new Error("El archivo JSON no corresponde a una receta ni a un plan de Arqueo.");
}

/**
 * Asocia automáticamente cada archivo esperado por la receta con un archivo cargado actualmente
 * (priorizando nombre exacto, luego mayor coincidencia de columnas, y si es 1 a 1 el único cargado).
 */
export function autoMatchRecipeFiles(expectedInputs = [], effectiveFiles = []) {
  const mapping = {};
  if (!expectedInputs.length || !effectiveFiles.length) return mapping;

  if (expectedInputs.length === 1 && effectiveFiles.length === 1) {
    mapping[expectedInputs[0].fileName] = effectiveFiles[0].name;
    return mapping;
  }

  const used = new Set();
  for (const exp of expectedInputs) {
    const exact = effectiveFiles.find((f) => f.name === exp.fileName && !used.has(f.name));
    if (exact) {
      mapping[exp.fileName] = exact.name;
      used.add(exact.name);
      continue;
    }

    const expCols = new Set(
      (exp.sheets || []).flatMap((s) => (s.columns || []).map((c) => String(c).toLowerCase()))
    );
    let bestFile = null;
    let bestScore = -1;
    for (const f of effectiveFiles) {
      if (used.has(f.name)) continue;
      const fCols = new Set(
        (f.schema?.sheets || []).flatMap((s) => (s.columns || []).map((c) => String(c).toLowerCase()))
      );
      let overlap = 0;
      for (const c of expCols) {
        if (fCols.has(c)) overlap += 1;
      }
      if (overlap > bestScore) {
        bestScore = overlap;
        bestFile = f;
      }
    }
    if (bestFile) {
      mapping[exp.fileName] = bestFile.name;
      used.add(bestFile.name);
    }
  }
  return mapping;
}

/**
 * Valida si las columnas esperadas por la receta están presentes en los archivos asignados.
 */
export function validateRecipeMapping(expectedInputs = [], effectiveFiles = [], fileMapping = {}) {
  const byName = new Map((effectiveFiles || []).map((f) => [f.name, f]));
  const missingFiles = [];
  const missingColumns = [];

  for (const exp of expectedInputs) {
    const assignedName = fileMapping[exp.fileName];
    const actual = assignedName ? byName.get(assignedName) : null;
    if (!actual) {
      missingFiles.push(exp.fileName);
      continue;
    }
    const actualCols = new Set(
      (actual.schema?.sheets || []).flatMap((s) => s.columns || [])
    );
    const expCols = (exp.sheets || []).flatMap((s) => s.columns || []);
    const missing = expCols.filter((c) => !actualCols.has(c));
    if (missing.length > 0) {
      missingColumns.push({ expectedFile: exp.fileName, assignedFile: assignedName, missing });
    }
  }

  return {
    ready: missingFiles.length === 0,
    missingFiles,
    missingColumns,
  };
}
