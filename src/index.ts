#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { AemetClient } from "./aemet-client.js";
import { registerGetMunicipalityForecast } from "./tools/get-forecast.js";
import { registerGetStationObservation } from "./tools/get-station-data.js";
import { registerGetWeatherWarnings } from "./tools/get-warnings.js";

const apiKey = process.env.AEMET_API_KEY;
if (!apiKey) {
  // stdout está reservado para el protocolo JSON-RPC del transporte stdio;
  // cualquier log debe ir a stderr, incluidos los errores de arranque.
  console.error(
    "Error: falta la variable de entorno AEMET_API_KEY. " +
      "Consigue una key gratuita en https://opendata.aemet.es y expórtala antes de arrancar.",
  );
  process.exit(1);
}

const client = new AemetClient(apiKey);

const server = new McpServer({
  name: "aemet-mcp",
  version: "0.1.0",
});

registerGetMunicipalityForecast(server, client);
registerGetStationObservation(server, client);
registerGetWeatherWarnings(server, client);

// connect() es async porque negocia el transporte stdio con el cliente MCP antes
// de empezar a servir peticiones; hasta que resuelve, el servidor no está listo.
async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("aemet-mcp corriendo por stdio.");
}

main().catch((error: unknown) => {
  console.error("Fallo arrancando aemet-mcp:", error);
  process.exit(1);
});
