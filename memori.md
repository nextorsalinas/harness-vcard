# Memoria del Proyecto — Arnes (`harness-vcard`)

Documento de continuidad para retomar el desarrollo exactamente donde quedó la sesión anterior.

---

## 0. LEER PRIMERO — Estado al 25/12/2026 y cómo continuar (Antigravity u otro agente)

**Dónde quedamos:** todo lo trabajado está en `main`, commiteado y respaldado en GitHub (`nextorsalinas/harness-vcard`, hasta `31024e0`); producción en https://arnes-two.vercel.app (verificar despliegue automático o desplegar a Vercel tras los commits de Arqueo). Detalle de cada módulo en las secciones 4a–4i.

**Reglas que no se rompen**
- Todo a **$0/mes** (planes gratuitos). No proponer servicios de pago sin preguntar.
- **Nunca** escribir, imprimir ni commitear secretos (`.env*`, `deepssek.txt`, tokens, contraseñas de Vercel/Superset/n8n). Pedir al usuario que los ponga en Vercel (Settings → Environment Variables).
- Roles de acceso: `admin` / `creator` / `user` (ver 4f). `creator` solo ve QR, Notebook, Video Studio, Reportes Excel y Primas; el agente RuBi Cheques es solo `admin`.
- En `/reportes-excel` (**Arqueo**): **NO agregar vista demo ni badge de versión** en el encabezado; conservar el panel original de Arnes y solo traer las funcionalidades del motor de Arqueo.
- Windows + PowerShell 5.1: encadenar con `;`. `npx` no funciona en este equipo: usar `node node_modules\vite\bin\vite.js build` para compilar y `npm test` para la suite de Arqueo. No hay eslint.
- Despliegue: copia limpia del HEAD en `C:\Users\nsalinas\scratch\arnes-deploy-notebook` y `vercel --prod --yes` (ver 4h).
- Archivos sin seguimiento a propósito (no commitear): `Captura de pantalla 2026-12-11 164405.png`, `arneslogo.jpeg`, `isotipo.jpeg`.
- No iniciar servidores locales sin que el usuario lo pida; detener los que se inicien.

**Pendientes, por prioridad**
1. **Arqueo (`/reportes-excel`, antes Build Report) — hoja de ruta hacia producto comercial seguro y auditable (ver 4i):**
   - **Fases 1, 2, 3 y motor Arqueo v4.3 portados y verificados** (`npm test` 7/7 OK, `npm run build` OK): evaluador local de fórmulas (`VLOOKUP`/`IF`/`$` entre hojas), detección multi-tabla en una misma hoja, conversión de montos en texto + `Monto MXN` con `C2`, gráficas por hoja según rol de columna, cuadre por rango real de totales parciales, cuarentena de filas inválidas/`#N/A`, detección de IDs repetidos (incl. `"No. empleado"` sin marcar `Concepto`/`Categoría` en Gastos) y panel original sin vista demo.
   - Pendiente inmediato: probar `/reportes-excel` en producción (`https://arnes-two.vercel.app`) y continuar la **Fase 4** en el repositorio independiente `nextorsalinas/arqueo` (auth, planes y lanzamiento).
2. Seguridad: rotar la clave de DeepSeek pegada en el chat y la de `deepssek.txt`; quitar `NODE_TLS_REJECT_UNAUTHORIZED=0` del equipo; despublicar el flujo n8n "Incidencias OTC" (webhook público, ya reemplazado por `/primas`).
3. Verificar en vivo: guion con IA de Video Studio (usa `DEEPSEEK_API_KEY` de Vercel), PDF/PowerPoint del agente RuBi Cheques, gráficos matplotlib del Notebook, cifras de Superset vs Dashboard 3.
4. Decisión abierta: HyperFrames como servidor de renderizado para videos largos (ver 4b; falta definir hosting sin costo). Oracle: el usuario evalúa activar su plan; la VM `163.192.152.225` estaba caída y `api/sandbox.js` (NesCode) depende de ella.
5. Mejoras posibles de Primas Dominicales: formato condicional no se lee (solo relleno de celda); si algún archivo cambia la estructura (meses en fila 2, días en filas 3-4, datos desde la fila 5) hay que ajustar `src/utils/primasDominicales.js`.

**Cómo retomar:** leer esta sección y la 4a–4i; `git log --oneline -15`; correr `npm test` y compilar antes y después de cada cambio; actualizar este archivo al terminar y hacer commit.

---

