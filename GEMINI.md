# Instrucciones para agentes — Arnes (`harness-vcard`)

**Antes de hacer cualquier cosa, lee `memori.md`**, empezando por la sección **0. LEER PRIMERO**. Ahí está el estado actual del proyecto, las reglas y los pendientes. Este archivo solo resume lo imprescindible.

## Reglas clave
- Todo a **$0/mes**. No propongas servicios de pago sin preguntar al usuario.
- **Nunca** escribas, imprimas ni commitees secretos (`.env*`, `deepssek.txt`, tokens, contraseñas). Pide al usuario que los configure en Vercel (Settings → Environment Variables).
- Roles de acceso: `admin`, `creator` y `user` (ver sección 4f de `memori.md`). Respeta qué herramienta ve cada rol.
- Entorno: Windows + PowerShell 5.1 (encadena comandos con `;`). `npx` no funciona en este equipo; compila con `node node_modules\vite\bin\vite.js build` y verifica que termine sin errores.
- Despliegue: copia limpia del HEAD y `vercel --prod --yes` (método en la sección 4h de `memori.md`). El `git push` lo hace el usuario desde su terminal.
- No commitees `Captura de pantalla 2026-12-11 164405.png`, `arneslogo.jpeg` ni `isotipo.jpeg`.
- No inicies servidores locales sin que el usuario lo pida, y detén los que inicies.
- Responde en español.

## Al terminar un trabajo
Actualiza `memori.md` (estado, decisiones y pendientes) y haz commit.
