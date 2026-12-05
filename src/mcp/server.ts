import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ROUTER_WEB_MODELS, preferredProviderForModel } from "../service/models";

const base = "http://127.0.0.1:17844";
const modelIds = new Set<string>(ROUTER_WEB_MODELS.map(model => model.id));
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const reply = (data: unknown, isError = false) => ({
  isError, content: [{ type: "text" as const, text: JSON.stringify(data) }],
});

export function createRouterMcpServer(request: typeof fetch = fetch): McpServer {
  const server = new McpServer({ name: "router-web", version: "0.1.0" });
  const read = async (path: "/health" | "/v1/models") => {
    const token = process.env.ROUTER_WEB_ACCESS_TOKEN;
    const response = await request(base + path, {
      redirect: "error", signal: AbortSignal.timeout(4_000),
      headers: token ? { Authorization: "Bearer " + token } : {},
    });
    if (!response.ok) throw new Error("Router Web unavailable");
    return response.json();
  };
  server.registerTool("router_health", { description: "Check the local Router Web service.", annotations }, async () => {
    try {
      await read("/health");
      return reply({ status: "ok" });
    } catch {
      return reply({ status: "unavailable" }, true);
    }
  });
  server.registerTool("router_models", { description: "List active local Router Web model IDs.", annotations }, async () => {
    try {
      const data = (await read("/v1/models")) as { data?: unknown[] };
      const models = (data.data ?? []).flatMap(row => {
        const id = (row as { id?: unknown } | null)?.id;
        return typeof id === "string" && modelIds.has(id) ? [id] : [];
      });
      return reply({ models });
    } catch {
      return reply({ status: "unavailable" }, true);
    }
  });
  server.registerTool("router_route_info", {
    description: "Describe how a known model ID selects a route. Does not run inference.",
    inputSchema: { model: z.string().max(100) }, annotations,
  }, async ({ model }) => modelIds.has(model)
    ? reply({ model, preferredProvider: preferredProviderForModel(model) ?? null })
    : reply({ error: "unknown_model" }, true));
  return server;
}

export async function runRouterMcp(): Promise<void> {
  await createRouterMcpServer().connect(new StdioServerTransport());
}

if (import.meta.main) await runRouterMcp();