## 1. Información General del Entorno y Despliegue
- **Workspace:** `c:\Users\nsalinas\Documents\nuevos\plantilla\cheques-digitales`
- **Repositorio GitHub:** `nextorsalinas/harness-vcard` (rama `main`, actualizado hasta `31024e0`)
  - *Nota:* en local Windows `git push origin main` puede requerir terminal interactiva del usuario; para desplegar directo se usa `vercel --prod --yes`.
- **Producción Vercel:** `https://arnes-two.vercel.app`
  - Proyecto Vercel: `arnes` (`prj_3e1w18sZ5IXPSI990aVgJCKHKm4T`)
  - Último deploy registrado: `dpl_84fXwa33EZ2Je4dzgyr7YsjVNwvD` (`READY`)
- **Pruebas automatizadas:** `npm test` (`tests/multiTableAndLookups.test.cjs`, 7 casos para motor Excel/Arqueo).
- **Shell del entorno:** Windows PowerShell 5.1 (usar `;` en lugar de `&&`).
- **Restricción clave del usuario:** Mantener todo en **capa gratuita (\$0/mes)**.
- **Autenticación:** Toda ruta de UI (excepto `/embed/:agentId`) y toda API bajo `/api/*` está protegida con `ARNES_ACCESS_PASSWORD` en `api/_auth.js` (`verifyAuth(req)`) y `api/auth.js`.
- **Estilo visual:** Modo oscuro unificado (`#121214`, `#141416`, bordes `#232326`, `#27272A`). Navegación principal en rail lateral izquierdo (`src/components/Inicio.jsx`) y rutas en `src/App.jsx`.

---

## 2. Estado Actual de los Módulos

### Completado recientemente: Python Notebook (`/notebook`)
- **Motor:** Migrado de NesCode OCI a **Pyodide `v0.26.4` (WebAssembly en el navegador)** en `src/utils/pyodideEngine.js`.
- **Capacidades:** Corre Python 3, librería estándar, `pandas` y `numpy` (cargados automáticamente vía `loadPackagesFromImports`) sin límite de 4.5 MB de Vercel.
- **UI y almacenamiento:** `src/components/PythonNotebook.jsx` + `src/utils/notebookStorage.js` (`IndexedDB` para persistir datasets y análisis al recargar).
- **Copiloto IA (`nextor-analitics`):** `api/notebook-ai.js` usando `DEEPSEEK_API_KEY` (ya configurada en Vercel). Soporta librería estándar y `pandas`/`numpy`, más `exportar_csv()` y `exportar_json()`.

### Estado de Oracle Cloud (OCI) / NesCode
- La VM `nescode-sandbox-engine` (`163.192.152.225`) en OCI está `STOPPED` y bloqueada por Oracle (`409 IncorrectState: disabled`) al haber terminado el periodo de prueba y requerir tarjeta de crédito.
- `/notebook` **ya no depende de NesCode**. Solo `api/sandbox.js` y la herramienta `ejecutar_python` en `api/chat.js` siguen apuntando a NesCode.

---

## 3. Tarea En Curso: Nueva Herramienta "Video Studio" (Generador de Videos)

El usuario pidió evaluar el proyecto de referencia en `C:\Users\nsalinas\Downloads\rh` (HyperFrames + Edge TTS) y crear una herramienta equivalente dentro de Arnes, **pero genérica y configurable** (no fija al tutorial de RH).

### Qué se observó en `C:\Users\nsalinas\Downloads\rh`
- Entradas: capturas (`imagenes/1.png`..`12.png`), guion (`locucion.txt`), música (`HR Tutorial Background Vibe.mp3`).
- Voz y tiempos: Edge TTS (`es-MX-JorgeNeural` / `es-MX-DaliaNeural`) con archivo `proyecto-hyperframes/audio_segments/segments.json` que guarda timestamps por palabra.
- Composición (`proyecto-hyperframes/comp/index.html`): animación tipo Ken Burns, badge superior por bloque, subtítulos sincronizados al pie, música de fondo y pantalla final en negro con título ("Gracias").

### Requerimientos confirmados por el usuario para Arnes
1. **Carga de referencias:** Subir imágenes/capturas por diapositiva (arrastrar, agregar, eliminar, reordenar) y música de fondo opcional.
2. **Guion:** Texto narrativo por cada diapositiva (editable manualmente y con botón opcional para redactar/mejorar con DeepSeek usando `DEEPSEEK_API_KEY`).
3. **Generación de voz:**
   - Generar voz en el servidor con Edge TTS (ej. voces `es-MX-JorgeNeural` y `es-MX-DaliaNeural`) devolviendo MP3 + marcas de tiempo por palabra/frase para sincronizar duración de diapositiva y subtítulos.
   - Permitir fallback: subir un archivo de audio propio (`.mp3`) por si Edge TTS llegara a fallar o el usuario prefiere voz grabada.
