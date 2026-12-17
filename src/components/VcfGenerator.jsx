import React, { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import JSZip from "jszip";
import {
  Contact,
  Download,
  Copy,
  Check,
  RotateCcw,
  FileSpreadsheet,
  Upload,
  Building2,
} from "lucide-react";

const DEFAULT_ADDRESS = {
  street: "Av. División del Norte 3377",
  colony: "Colonia El Rosario",
  borough: "Alcaldía Coyoacán",
  postalCode: "CP 04380",
  city: "Ciudad de México.",
};

const VCARD_DOMAINS = {
  BIOGENTEC: "https://www.biogentec.com.mx/vcard/index.php?view=vcadmin&link=",
  PSICOFARMA: "https://www.psicofarma.tech/vcard/index.php?view=vcadmin&link=",
};

export function buildVcfString({
  firstName = "",
  lastName = "",
  fullName = "",
  org = "BIOGENTEC",
  title = "ASESOR MEDICO",
  workPhone = "5541247400",
  cellPhone = "1",
  url = "",
  vcardUser = "",
  email = "",
  street = DEFAULT_ADDRESS.street,
  colony = DEFAULT_ADDRESS.colony,
  borough = DEFAULT_ADDRESS.borough,
  postalCode = DEFAULT_ADDRESS.postalCode,
  city = DEFAULT_ADDRESS.city,
}) {
  const fName = String(firstName || "").trim();
  const lName = String(lastName || "").trim();
  const computedFn =
    String(fullName || "").trim() || [fName, lName].filter(Boolean).join(" ");
  const cleanOrg = String(org || "").trim();
  const orgKey = cleanOrg.toUpperCase().includes("BIOGENTEC")
    ? "BIOGENTEC"
    : "PSICOFARMA";

  const finalUrl =
    String(url || "").trim() ||
    (String(vcardUser || "").trim()
      ? `${VCARD_DOMAINS[orgKey]}${String(vcardUser).trim()}`
      : "");

  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${lName};;${fName};`,
    `FN:${computedFn}`,
    `ORG:${cleanOrg}`,
    `TITLE:${String(title || "").trim()}`,
    `TEL;TYPE=WORK,voice;VALUE=uri:${String(workPhone || "").trim()}`,
    `TEL;TYPE=CELL,voice;VALUE=uri:${String(cellPhone || "").trim()}`,
    `URL:${finalUrl}`,
    `EMAIL;TYPE=INTERNET;TYPE=WORK:${String(email || "").trim()}`,
    `ADR;TYPE=WORK,PREF:;;${String(street || "").trim()};${String(
      colony || ""
    ).trim()};${String(borough || "").trim()};${String(
      postalCode || ""
    ).trim()};${String(city || "").trim()}`,
    "END:VCARD",
  ];

  return lines.join("\r\n");
}

function slugifyFileName(str) {
  const clean = String(str || "contacto")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  return clean || "contacto";
}

const INITIAL_FORM = {
  firstName: "",
  lastName: "",
  fullName: "",
  org: "BIOGENTEC",
  title: "ASESOR MEDICO",
  workPhone: "5541247400",
  cellPhone: "1",
  vcardUser: "",
  url: "",
  email: "",
  ...DEFAULT_ADDRESS,
};

const VcfGenerator = () => {
  const [mode, setMode] = useState("single"); // 'single' | 'batch'
  const [form, setForm] = useState(INITIAL_FORM);
  const [customFileName, setCustomFileName] = useState("");
  const [copied, setCopied] = useState(false);

  // Batch state
  const [batchRows, setBatchRows] = useState([]);
  const [batchSourceName, setBatchSourceName] = useState("");
  const [batchError, setBatchError] = useState("");

  const vcfContent = useMemo(() => buildVcfString(form), [form]);

  const suggestedName = useMemo(() => {
    if (customFileName.trim()) {
      return customFileName.trim().replace(/\.vcf$/i, "");
    }
    if (form.vcardUser.trim()) return slugifyFileName(form.vcardUser);
    const full =
      form.fullName.trim() ||
      [form.firstName, form.lastName].filter(Boolean).join("_");
    return slugifyFileName(full || "contacto");
  }, [customFileName, form]);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSelectOrg = (orgName) => {
    setForm((prev) => {
      const next = { ...prev, org: orgName };
      if (prev.vcardUser.trim()) {
        next.url = `${VCARD_DOMAINS[orgName]}${prev.vcardUser.trim()}`;
      }
      return next;
    });
  };

  const handleVcardUserChange = (val) => {
    setForm((prev) => {
      const orgKey = prev.org.toUpperCase().includes("BIOGENTEC")
        ? "BIOGENTEC"
        : "PSICOFARMA";
      const trimmed = val.trim();
      return {
        ...prev,
        vcardUser: val,
        url: trimmed ? `${VCARD_DOMAINS[orgKey]}${trimmed}` : "",
      };
    });
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(vcfContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([vcfContent], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${suggestedName}.vcf`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadExample = () => {
    setForm({
      firstName: "ALEJANDRO",
      lastName: "TORRES",
      fullName: "ALEJANDRO MORALES",
      org: "BIOGENTEC",
      title: "ASESOR MEDICO",
      workPhone: "5541247400",
      cellPhone: "1",
      vcardUser: "victor.sanchez",
      url: "https://www.biogentec.com.mx/vcard/index.php?view=vcadmin&link=victor.sanchez",
      email: "alejandro.torres@psicofarma.com.mx",
      ...DEFAULT_ADDRESS,
    });
  };

  const handleReset = () => {
    setForm(INITIAL_FORM);
    setCustomFileName("");
  };

  const handleBatchFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBatchError("");
    setBatchSourceName(file.name);

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
      if (!rows.length) {
        setBatchError("El archivo no contiene filas.");
        setBatchRows([]);
        return;
      }

      const normalized = rows.map((r, idx) => {
        const get = (...keys) => {
          for (const k of Object.keys(r)) {
            const norm = k.trim().toLowerCase();
            if (keys.includes(norm)) return String(r[k] ?? "").trim();
          }
          return "";
        };

        const firstName = get("nombre", "firstname", "first_name", "nombres");
        const lastName = get("apellido", "apellidos", "lastname", "last_name");
        const fullName = get("fn", "nombre_completo", "fullname", "full_name");
        const org = get("org", "empresa", "compania") || "BIOGENTEC";
        const title = get("title", "puesto", "cargo") || "ASESOR MEDICO";
        const workPhone =
          get("tel_trabajo", "workphone", "telefono_oficina", "tel") ||
          "5541247400";
        const cellPhone =
          get("celular", "cellphone", "movil", "tel_cel") || "1";
        const vcardUser = get("usuario", "vcard_user", "link_user", "username");
        const url = get("url", "link", "vcard_url");
        const email = get("email", "correo", "mail");
        const street = get("calle", "street") || DEFAULT_ADDRESS.street;
        const colony = get("colonia", "colony") || DEFAULT_ADDRESS.colony;
        const borough =
          get("alcaldia", "municipio", "borough") || DEFAULT_ADDRESS.borough;
        const postalCode =
          get("cp", "codigo_postal", "postalcode") ||
          DEFAULT_ADDRESS.postalCode;
        const city = get("ciudad", "city") || DEFAULT_ADDRESS.city;

        const vcf = buildVcfString({
          firstName,
          lastName,
          fullName,
          org,
          title,
          workPhone,
          cellPhone,
          vcardUser,
          url,
          email,
          street,
          colony,
          borough,
          postalCode,
          city,
        });

        const baseName = slugifyFileName(
          vcardUser || fullName || `${firstName}_${lastName}` || `contacto_${idx + 1}`
        );

        return {
          fileName: `${baseName}.vcf`,
          displayName:
            fullName || [firstName, lastName].filter(Boolean).join(" ") || baseName,
          org,
          email,
          vcf,
        };
      });

      setBatchRows(normalized);
    } catch (err) {
      setBatchError(`No se pudo leer el archivo: ${err.message}`);
      setBatchRows([]);
    }
  };

  const handleDownloadZip = async () => {
    if (!batchRows.length) return;
    const zip = new JSZip();
    const used = new Map();
    batchRows.forEach((item) => {
      const count = used.get(item.fileName) || 0;
      used.set(item.fileName, count + 1);
      const finalName =
        count === 0
          ? item.fileName
          : item.fileName.replace(/\.vcf$/i, `_${count + 1}.vcf`);
      zip.file(finalName, item.vcf);
    });

    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "contactos_vcf.zip";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-7xl mx-auto text-[#F4F4F5] space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#232326] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center text-blue-400">
            <Contact className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F4F4F5]">
              Generador VCF
            </h1>
            <p className="text-xs md:text-sm text-[#A1A1AA]">
              Crea archivos de contacto vCard 3.0 (.vcf) individuales o por lote
            </p>
          </div>
        </div>

        <div className="inline-flex bg-[#141416] border border-[#232326] rounded-xl p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              mode === "single"
                ? "bg-[#27272A] text-white"
                : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            Individual
          </button>
          <button
            type="button"
            onClick={() => setMode("batch")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              mode === "batch"
                ? "bg-[#27272A] text-white"
                : "text-[#A1A1AA] hover:text-white"
            }`}
          >
            Lote CSV / Excel
          </button>
        </div>
      </div>

      {mode === "single" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Formulario */}
          <div className="lg:col-span-7 bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Datos del contacto
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadExample}
                  className="text-xs px-2.5 py-1 rounded-lg bg-[#141416] border border-[#2E2E32] text-[#E4E4E7] hover:bg-[#232326] transition-colors"
                >
                  Cargar ejemplo
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-[#141416] border border-[#2E2E32] text-[#A1A1AA] hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Limpiar
                </button>
              </div>
            </div>

            {/* Empresa */}
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1.5">
                Empresa (ORG)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {["BIOGENTEC", "PSICOFARMA"].map((company) => {
                  const active = form.org.toUpperCase() === company;
                  return (
                    <button
                      key={company}
                      type="button"
                      onClick={() => handleSelectOrg(company)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? "bg-[#27272A] border-blue-500 text-white"
                          : "bg-[#141416] border-[#2E2E32] text-[#A1A1AA] hover:text-white"
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      {company}
                    </button>
                  );
                })}
                <input
                  type="text"
                  value={form.org}
                  onChange={(e) => updateField("org", e.target.value)}
                  placeholder="Otra empresa..."
                  className="col-span-2 sm:col-span-1 px-3 py-2 text-xs rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
            </div>

            {/* Nombres */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  Nombre (N)
                </label>
                <input
                  type="text"
                  value={form.firstName}
                  onChange={(e) => updateField("firstName", e.target.value)}
                  placeholder="ALEJANDRO"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  Apellido (N)
                </label>
                <input
                  type="text"
                  value={form.lastName}
                  onChange={(e) => updateField("lastName", e.target.value)}
                  placeholder="TORRES"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  Nombre completo (FN opcional)
                </label>
                <input
                  type="text"
                  value={form.fullName}
                  onChange={(e) => updateField("fullName", e.target.value)}
                  placeholder={
                    [form.firstName, form.lastName].filter(Boolean).join(" ") ||
                    "ALEJANDRO MORALES"
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
            </div>

            {/* Puesto y Correo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  Puesto (TITLE)
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => updateField("title", e.target.value)}
                  placeholder="ASESOR MEDICO"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  Correo (EMAIL WORK)
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  placeholder="alejandro.torres@psicofarma.com.mx"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
            </div>

            {/* Teléfonos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  Teléfono trabajo (TEL WORK)
                </label>
                <input
                  type="text"
                  value={form.workPhone}
                  onChange={(e) => updateField("workPhone", e.target.value)}
                  placeholder="5541247400"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  Celular (TEL CELL)
                </label>
                <input
                  type="text"
                  value={form.cellPhone}
                  onChange={(e) => updateField("cellPhone", e.target.value)}
                  placeholder="1"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
            </div>

            {/* Usuario VCard / URL */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  Usuario link VCard
                </label>
                <input
                  type="text"
                  value={form.vcardUser}
                  onChange={(e) => handleVcardUserChange(e.target.value)}
                  placeholder="victor.sanchez"
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#A1A1AA] mb-1">
                  URL completa
                </label>
                <input
                  type="text"
                  value={form.url}
                  onChange={(e) => updateField("url", e.target.value)}
                  placeholder="https://www.biogentec.com.mx/vcard/index.php?view=vcadmin&link=..."
                  className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
              </div>
            </div>

            {/* Dirección */}
            <div className="pt-2 border-t border-[#2E2E32] space-y-3">
              <span className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Dirección (ADR WORK,PREF)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#71717A] mb-1">
                    Calle y número
                  </label>
                  <input
                    type="text"
                    value={form.street}
                    onChange={(e) => updateField("street", e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] focus:outline-none focus:border-[#3F3F46]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#71717A] mb-1">
                    Colonia
                  </label>
                  <input
                    type="text"
                    value={form.colony}
                    onChange={(e) => updateField("colony", e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] focus:outline-none focus:border-[#3F3F46]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#71717A] mb-1">
                    Alcaldía / Municipio
                  </label>
                  <input
                    type="text"
                    value={form.borough}
                    onChange={(e) => updateField("borough", e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] focus:outline-none focus:border-[#3F3F46]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#71717A] mb-1">
                    Código Postal
                  </label>
                  <input
                    type="text"
                    value={form.postalCode}
                    onChange={(e) => updateField("postalCode", e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] focus:outline-none focus:border-[#3F3F46]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#71717A] mb-1">
                    Ciudad
                  </label>
                  <input
                    type="text"
                    value={form.city}
                    onChange={(e) => updateField("city", e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] focus:outline-none focus:border-[#3F3F46]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Vista previa .vcf y Descarga */}
          <div className="lg:col-span-5 bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Vista previa (.vcf)
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 px-2.5 py-1 rounded-lg bg-[#141416] border border-[#2E2E32]"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copied ? "Copiado" : "Copiar"}
              </button>
            </div>

            <pre className="bg-[#121214] border border-[#232326] rounded-xl p-4 text-xs font-mono text-[#E4E4E7] overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
              {vcfContent}
            </pre>

            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">
                Nombre del archivo (.vcf)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customFileName}
                  onChange={(e) => setCustomFileName(e.target.value)}
                  placeholder={suggestedName}
                  className="flex-1 px-3 py-2 text-sm rounded-lg bg-[#141416] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                />
                <span className="text-xs font-mono text-[#71717A]">.vcf</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadSingle}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Descargar {suggestedName}.vcf</span>
            </button>
          </div>
        </div>
      ) : (
        /* Modo Lote CSV / Excel */
        <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#F4F4F5]">
                Generación masiva de archivos .vcf
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Sube un CSV o Excel con columnas como:{" "}
                <code className="text-[#E4E4E7]">
                  nombre, apellido, fn, empresa, puesto, tel_trabajo, celular,
                  usuario, url, email
                </code>
                .
              </p>
            </div>

            <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors self-start">
              <Upload className="w-4 h-4" />
              <span>Subir CSV / XLSX</span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleBatchFile}
                className="hidden"
              />
            </label>
          </div>

          {batchError && (
            <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
              {batchError}
            </div>
          )}

          {batchRows.length > 0 ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#141416] border border-[#2E2E32] rounded-lg px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-[#E4E4E7]">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  <span>
                    <strong>{batchRows.length}</strong> contactos listos desde{" "}
                    <span className="text-[#A1A1AA]">{batchSourceName}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadZip}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar ZIP (.vcf)
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto border border-[#2E2E32] rounded-lg divide-y divide-[#232326] bg-[#141416]">
                {batchRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#F4F4F5] truncate">
                        {row.displayName}
                      </div>
                      <div className="text-[#71717A] truncate">
                        {row.org} {row.email ? `· ${row.email}` : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([row.vcf], {
                          type: "text/vcard;charset=utf-8",
                        });
                        const u = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = u;
                        a.download = row.fileName;
                        a.click();
                        URL.revokeObjectURL(u);
                      }}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1C1C1F] border border-[#2E2E32] text-[#E4E4E7] hover:bg-[#27272A]"
                    >
                      <Download className="w-3 h-3" />
                      {row.fileName}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-[#141416] border border-dashed border-[#2E2E32] rounded-xl py-12 text-center text-xs text-[#71717A]">
              Aún no has cargado ningún archivo CSV o Excel.
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default VcfGenerator;
