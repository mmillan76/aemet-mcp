import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AemetApiError, type AemetClient } from "../aemet-client.js";

const inputSchema = {
  idema: z
    .string()
    .regex(/^[0-9A-Z]{4,5}$/, "Debe ser un indicativo climatológico AEMET, p.ej. 3195")
    .describe(
      "AEMET automatic weather station indicator (idema), e.g. 3195 for Madrid-Retiro. " +
        "Find station codes in the AEMET station catalogue.",
    ),
};

export function registerGetStationObservation(
  server: McpServer,
  client: AemetClient,
): void {
  server.registerTool(
    "get_station_observation",
    {
      title: "Get station observation",
      description:
        "Get the last ~12 hours of hourly conventional observation data (temperature, " +
        "wind, precipitation, etc.) for a specific AEMET automatic weather station.",
      inputSchema,
    },
    async ({ idema }) => {
      try {
        const observation = await client.getStationObservation(idema);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(observation, null, 2),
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