4. **Múltiples estilos visuales y formatos:**
   - **Formatos:**
     - **Horizontal** (ej. `1920x1080` 16:9, y opcional `1350x950`).
     - **Vertical** (ej. `1080x1920` 9:16 para Reels / TikTok / Shorts).
   - **Estilos visuales seleccionables:** (ej. *Tech Oscuro*, *Corporativo Limpio*, *Dinámico / Social*), ajustando tipografía, colores de acento, estilo de subtítulos, badges/lower-thirds y transiciones.
5. **Vista previa y exportación en navegador (\$0/mes):**
   - Reproductor en vivo en la misma vista con la animación, subtítulos sincronizados, audio de voz + música de fondo y cierre final.
   - Exportación directa a video desde el navegador (`canvas` + `AudioContext` + `MediaRecorder` en MP4 cuando el navegador lo soporte o WebM).
   - Persistencia local en `IndexedDB` (mismo patrón que `src/utils/notebookStorage.js`).

---

## 4a. Avance de la sesión del 18/12/2026 (Video Studio implementado, desplegado el 21/12/2026)

Hecho y verificado con `npm run build` (código 0):
- `msedge-tts@2.1.1` instalado con `--ignore-scripts` (su script `npx only-allow pnpm` falla porque **`npx` está roto en esta máquina**: `Cannot find module ...npx-cli.js`; tampoco hay `eslint` en `node_modules`).
- `api/tts.js`: POST `{text, voice, rate}` → `{audioBase64, mime, durationMs, words[], sentences[]}`. Protegido con `verifyAuth`, voces en lista blanca, escape XML, máx. 3000 caracteres. Probado localmente en Node (MP3 + tiempos por palabra correctos).
- `api/video-script.js`: DeepSeek, POST `{topic, slideCount, existing[]}` → `{slides[]}`. **No probado** con la API real.
- `src/utils/videoStorage.js` (IndexedDB), `src/utils/videoRenderer.js` (formatos, 3 estilos, línea de tiempo, `drawFrame`, `pickRecorderMime`), `src/components/VideoStudio.jsx`.
- Ruta `/video` en `src/App.jsx` e ícono `Video` en `RAIL_ITEMS` de `Inicio.jsx`.

Pendiente:
- **Probar en navegador** (`/video`): reproducción, sincronía de subtítulos y exportación MP4/WebM; nada de la UI se ha ejecutado aún.
- **Probar `/api/tts` en Vercel**: Edge TTS funciona desde esta PC, pero no está confirmado desde IPs de Vercel.
- Commit (solo archivos nuevos/modificados de Video Studio, sin `deepssek.txt`, imágenes sueltas ni `memori.md`) y `vercel --prod --yes`.

---

## 4c. Notebook: nextor-analitics v2 (18/12/2026, desplegado el 21/12/2026)
- Panel = solo **análisis** de los datos cargados (modo `analyze` en `api/notebook-ai.js`; se quitaron las sugerencias) + **chat**.
- Modo `chat`: recibe historial, esquemas y las celdas (id, código, salida, error). Devuelve `{reply, code, cellId}`; `cellId` solo si existe en el notebook. Con `cellId` corrige esa celda; sin él crea una nueva.
- UI: botón ✨ en cada celda de código ("Mejorar" / "Corregir error", este último se envía solo); chip "Trabajando en la celda [n]"; botones Aplicar y ejecutar / Solo aplicar.
- Verificado: build OK y backend con DeepSeek simulado. **No probado con DeepSeek real** (falta `DEEPSEEK_API_KEY` en local).

---

