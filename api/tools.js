const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");
const { runNesCode } = require("./sandbox");

const VCARD_BASE_URLS = {
  psicofarma: "https://www.psicofarma.tech/vcard/index.php?view=vcadmin&link=",
  biogentec: "https://www.biogentec.com.mx/vcard/index.php?view=vcadmin&link=",
};

let cachedCatalog = null;

function loadCatalogData() {
  if (cachedCatalog) return cachedCatalog;
  try {
    const filePath = path.join(process.cwd(), "src", "data", "catalogData.js");
    const raw = fs.readFileSync(filePath, "utf8");
    const match = raw.match(/export\s+const\s+catalogData\s*=\s*(\[[\s\S]*\])\s*;?\s*$/);
    if (!match) return [];
    // catalogData.js is a plain JS array literal with unquoted keys
    const fn = new Function(`return ${match[1]};`);
    cachedCatalog = fn();
    return Array.isArray(cachedCatalog) ? cachedCatalog : [];
  } catch (err) {
    console.error("Error loading catalogData:", err.message);
    return [];
  }
}

const TOOL_DEFINITIONS = [
  {
    name: "generate_vcard_qr",
    description:
      "Genera la URL de VCard (psicofarma o biogentec) y su código QR en formato PNG DataURL para un usuario.",
    inputSchema: {
      type: "object",
      properties: {
        username: {
          type: "string",
          description: "Nombre de usuario o identificador del enlace VCard.",
        },
        domain: {
          type: "string",
          enum: ["psicofarma", "biogentec"],
          description: "Dominio base de la VCard. Por defecto psicofarma.",
        },
        color: {
          type: "string",
          description: "Color hexadecimal del QR (ej. #000000).",
        },
      },
      required: ["username"],
    },
  },
  {
    name: "generate_access_card",
    description:
      "Genera la Tarjeta de Acceso completa (imagen con plantilla oficial, QR de doctorcercademi.com.mx, nombre del doctor y password) usando el clientId. Úsala siempre que pidan tarjeta de acceso.",
    inputSchema: {
      type: "object",
      properties: {
        clientId: {
          type: "string",
          description: "ID del cliente / médico en la plataforma.",
        },
        doctorName: {
          type: "string",
          description: "Nombre del médico a mostrar en la tarjeta.",
        },
        password: {
          type: "string",
          description: "Contraseña o clave de acceso opcional.",
        },
      },
      required: ["clientId"],
    },
  },
  {
    name: "generate_custom_qr",
    description:
      "Genera un código QR personalizado de tipo WhatsApp, Web o VCard 3.0.",
    inputSchema: {
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: ["whatsapp", "web", "vcard"],
          description: "Tipo de QR a generar.",
        },
        phone: {
          type: "string",
          description: "Teléfono (10 dígitos para WhatsApp MX o completo para VCard).",
        },
        message: {
          type: "string",
          description: "Mensaje prellenado (solo tipo whatsapp).",
        },
        url: {
          type: "string",
          description: "URL destino (solo tipo web).",
        },
        firstName: { type: "string", description: "Nombre (tipo vcard)." },
        lastName: { type: "string", description: "Apellido (tipo vcard)." },
        email: { type: "string", description: "Correo (tipo vcard)." },
        company: { type: "string", description: "Empresa (tipo vcard)." },
        title: { type: "string", description: "Puesto o especialidad (tipo vcard)." },
        color: { type: "string", description: "Color hex del QR (ej. #000000)." },
      },
      required: ["type"],
    },
  },
  {
    name: "search_cheque_catalog",
    description:
      "Busca productos y farmacias disponibles en el catálogo de cheques digitales.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Texto a buscar por nombre de producto o farmacia (ej. Benavides, Kriadex).",
        },
        limit: {
          type: "number",
          description: "Máximo de resultados a devolver (por defecto 10).",
        },
      },
    },
  },
  {
    name: "prepare_barcode_batch",
    description:
      "Valida y prepara una lista de códigos de barras CODE128 (máximo 1000 códigos).",
    inputSchema: {
      type: "object",
      properties: {
        codes: {
          type: "array",
          items: { type: "string" },
          description: "Lista de códigos alfanuméricos o numéricos para CODE128.",
        },
      },
      required: ["codes"],
    },
  },
  {
    name: "generate_vcf_file",
    description:
      "Genera un archivo de contacto .vcf (vCard 3.0) corporativo (BIOGENTEC / PSICOFARMA u otra empresa) listo para descargar.",
    inputSchema: {
      type: "object",
      properties: {
        firstName: {
          type: "string",
          description: "Nombre(s) para el campo N (ej. ALEJANDRO).",
        },
        lastName: {
          type: "string",
          description: "Apellido(s) para el campo N (ej. TORRES).",
        },
        fullName: {
          type: "string",
          description: "Nombre completo FN opcional (ej. ALEJANDRO MORALES). Si se omite se une firstName + lastName.",
        },
        org: {
          type: "string",
          description: "Empresa u organización (ej. BIOGENTEC o PSICOFARMA).",
        },
        title: {
          type: "string",
          description: "Cargo o puesto (por defecto ASESOR MEDICO).",
        },
        workPhone: {
          type: "string",
          description: "Teléfono de oficina (por defecto 5541247400).",
        },
        cellPhone: {
          type: "string",
          description: "Teléfono celular (por defecto 1).",
        },
        vcardUser: {
          type: "string",
          description: "Usuario del enlace VCard (ej. victor.sanchez) para construir la URL automáticamente.",
        },
        url: {
          type: "string",
          description: "URL completa opcional de la VCard.",
        },
        email: {
          type: "string",
          description: "Correo electrónico laboral.",
        },
        street: {
          type: "string",
          description: "Calle y número (por defecto Av. División del Norte 3377).",
        },
        colony: {
          type: "string",
          description: "Colonia (por defecto Colonia El Rosario).",
        },
        borough: {
          type: "string",
          description: "Alcaldía o municipio (por defecto Alcaldía Coyoacán).",
        },
        postalCode: {
          type: "string",
          description: "Código postal (por defecto CP 04380).",
        },
        city: {
          type: "string",
          description: "Ciudad (por defecto Ciudad de México.).",
        },
      },
      required: ["firstName"],
    },
  },
  {
    name: "run_sandbox_code",
    description:
      "Ejecuta código JavaScript o Python de forma aislada y efímera en el sandbox NesCode (OCI) para cálculos exactos, análisis o procesamiento de datos. En JavaScript escribe el cuerpo que retorna el resultado (ctx.payload trae los datos); en Python usa ctx['payload'] y return.",
    inputSchema: {
      type: "object",
      properties: {
        runtime: {
          type: "string",
          enum: ["javascript", "python"],
          description: "Lenguaje a ejecutar (javascript o python).",
        },
        code: {
          type: "string",
          description: "Código a ejecutar en el sandbox.",
        },
        payload: {
          type: "object",
          description: "Objeto JSON opcional accesible desde ctx.payload (JS) o ctx['payload'] (Python).",
        },
        timeout_ms: {
          type: "number",
          description: "Límite de tiempo en ms (500 a 8000, por defecto 3000).",
        },
      },
      required: ["code"],
    },
  },
];

