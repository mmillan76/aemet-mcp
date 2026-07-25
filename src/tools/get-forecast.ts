import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AemetApiError, type AemetClient } from "../aemet-client.js";

// Zod no solo valida en tiempo de ejecución: el .describe() de cada campo es lo que
// el cliente MCP (el agente) lee para saber cómo rellenar el argumento al llamar
// a la tool. No es documentación decorativa, es el "contrato" que ve el modelo.
const inputSchema = {
  municipioCode: z
    .string()
    .regex(/^\d{5}$/, "Debe ser un código INE de 5 dígitos, p.ej. 28079")
    .describe(
      "INE municipality code (5 digits), e.g. 28079 for Madrid. " +
        "Look it up at https://www.ine.es/daco/daco42/codmun/codmunmapa.htm",
    ),
};

export function registerGetMunicipalityForecast(
  server: McpServer,
  client: AemetClient,
): void {
  server.registerTool(
    "get_municipality_forecast",
    {
      title: "Get municipality forecast",
      description:
        "Get the daily weather forecast (up to 7 days) for a Spanish municipality " +
        "from AEMET (Spanish State Meteorological Agency), identified by its INE code.",
      inputSchema,
    },
    // El handler es async porque internamente hace dos llamadas HTTP encadenadas
    // (el patrón de dos pasos de AEMET). El SDK de MCP espera la promesa antes de
    // enviar la respuesta al cliente.
    async ({ municipioCode }) => {
      try {
        const forecast = await client.getMunicipalityForecast(municipioCode);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(forecast, null, 2),
            },
          ],
        };
      } catch (error) {
        const message =
          error instanceof AemetApiError
            ? error.message
            : `Error inesperado consultando AEMET: ${(error as Error).message}`;
        return {
          content: [{ type: "text", text: message }],
          isError: true,
        };
      }
    },
  );
}