## 4d. Migración del agente "RuBi Cheques" de Neolchat (LibreChat) a Arnes (21/12/2026, desplegado el 21/12/2026)
- Neolchat (`www.extenciones.psicofarma.tech/neolchat`) está fuera de línea; Superset (`bi.psicofarma.tech`) sigue activo. Origen: `Documents\Proyectos\librechat-deploy` (`dump_backup\agents.json`, `mcp\superset-mcp`).
- Solo se migró RuBi Cheques. NesCode (3 herramientas), ML, Jev y Marimo NO se migraron.
- Archivos nuevos: `api/_agents.js` (registro), `api/_rubi-cheques-prompt.js` (instrucciones, adaptadas: sin enlaces de descarga), `api/_agent-tools.js` (11 herramientas), `api/_superset.js` (cliente + guardrail Vacante/Incapacidad), `api/_reports.js` (xlsx/pdf/pptx con exceljs, pdf-lib, pptxgenjs).
- Acceso: sesión con rol. `ARNES_ADMIN_PASSWORD` da rol `admin` (único que ve y puede usar el agente); la contraseña normal (`ARNES_ACCESS_PASSWORD`) da rol `user`. `/api/auth` GET devuelve `role` y `agents`. Sin `ARNES_ADMIN_PASSWORD` el agente queda deshabilitado.
- Variables de entorno necesarias en Vercel: `ARNES_ADMIN_PASSWORD`, `SUPERSET_USERNAME`, `SUPERSET_PASSWORD` (idealmente un usuario de solo lectura), opcional `SUPERSET_URL` (por defecto bi.psicofarma.tech).
- UI: `AiHarness.jsx` con selector de agente y botón de descarga de archivos (los archivos no se guardan al recargar). `vercel.json`: `maxDuration` 60 s para `api/chat.js`.
- Verificado: build OK y prueba E2E con Superset y DeepSeek simulados (roles, guardrail, Excel, el archivo no entra al contexto del modelo). **No probado con Superset ni DeepSeek reales.**
- Ojo: las instrucciones del agente traen cifras de benchmark fijas (noviembre 2026) que pueden estar desactualizadas.

---

## 4e. Video Studio rediseñado: lista de clips (21/12/2026, desplegado el 21/12/2026)
- `VideoStudio.jsx` reescrito: lista de clips (imágenes y videos) con nombre, tipo, duración, diálogo por clip, reordenar arrastrando (o con flechas), voz IA / audio propio por clip.
- Videos se reproducen sin audio original (solo voz y música); si la voz dura más que el video, se congela el último cuadro. Imágenes: duración automática o manual.
- `videoRenderer.js`: `buildTimeline` con `kind`, `mediaDurationS`, `manualDurationS`; sin Ken Burns en videos.
- "Exportar video" = exportación rápida en navegador (MediaRecorder). HyperFrames sigue pendiente (4b).
- Lista de clips compacta (nombre, tipo, duración); acepta imagen, video y audio. Diálogo/voz/duración manual en el panel "Clip seleccionado".
- Línea de tiempo al inicio de la pantalla (pistas Clips/Voz/Música, cabezal, recorte por bordes, dividir, zoom, reordenar). Iconos: reproducir/pausar, volver al inicio, exportar; "Nuevo proyecto" en la misma línea.
- Voz: velocidad por clip (-30 %..+60 %). BUG corregido: `msedge-tts` espera multiplicador (1.0 = normal); antes se mandaba 0 y salía a media velocidad (`api/tts.js` hace 1 + rate).
- Opciones de proyecto: transición (sin / fundido simple / elegante), tamaño de imagen (ajustar / rellenar / pantalla completa + escala), zoom lento opcional (apagado). Subtítulos eliminados del render.
- Kokoro probado: sin voces en español, descartado. Chatterbox: requiere GPU, no se usa (regla $0).
- Estado: desplegado en producción y probado por el usuario (video de prueba exportado, voz IA incluida).
- Pendiente: probar el guion con IA (`/api/video-script`) en producción; en local no hay `DEEPSEEK_API_KEY`.
- Diseño final: línea de tiempo arriba (mín. 20 s, ajustada al ancho; zoom opcional con scroll sin barra) y 3 paneles (clips · vista previa · formato/ajustes) en una sola pantalla; pantalla final vacía por defecto (`endTitleV: 2` migra el "Gracias" antiguo).

---

## 4f. Rol "creator" (21/12/2026, desplegado)
- Tercera contraseña opcional `ARNES_CREATOR_PASSWORD` (Vercel, Production) → rol `creator`. Roles: `admin` (`ARNES_ADMIN_PASSWORD`), `creator`, `user` (`ARNES_ACCESS_PASSWORD`).
- creator solo ve Creador de QR (`/folios`), Python Notebook, Video Studio y Primas Dominicales; entra directo a `/video`. En el servidor, `/api/chat`, `/api/mcp` y `/api/sandbox` le responden 403 (`denyCreator` en `api/_auth.js`).
- `App.jsx` lee el rol de `GET /api/auth` tras el login (`refreshSession`); `Inicio.jsx` filtra el menú por rol.

