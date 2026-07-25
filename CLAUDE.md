# AEMET MCP Server

Servidor MCP que expone datos de la AEMET (Agencia Estatal de Meteorología, España)
a clientes de IA / agentes. Es el **primer** servidor MCP de una serie; su objetivo
principal es didáctico: cerrar el ciclo completo build → publicar → descubrir.

Mantenlo simple. Prefiero 3 tools sólidas y bien tipadas a 10 a medias.

## Estado actual (este repo YA está publicado — NO es greenfield)
La v1 está construida, publicada y funcionando en Claude Desktop (ver "Estado de
publicación" más abajo para nombres y URLs reales). Implicaciones al trabajar aquí:
- Las secciones "Orden de trabajo" y el "Checklist de publicación" son referencia
  histórica de cómo se levantó el repo, no tareas abiertas.
- El trabajo futuro son iteraciones sobre algo vivo y ya publicado, no un montaje
  desde cero. Antes de cambiar algo, asume que ya existe y funciona.

## Objetivo del proyecto
- Producto público en npm + GitHub, licencia MIT.
- Publicado en el registro oficial de MCP y en directorios (mcp.so, Smithery).
- Código limpio que sirva de plantilla mental para los siguientes servidores.

## Sobre mí (contexto para cómo explicarme las cosas)
Vengo de **backend Java / Spring Boot**. Mi TypeScript es básico. Quiero entender
lo que se construye, no solo que compile:
- Comenta las partes de `async`/`await` y los esquemas Zod cuando no sean obvias.
- Si una decisión tiene alternativa razonable, dímela con el tradeoff en una línea.
- No expliques lo trivial; asume que sé programar, no que sé el ecosistema Node.

## Stack
- **Runtime:** Node.js 20+, TypeScript.
- **SDK:** `@modelcontextprotocol/sdk` (TypeScript).
- **Transporte:** stdio para desarrollo local. (SSE/HTTP se valorará más adelante.)
- **HTTP:** fetch nativo de Node.
- **Empaquetado:** publicable vía `npx -y <paquete>`.

## Estructura
```
aemet-mcp/
  src/
    index.ts          # arranque del servidor MCP + registro de tools (con shebang)
    aemet-client.ts   # wrapper sobre la API de AEMET (aísla el patrón de 2 pasos)
    tools/
      get-forecast.ts
      get-station-data.ts
      get-warnings.ts
  dist/               # salida de tsc — esto es lo que se publica, no src/
  package.json
  tsconfig.json
  server.json         # metadatos para el registro oficial de MCP
  .gitignore          # node_modules, dist, .env
  .env.example        # AEMET_API_KEY= (vacío)
  README.md
  LICENSE             # MIT
```

## Requisitos de empaquetado (NO omitir — sin esto `npx` no arranca)
- `package.json` con campo **`bin`** apuntando a `dist/index.js`.
- **Shebang** `#!/usr/bin/env node` como primera línea de `src/index.ts`.
- Script de build que compile con `tsc` de `src/` a `dist/`.
- Campo **`files`** en `package.json` (o `.npmignore`) para no publicar basura.
- `.gitignore` con `node_modules`, `dist`, `.env`.
- `.env.example` con `AEMET_API_KEY=` vacío.

## Tools iniciales (empezar por estas 3)
1. `get_municipality_forecast` — predicción por municipio (código INE).
2. `get_station_observation` — datos de observación de una estación.
3. `get_weather_warnings` — avisos meteorológicos por zona/CCAA.

Cada tool: input schema con Zod, descripción clara en inglés (los clientes MCP
la leen), y manejo de errores explícito. El `.describe()` de cada campo Zod no es
decorativo: es lo que el agente lee para saber cómo llamar a la tool.

## Orden de trabajo (rebanada vertical)
No montes las 3 tools a la vez. El orden es:
1. Scaffold + `aemet-client.ts` + **solo** `get_municipality_forecast`.
2. Probar esa tool contra la API real, arreglar lo que falle.
3. Cuando funcione de verdad, añadir las otras dos reutilizando el cliente.

## API de AEMET — notas importantes (VERIFICAR contra la doc oficial antes de codear)
- Se usa **AEMET OpenData**. Requiere una **API key gratuita** (ya la tengo). En el
  código va como variable de entorno `AEMET_API_KEY`, nunca hardcodeada.
- Base: `https://opendata.aemet.es/opendata/api`.
- **Patrón de dos pasos** (característico de esta API): la primera llamada NO
  devuelve los datos, sino un JSON con un campo `datos` (una URL) y otro
  `metadatos`. Hay que hacer una **segunda** petición a esa URL `datos` para
  obtener el contenido real. Encapsula esto en `aemet-client.ts` para que las
  tools no lo repitan.
- Hay **límite de peticiones por minuto y por API key**. Manejar el error, no
  reintentar en bucle.
- Confirma nombres de endpoints y parámetros con la documentación oficial en
  vivo antes de implementar; no asumas rutas de memoria.

## Convenciones
- TypeScript estricto (`strict: true`).
- Validación de inputs con Zod.
- La `AEMET_API_KEY` se lee de entorno; si falta, error claro al arrancar.
- **Nada a `stdout` salvo el protocolo JSON-RPC.** Los logs van a `stderr`. Un
  `console.log` suelto rompe el transporte stdio — error clásico.
- Nada de secretos en el repo ni en el `server.json` (usar placeholders `secret`).
- Commits pequeños y descriptivos.

## Qué NO hacer
- No añadir tools fuera de las 3 iniciales sin que yo lo pida.
- No introducir dependencias pesadas si fetch nativo basta.
- No inventar endpoints de AEMET: si hay duda, pregúntame o consulta la doc.
- **No lanzar comandos irreversibles.** Ni `npm publish` ni `mcp-publisher publish`.
  Prepara el repo (incluido el bump de versión) y para; publico yo. `master` está
  protegida: los cambios van por rama + PR, nunca push directo.

## Checklist de publicación (cuando las 3 tools funcionen)
- [x] README con instalación y ejemplo de config de cliente MCP.
- [x] LICENSE (MIT).
- [x] `server.json` con `AEMET_API_KEY` como input `secret`.
- [x] Verificar que `npx -y <paquete>` arranca de verdad (bin + shebang + dist) — probado con `npm link`.
- [x] Publicar paquete en npm.
- [x] `mcp-publisher init` → revisar `server.json` → `login` → `publish`.
- [x] Alta en mcp.so. Smithery aparcado (exige empaquetar como `.mcpb` + su CLI propia;
      revalorar cuando haya más servidores en la serie o alguno exponga transporte HTTP remoto).

## Estado de publicación
- **npm**: [`@mmillan76/aemet-mcp`](https://www.npmjs.com/package/@mmillan76/aemet-mcp)
  (con scope — el nombre `aemet-mcp` sin scope ya lo tiene un paquete de
  terceros no relacionado). `package.json` lleva `mcpName` apuntando al
  nombre del registro; si cambia el `name` de `server.json`, hay que
  actualizar `mcpName` también y republicar versión.
- **Registro oficial MCP**: `io.github.mmillan76/aemet-mcp` (auth vía
  `mcp-publisher login github`).
- **GitHub**: https://github.com/mmillan76/aemet-mcp — rama `master`
  protegida (requiere PR, `enforce_admins` incluido). Cualquier cambio va
  por rama + `gh pr create`, no hay push directo a `master`.
- **mcp.so**: enviado vía formulario, pendiente de cola de revisión.

## Ideas pendientes (sin implementar, del feedback del post en dev.to)
- Errores tipados en `aemet-client.ts`: hoy todo cuelga de una única
  `AemetApiError` con `statusCode` opcional (con caso especial para 429).
  Separar en subclases (`RateLimitedError`, `NotFoundError`, `AuthError`...)
  para que el agente decida programáticamente si reintentar, pedir otro
  input o parar, en vez de tener que interpretar el mensaje.
- **IMPORTANTE — no implementar esto por tu cuenta.** Es backlog: espera a que yo
  lo pida explícitamente. Prioridad actual: peldaño 2 (otro repo). Cuando toque,
  será un cambio quirúrgico en `aemet-client.ts` + bump de versión, sin reescribir
  el patrón de dos pasos ni cambiar las firmas de las tools.
