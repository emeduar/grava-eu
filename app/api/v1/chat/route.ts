import { apiRoute, errorResponse } from "@/lib/api/http";

/**
 * POST /api/v1/chat — chat com as conversas (spec 14) é da Fase 2.
 * Responde 501 para que integrações saibam que o recurso ainda não existe.
 */
export const POST = apiRoute({ scope: "read", action: "chat" }, async () => {
  return errorResponse(
    501,
    "not_implemented",
    "O chat com as conversas chega na Fase 2. Por enquanto, use GET /api/v1/search e /meetings/{id}/summary.",
  );
});