---

## 4g. Primas Dominicales (21/12/2026, desplegado)
- Herramienta `/primas` (admin y creator; el rol `user` no la ve). Sustituye al flujo de n8n "Incidencias OTC". Todo corre en el navegador (los archivos con nombres y nóminas no salen del equipo).
- Código: `src/utils/primasDominicales.js` (lectura/cálculo/Excel con exceljs, import dinámico) y `src/components/PrimasDominicales.jsx`.
- El archivo de Incidencias es un calendario de ~55 meses (jun-2022 a dic-2026): meses en celdas combinadas de la fila 2 (nombres repetidos cada año; enero como fecha → ancla del año), fila 3 = día de la semana, fila 4 = número de día, datos desde la fila 5 (cols 1-4: supervisor, posición, ruta, nombre). Asistencia = celda con relleno verde (`00B050`; también acento 6 del tema).
- Catálogo (ESTRUCTURA FDV): se usa la hoja del mes elegido (p. ej. "Estructura FDV Noviembre 2026"), no siempre la primera como hacía n8n. Cruce por N° RUTA; nómina con ceros a la izquierda (7 dígitos).
- Salida: Excel con formato profesional (título, filtros, totales con fórmulas, hoja Resumen, impresión horizontal). Nombre: `primas_dominicales(22_29_noviembre_2026).xlsx`.

---

## 4h. Notas de operación (21/12/2026)
- Despliegue: copia limpia del HEAD en `C:\Users\nsalinas\scratch\arnes-deploy-notebook` (con `.vercel` enlazado) y `vercel --prod --yes`. `vercel.json` lleva `installCommand: "npm install --ignore-scripts"` porque `msedge-tts` tiene un `preinstall` que exige pnpm.
- Voz: Edge TTS (`msedge-tts`). `rate` es un multiplicador (1.0 = normal); `api/tts.js` envía `1 + rate`. Kokoro no tiene voces en español (descartado); Chatterbox requiere GPU (descartado por la regla de $0).
- MCP de n8n (`n8n-neolpharma`) copiado de `.gemini` a la configuración de usuario de Claude (`claude mcp add --scope user`). El flujo n8n "Incidencias OTC" sigue publicado con webhook público sin autenticación: despublicar.
- Pendientes de seguridad: rotar la clave de DeepSeek pegada en el chat y la de `deepssek.txt`; quitar `NODE_TLS_REJECT_UNAUTHORIZED=0` del equipo.
- Pendientes de verificación: PDF/PowerPoint del agente RuBi Cheques en vivo, matplotlib del Notebook en el navegador, cifras de Superset vs Dashboard 3.
- Git: todo está en `main` (GitHub al día hasta `c343add`); la rama de trabajo se eliminó. Archivos sin seguimiento a propósito: `Captura de pantalla 2026-12-11 164405.png`, `arneslogo.jpeg`, `isotipo.jpeg`.

---

