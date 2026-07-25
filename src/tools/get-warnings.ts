import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AemetApiError, type AemetClient } from "../aemet-client.js";

const inputSchema = {
  area: z
    .string()
    .regex(/^(esp|\d{2})$/, "Debe ser 'esp' o un código de CCAA de 2 dígitos, p.ej. 61")
    .describe(
      "AEMET area code: 'esp' for all of Spain, or a 2-digit CCAA code (e.g. 61 for Andalucía). " +
        "Warnings are returned as CAP (Common Alerting Protocol) alerts converted to JSON.",
    ),
};

export function registerGetWeatherWarnings(
  server: McpServer,
  client: AemetClient,
): void {
  server.registerTool(
    "get_weather_warnings",
    {
      title: "Get weather warnings",
      description:
        "Get the latest active weather warnings (CAP alerts) issued by AEMET for a Spanish " +
        "region or the whole country: severity level, phenomenon, affected zone and validity.",
      inputSchema,
    },
    async ({ area }) => {
      try {
        const warnings = await client.getWeatherWarnings(area);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(warnings, null, 2),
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