function getOpenAITools() {
  return TOOL_DEFINITIONS.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    },
  }));
}

async function generateQrDataUrl(payload, color = "#000000") {
  return QRCode.toDataURL(payload, {
    width: 320,
    margin: 2,
    color: {
      dark: /^#[0-9A-Fa-f]{6}$/.test(color) ? color : "#000000",
      light: "#ffffff",
    },
  });
}

async function executeTool(name, args = {}) {
  switch (name) {
    case "generate_vcard_qr": {
      const username = String(args.username || "").trim();
      if (!username) {
        return { error: "El parámetro 'username' es requerido." };
      }
      const domain = VCARD_BASE_URLS[args.domain] ? args.domain : "psicofarma";
      const url = VCARD_BASE_URLS[domain] + encodeURIComponent(username);
      const qrDataUrl = await generateQrDataUrl(url, args.color);
      return {
        domain,
        username,
        url,
        qrDataUrl,
        artifact: {
          type: "qr",
          title: `QR VCard (${domain}) - ${username}`,
          subtitle: url,
          qrPayload: url,
          qrColor: args.color || "#000000",
          imageDataUrl: qrDataUrl,
          filename: `vcard-${domain}-${username}.png`,
        },
      };
    }

    case "generate_access_card": {
      const clientId = String(args.clientId || "").trim();
      if (!clientId) {
        return { error: "El parámetro 'clientId' es requerido." };
      }
      const url = `https://doctorcercademi.com.mx/vcard/?view=medvcard&client_id=${encodeURIComponent(clientId)}`;
      const qrDataUrl = await generateQrDataUrl(url);
      return {
        clientId,
        doctorName: args.doctorName || "",
        password: args.password || "",
        url,
        qrDataUrl,
        artifact: {
          type: "access_card",
          title: `Tarjeta de Acceso - ${args.doctorName || clientId}`,
          subtitle: url,
          imageDataUrl: qrDataUrl,
          filename: `tarjeta_acceso_${clientId}.png`,
          cardData: {
            clientId,
            url,
            doctorName: args.doctorName || "",
            password: args.password || "",
          },
        },
      };
    }

    case "generate_custom_qr": {
      const type = args.type;
      let payload = "";
      let title = "Código QR";

      if (type === "whatsapp") {
        const phone = String(args.phone || "").replace(/\D/g, "");
        if (!phone) return { error: "Falta el teléfono para QR de WhatsApp." };
        const formatted = phone.startsWith("52") ? phone : `52${phone}`;
        const msg = args.message ? `?text=${encodeURIComponent(args.message)}` : "";
        payload = `https://wa.me/${formatted}${msg}`;
        title = `QR WhatsApp (${formatted})`;
      } else if (type === "web") {
        if (!args.url) return { error: "Falta la URL para QR web." };
        payload = String(args.url).trim();
        title = `QR Web`;
      } else if (type === "vcard") {
        if (!args.firstName || !args.phone) {
          return { error: "Para VCard se requiere al menos firstName y phone." };
        }
        payload = [
          "BEGIN:VCARD",
          "VERSION:3.0",
          `N:${args.lastName || ""};${args.firstName}`,
          `FN:${args.firstName}${args.lastName ? " " + args.lastName : ""}`,
          `ORG:${args.company || ""}`,
          `TITLE:${args.title || ""}`,
          `TEL;TYPE=WORK,VOICE:${args.phone}`,
          `EMAIL:${args.email || ""}`,
          "END:VCARD",
        ].join("\n");
        title = `QR VCard 3.0 - ${args.firstName} ${args.lastName || ""}`.trim();
      } else {
        return { error: `Tipo de QR no soportado: ${type}` };
      }

      const qrDataUrl = await generateQrDataUrl(payload, args.color);
      return {
        type,
        payload,
        qrDataUrl,
        artifact: {
          type: "qr",
          title,
          subtitle: payload,
          qrPayload: payload,
          qrColor: args.color || "#000000",
          imageDataUrl: qrDataUrl,
          filename: `qr-${type}.png`,
        },
      };
    }

    case "search_cheque_catalog": {
      const catalog = loadCatalogData();
      const query = String(args.query || "").trim().toLowerCase();
      const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 50);
      const matches = query
        ? catalog.filter(
            (item) =>
              String(item.name || "").toLowerCase().includes(query) ||
              String(item.farmacia || "").toLowerCase().includes(query)
          )
        : catalog;
      return {
        totalCatalog: catalog.length,
        matchedCount: matches.length,
        items: matches.slice(0, limit),
      };
    }

    case "prepare_barcode_batch": {
      const codes = Array.isArray(args.codes)
        ? args.codes.map((c) => String(c).trim()).filter(Boolean)
        : [];
      if (codes.length === 0) {
        return { error: "Debes proporcionar al menos un código." };
      }
      if (codes.length > 1000) {
        return { error: "El límite máximo es de 1000 códigos por lote." };
      }
      return {
        format: "CODE128",
        count: codes.length,
        codesPreview: codes.slice(0, 20),
        route: "/profile",
        note: "Los archivos GIF en ZIP se generan en la vista /profile con estos códigos.",
      };
    }

    case "generate_vcf_file": {
      const fName = String(args.firstName || "").trim();
      const lName = String(args.lastName || "").trim();
      const fn =
        String(args.fullName || "").trim() ||
        [fName, lName].filter(Boolean).join(" ");
      const org = String(args.org || "BIOGENTEC").trim();
      const title = String(args.title || "ASESOR MEDICO").trim();
      const workPhone = String(args.workPhone || "5541247400").trim();
      const cellPhone = String(args.cellPhone || "1").trim();
      const email = String(args.email || "").trim();
      const street = String(args.street || "Av. División del Norte 3377").trim();
      const colony = String(args.colony || "Colonia El Rosario").trim();
      const borough = String(args.borough || "Alcaldía Coyoacán").trim();
      const postalCode = String(args.postalCode || "CP 04380").trim();
      const city = String(args.city || "Ciudad de México.").trim();

      const domainKey = org.toUpperCase().includes("BIOGENTEC")
        ? "biogentec"
        : "psicofarma";
      const vcardUser = String(args.vcardUser || "").trim();
      const finalUrl =
        String(args.url || "").trim() ||
        (vcardUser ? `${VCARD_BASE_URLS[domainKey]}${vcardUser}` : "");

      const vcfContent = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:${lName};;${fName};`,
        `FN:${fn}`,
        `ORG:${org}`,
        `TITLE:${title}`,
        `TEL;TYPE=WORK,voice;VALUE=uri:${workPhone}`,
        `TEL;TYPE=CELL,voice;VALUE=uri:${cellPhone}`,
        `URL:${finalUrl}`,
        `EMAIL;TYPE=INTERNET;TYPE=WORK:${email}`,
        `ADR;TYPE=WORK,PREF:;;${street};${colony};${borough};${postalCode};${city}`,
        "END:VCARD",
      ].join("\r\n");

      const slug = (vcardUser || fn || "contacto")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9._-]+/g, "_")
        .toLowerCase();

      return {
        fullName: fn,
        org,
        email,
        url: finalUrl,
        vcfContent,
        artifact: {
          type: "vcf",
          title: `Archivo VCF - ${fn || slug}`,
          subtitle: `${org} · ${title}`,
          vcfContent,
          filename: `${slug}.vcf`,
        },
      };
    }

    case "run_sandbox_code": {
      const runtime = args.runtime === "python" ? "python" : "javascript";
      const code = String(args.code || "");
      if (!code.trim()) {
        return { error: "El parámetro 'code' es requerido." };
      }

      try {
        const out = await runNesCode({
          runtime,
          code,
          payload: args.payload || {},
          timeout_ms: args.timeout_ms || 3000,
        });
        const duration = out?.metrics?.duration_ms;
        return {
          ...out,
          artifact: {
            type: "code_result",
            title: `NesCode (${runtime === "python" ? "Python" : "JS V8"})`,
            subtitle:
              typeof duration === "number"
                ? `${duration.toFixed(1)} ms`
                : out?.status || "done",
            runtime,
            code,
            status: out?.status || "success",
            result: out?.result ?? null,
            logs: Array.isArray(out?.logs) ? out.logs : [],
            metrics: out?.metrics || null,
            error: out?.error || null,
          },
        };
      } catch (err) {
        return {
          status: "error",
          error: err.message,
          artifact: {
            type: "code_result",
            title: `NesCode (${runtime === "python" ? "Python" : "JS V8"})`,
            subtitle: "error",
            runtime,
            code,
            status: "error",
            result: null,
            logs: [],
            metrics: null,
            error: err.message,
          },
        };
      }
    }

    default:
      return { error: `Herramienta desconocida: ${name}` };
  }
}

module.exports = {
  TOOL_DEFINITIONS,
  getOpenAITools,
  executeTool,
};