## 4i. Arqueo (antes Build Report) / Reportes Excel — Fases 1–4 y port de motor v4.3 (24–25/12/2026)
- Visión acordada con el usuario: evolucionar `/reportes-excel` en una alternativa privada, efímera (procesamiento 100% local en navegador vía Pyodide) y auditable frente a subir archivos a ChatGPT, con miras a comercializarla como producto independiente.
- Plan en 4 fases:
  1. **Fase 1 (completada, build OK y pruebas unitarias OK):**
     - Nuevo utilitario `src/utils/excelProfiler.js`: perfilado local enriquecido que detecta tipo exacto (`entero`, `decimal`, `moneda`, `porcentaje`, `fecha`, `codigo`, `booleano`, `texto`), almacenamiento (`numérico`/`texto`/`mixto`), formato (`DD/MM/YYYY` vs `MM/DD/YYYY` vs `YYYY-MM-DD`, `$#,###.##`, ceros a la izquierda, categorías), errores Excel (`#N/A`, `#REF!`, `#DIV/0!`, etc.) y fórmulas sin valor en caché (`sheetStubs: true`).
     - **Modo Cero Datos (por defecto ON):** `buildAiSchemasPayload(..., { zeroDataMode: true })` envía solo nombres de columnas, formatos y ejemplos sintéticos — **0 filas reales** salen del navegador (ahorro significativo de tokens).
     - **Inspector de Privacidad ("Ver envío IA"):** modal en `ExcelReportBuilder.jsx` que muestra el JSON exacto que se enviará a `/api/excel-report-ai`, tokens estimados y ahorro vs. modo con muestra, más botón copiar y cambio rápido a Modo Cero Datos.
     - Prompts en `api/excel-report-ai.js` actualizados para aprovechar `format`/`storage`, nunca filtrar por valores sintéticos y usar coincidencias normalizadas al filtrar texto.
     - **Fix de exportación completa:** `downloadResult` ahora usa `extractFullSheetRows(resultFile.bytes, resultSheetIdx)` para exportar todas las filas (no las 50 de vista previa) en `.csv` (con BOM UTF-8), `.json` y `.pdf` (multipágina horizontal con sanitización WinAnsi, hasta 500 filas con nota informativa).
  2. **Fase 2 (completada, build OK y pruebas con Excel sucio OK):**
     - Nuevo utilitario `src/utils/excelNormalizer.js` (`normalizeWorksheet`): detecta automáticamente la fila de encabezado real (saltando banners/títulos y filas vacías), aplana encabezados multi-nivel (`Grupo > Subcol`), descombina celdas verticales solo dentro de cada rango combinado, recorta columnas separadoras vacías y notas al pie, separa filas de Totales/Subtotales (por fórmula `SUM`/`SUBTOTAL` o etiqueta `Total`) y calcula **cuadre automático** de la tabla limpia contra el Total original.
     - Paridad en Python (`src/utils/excelReportEngine.js`): helper inyectado `leer_tabla_limpia(nombre_archivo, sheet_name=None)` que lee con `openpyxl` (`data_only=True` + `data_only=False`) usando exactamente `_sheet_configs` aprobados desde la UI (`buildSheetConfigsMap`). `api/excel-report-ai.js` instruye a la IA a usar siempre `leer_tabla_limpia(...)`.
     - UI en `ExcelReportBuilder.jsx`: selector *Tabla limpia / Hoja original*, barra de normalización con ajuste manual de fila de encabezado (y clic directo en cualquier fila en vista Original), checkbox *Excluir totales* y sello verde/ámbar de cuadre contra el total original.
  3. **Fase 3 (completada, build OK y pruebas de SHA-256/recetas/Python OK):**
     - Nuevo utilitario `src/utils/excelAudit.js`: cálculo criptográfico `SHA-256` vía WebCrypto (`computeSha256Hex`, `buildInputFingerprints`), formato de receta determinística `arqueo-excel-recipe-v1` (retrocompatible con `arnes-excel-recipe-v1`), auto-mapeo inteligente para archivos renombrados mes a mes (`autoMatchRecipeFiles`) y validación de columnas (`validateRecipeMapping`).
     - Auditoría automática en Pyodide (`src/utils/excelReportEngine.js`): `leer_tabla_limpia` registra automáticamente filas y sumas de control de entrada; `registrar_auditoria(info)` captura `join_type`, `unmatched_rows`, `filters_applied` y notas; `exportar_xlsx` concilia automáticamente entrada vs. salida, detecta caídas de filas sin filtro, cuenta fórmulas nativas y adjunta la pestaña **`Auditoria`** al `.xlsx` (con huellas SHA-256, sumas de control y el código Python exacto ejecutado).
     - `api/excel-report-ai.js`: instruye a usar **fórmulas nativas de Excel** (`=SUM`, `=AVERAGE`, `=SUMIFS`) en totales/pivotes/comparativos y a reportar cruces/filtros con `registrar_auditoria(...)`.
     - UI en `ExcelReportBuilder.jsx`: checkbox `Hoja Auditoría`, botón **`Guardar receta`** (`.recipe.json`), tarjeta **Receta local cargada** con mapeo de archivos y botón **`Ejecutar local (sin IA)`** (0 llamadas de red a IA), barra de conciliación rápida y pestaña **`Auditoría`** (tarjetas KPI, sumas de control, huellas SHA-256 y visor de código Python con Copiar / Descargar `.py`).
     - **Fix probado con archivo real (`reporte_ventas_200.xlsx`):** preservación automática de `number_format` original (`$#,##0.00`, `dd/mm/yyyy`, `0.0%`) en `_preserve_workbook_formats` al exportar `.xlsx` (incluso al quitar fórmulas) y en vista previa/resultado (`previewDisplayRows`); detección y exclusión de filas resumen `TOTALES`/`PROMEDIO`/`MÁXIMO`/`MÍNIMO` (`AVERAGE`/`MAX`/`MIN`/`MEDIAN`/`COUNT`); evitar propagar merges horizontales de 1 fila en cuerpo (`A206:E209`).
     - **Descarga directa de tabla limpia y flujo "Siguiente (sin IA)" (`buildLocalCleanPlan` + `exportCleanWorkbookXlsx` + `src/utils/excelLocalCharts.js`):** en la Vista previa, el botón **`Descargar limpia`** exporta directo `*_limpio.xlsx` (valores puros sin títulos, combinadas ni fórmulas, conservando formato moneda/fecha/porcentaje) y el botón **`Siguiente (sin IA)`** abre el **Plan de limpieza (sin IA)** detallando exactamente qué se limpió en cada hoja (`plan.joins`) y qué gráficas se generarán, y al dar *Generar Excel limpio* produce el resultado completo con pestañas **`Tabla`**, **`Gráficas`** (interactivas Recharts con formato moneda `$1,864,224.40` / `$2M`, porcentaje y etiquetas de eje X completas) y **`Auditoría`**, más las hojas **`Graficas`** (tablas resumen con `=SUM(...)` e imágenes PNG generadas en `<canvas>`) y **`Auditoria`** (SHA-256 + cuadre) dentro del `.xlsx` en < 1 s sin gastar IA ni Pyodide.
     - **Encabezados multi-nivel sin prefijos redundantes (`excelNormalizer.js` y `leer_tabla_limpia` en `excelReportEngine.js`):** solo se prefija `Grupo > Subcol` cuando el nombre inferior se repite entre grupos (p. ej. `Q1 > Ventas`, `Q2 > Ventas`) o está vacío; si las columnas de la fila inferior ya son únicas (p. ej. `Folio`, `Fecha`, `Vendedor` debajo de banners decorativos como `DATOS DE LA VENTA`), se conservan limpias sin prefijo y la fila decorativa se descarta como banner.
  4. **Fase 4 (en curso — repo independiente creado):** Producto bautizado **Arqueo** y separado en repositorio privado propio `nextorsalinas/arqueo` (`https://github.com/nextorsalinas/arqueo`) con landing editorial, demo interactiva en 1 clic (`demoWorkbook.js`), workspace completo migrado, endpoint `/api/excel-report-ai` independiente y configuración Vercel a $0/mes.
  5. **Port del motor Arqueo v4.3 a `/reportes-excel` en Arnes (25/12/2026, commits `7e6b628` y `31024e0`):**
     - Renombre de `Build Report` → **`Arqueo`** en encabezado de `ExcelReportBuilder.jsx`, certificado de auditoría de `excelReportEngine.js` y prompt de `api/chat.js`. **Sin vista demo y sin badge `v4.3`**: se conserva exactamente el panel original de Arnes (`ExcelReportBuilder.jsx`), manteniendo intacta la autenticación `verifyAuth` en `api/excel-report-ai.js` y retrocompatibilidad con filtros `arnes_excel_filters` y recetas `arnes-excel-recipe-v1`.
     - **Evaluador local de fórmulas (`src/utils/excelFormulaEvaluator.js`):** soporta `VLOOKUP`/`HLOOKUP`/`XLOOKUP`/`INDEX`/`MATCH`/`LOOKUP`, `IF`/`IFERROR`/`IFNA` perezosos con comparación de texto, `IFS`/`SWITCH`, referencias entre hojas y rangos con `$`, resolución por dependencias, normalización de códigos (espacios y mayúsculas) antes de buscar registrada en Auditoría, cuarentena de `#N/A` sin convertir a `0`, y bloqueo de exportación únicamente por fórmulas no soportadas.
     - **Detección multi-tabla en una misma hoja (`detectSheetTableSegments` + `normalizeWorksheetTables`):** separa tablas apiladas tras filas en blanco o fila de total (p. ej. `Ventas` 80 filas + `Gastos` 25 filas) con columnas, tipos, validaciones, gráficas y auditoría propias; convierte montos en texto (monedas/pesos/USD/MXN) y calcula `Monto MXN` automáticamente usando el tipo de cambio de `C2`.
     - **Gráficas, cuadre, validaciones e IDs:** gráficas independientes por hoja eligiendo importes reales (`Valor`, `Neto`, `Monto MXN`; nunca precios/sueldos unitarios), filtros opcionales de outliers/cancelados/duplicados y recálculo de sobreescrituras manuales; conciliación por rango real de totales parciales (`SUM(G4:G48)`); cuarentena de filas inválidas (`Existencia <= 0` o vacía, descuentos/cantidades/precios inválidos, `#N/A`), alerta de `Días > 15` o `0`, normalización Title Case de nombres en mayúsculas; detección de IDs repetidos sin borrar filas (reconociendo `"No. empleado"` en Nómina y `"Clave"` en Inventario, y excluyendo `Concepto`/`Categoría` en Gastos).
     - **Pruebas automatizadas (`npm test` → `tests/multiTableAndLookups.test.cjs`):** 7/7 en verde (Ventas 80 + Gastos 25 con 0 IDs duplicados en Gastos, variante `Concepto` en col 1, regresión `prueba2` con 7 IDs repetidos incluyendo `No. empleado`, `demoWorkbook` y bloqueo por `WEBSERVICE`).

