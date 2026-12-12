import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateRequest, isFailure } from "@/lib/api/auth";
import { errorResponse } from "@/lib/api/http";
import { buildMcpServer } from "@/lib/mcp/server";

/**
 * Servidor MCP (spec 19) em /api/mcp — transporte Streamable HTTP, sem estado
 * (cada requisição é independente; funciona em funções serverless da Vercel).
 * Autenticação: Authorization: Bearer <chave de API do Grava Eu>.
 */
export const maxDuration = 60;

async function handle(req: Request): Promise<Response> {
  const auth = await authenticateRequest(req.headers, "mcp");
  if (isFailure(auth)) return errorResponse(auth.status, auth.code, auth.message, auth.headers);

  const server = buildMcpServer(auth);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    const res = await transport.handleRequest(req);
    res.headers.set("X-RateLimit-Limit", String(auth.rate.limit));
    res.headers.set("X-RateLimit-Remaining", String(auth.rate.remaining));
    return res;
  } finally {
    // Sem estado: fecha depois de responder
    void transport.close();
    void server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