---

## 4b. PENDIENTE (pausado el 18/12/2026): Video Studio v2 con HyperFrames

Idea del usuario: lista de clips (imágenes **y videos**) con nombre, tipo y duración; campo de diálogo por clip; reordenar arrastrando; botón "crear video completo con HyperFrames".
- HyperFrames = composición HTML + GSAP (`data-start`/`data-duration`) que la CLI `hyperframes` renderiza a MP4 con Chromium + FFmpeg. Referencia: `C:\Users\nsalinas\Downloads\rh\proyecto-hyperframes\comp\index.html`. No corre en navegador ni en Vercel.
- Decisión del usuario: **motor de render en backend desacoplado** (worker/microservicio Node + Chromium + FFmpeg, con cola y estado de progreso), no bloquear peticiones HTTP.
- Decisiones aceptadas: mantener el export actual del navegador (MediaRecorder) como "exportar rápido".
- **Sin resolver:** dónde aloja el worker con $0/mes (opciones: PC local con Docker, Cloud Run con tarjeta, otro servidor). OCI está bloqueado.
- Fases sugeridas: (1) UI de lista de clips + generador del proyecto HyperFrames; (2) worker con cola; (3) hosting.

---

## 4. Plan original (referencia)

1. **Instalar y probar TTS en Node/Vercel (`api/tts.js`):**
   - `msedge-tts@2.1.1` aún **no** está instalado en `package.json` (se consultó su versión pero no se completó el `npm install`).
   - Instalar `npm install msedge-tts@2.1.1 --save` (o verificar su funcionamiento real en serverless de Vercel: generación de MP3 en base64/buffer + `WordBoundary` timestamps).
   - Proteger `api/tts.js` con `verifyAuth(req)` de `api/_auth.js`.
2. **Opcional — endpoint IA para guion (`api/video-script.js` o reutilizar patrón de `api/notebook-ai.js`):**
   - Protegido con `verifyAuth(req)`, usa `DEEPSEEK_API_KEY` para sugerir o pulir el guion de las diapositivas a partir de una idea/tema.
3. **Crear almacenamiento en IndexedDB (`src/utils/videoStorage.js`):**
   - Guardar proyecto actual (diapositivas con imágenes, guion, audios generados, formato y estilo elegidos) para sobrevivir recargas.
4. **Crear componente `src/components/VideoStudio.jsx`:**
   - Panel izquierdo: lista de diapositivas (subir imágenes, reordenar, guion, generar voz individual o de todo el proyecto, subir MP3 manual, música de fondo).
   - Selector de **Formato** (Horizontal 16:9 / Vertical 9:16) y **Estilo visual** (mínimo 3 estilos distintos).
   - Panel derecho: vista previa en `<canvas>` con reproducción en vivo (Ken Burns, badges, subtítulos palabra por palabra/frase, pantalla final) y botón **Exportar Video** (`MediaRecorder` mezclando canvas + voz + música).
5. **Registrar ruta e ícono en Arnes:**
   - Agregar ruta `/video` en `src/App.jsx`.
   - Agregar ícono en `RAIL_ITEMS` dentro de `src/components/Inicio.jsx` (y opcionalmente en `src/components/SideNav.jsx`).
6. **Verificar y desplegar:**
   - Correr `npm run build` (debe terminar con código 0).
   - Hacer `git add` + `git commit` de los archivos nuevos/modificados (sin incluir archivos untracked ajenos como `deepssek.txt` o imágenes sueltas en raíz).
   - Desplegar a producción con `vercel --prod --yes` y verificar en `https://arnes-two.vercel.app/video`.
