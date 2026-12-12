import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { CoreError } from "@/lib/core/meetings";
import { getAdminClient } from "@/lib/supabase/admin";
import { authenticateRequest, hasScope, isFailure, type ApiContext } from "./auth";
import type { ApiScope } from "./keys";

/** Erro com status HTTP conhecido, devolvido como { error: { code, message } }. */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

const BASE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...BASE_HEADERS, ...headers },
  });
}

export function errorResponse(status: number, code: string, message: string, headers: Record<string, string> = {}, details?: unknown) {
  return json({ error: { code, message, ...(details ? { details } : {}) } }, status, headers);
}

const CORE_STATUS: Record<CoreError["code"], number> = { not_found: 404, invalid: 422, forbidden: 403, conflict: 409, failed: 500 };

type Handler<P> = (ctx: ApiContext, req: Request, params: P) => Promise<Response | unknown>;

/**
 * Envolve uma rota da API: autenticação, escopo, limite de requisições,
 * idempotência (POST com Idempotency-Key), tratamento de erros e auditoria.
 */
export function apiRoute<P = Record<string, never>>(
  opts: { scope: ApiScope; idempotent?: boolean; action: string },
  handler: Handler<P>,
) {
  return async (req: Request, routeCtx?: { params: Promise<P> }): Promise<Response> => {
    const auth = await authenticateRequest(req.headers, "api");
    if (isFailure(auth)) return errorResponse(auth.status, auth.code, auth.message, auth.headers);
    const ctx = auth;
    const rateHeaders = { "X-RateLimit-Limit": String(ctx.rate.limit), "X-RateLimit-Remaining": String(ctx.rate.remaining) };
    if (!hasScope(ctx, opts.scope)) {
      return errorResponse(403, "insufficient_scope", `Esta chave não tem o escopo "${opts.scope}".`, rateHeaders);
    }

    const url = new URL(req.url);
    let status = 500;
    let bodyText: string | null = null;
    const idemKey = opts.idempotent ? req.headers.get("idempotency-key")?.trim() : null;
    let requestHash: string | null = null;

    try {
      if (idemKey) {
        if (idemKey.length > 200) throw new ApiError(422, "invalid_idempotency_key", "Idempotency-Key muito longa.");
        bodyText = await req.clone().text();
        requestHash = createHash("sha256").update(`${req.method} ${url.pathname}\n${bodyText}`).digest("hex");
        const { data: prev } = await getAdminClient()
          .from("api_idempotency")
          .select("request_hash, status, response")
          .eq("key_id", ctx.keyId)
          .eq("idem_key", idemKey)
          .maybeSingle();
        if (prev) {
          if (prev.request_hash !== requestHash) {
            throw new ApiError(422, "idempotency_conflict", "Esta Idempotency-Key já foi usada com outro conteúdo.");
          }
          status = prev.status;
          return json(prev.response, prev.status, { ...rateHeaders, "Idempotent-Replayed": "true" });
        }
      }

      const params = (routeCtx ? await routeCtx.params : {}) as P;
      const result = await handler(ctx, req, params);
      if (result instanceof Response) {
        status = result.status;
        for (const [k, v] of Object.entries(rateHeaders)) result.headers.set(k, v);
        return result;
      }
      status = req.method === "POST" ? 201 : 200;
      if (idemKey && requestHash) {
        await getAdminClient()
          .from("api_idempotency")
          .insert({ key_id: ctx.keyId, idem_key: idemKey, request_hash: requestHash, status, response: result as never });
      }
      return json(result, status, rateHeaders);
    } catch (err) {
      if (err instanceof ApiError) {
        status = err.status;
        return errorResponse(err.status, err.code, err.message, rateHeaders, err.details);
      }
      if (err instanceof CoreError) {
        status = CORE_STATUS[err.code];
        return errorResponse(status, err.code, err.message, rateHeaders);
      }
      console.error("[api]", opts.action, err instanceof Error ? err.message : err);
      status = 500;
      return errorResponse(500, "internal", "Erro interno. Tente de novo.", rateHeaders);
    } finally {
      const finalStatus = status;
      // Auditoria depois da resposta (spec 17.2: utilização da API). Sem conteúdo nem chave.
      after(async () => {
        await ctx.sb.rpc("log_event", {
          p_action: "api.request",
          p_organization_id: ctx.organizationId,
          p_entity_type: "api_key",
          p_entity_id: ctx.keyId,
          p_metadata: { method: req.method, path: url.pathname, status: finalStatus, action: opts.action },
        });
        if (Math.random() < 0.01) await getAdminClient().rpc("cleanup_api_idempotency");
      });
    }
  };
}

export async function readJson<T = unknown>(req: Request): Promise<T> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) throw new ApiError(415, "unsupported_media_type", "Envie o corpo em JSON (Content-Type: application/json).");
  try {
    return (await req.json()) as T;
  } catch {
    throw new ApiError(400, "invalid_json", "O corpo da requisição não é um JSON válido.");
  }
}

/** Valida com Zod e devolve 422 com os campos errados. */
export function parseWith<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } }, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new ApiError(
      422,
      "validation_error",
      "Dados inválidos.",
      r.error.issues.map((i) => ({ field: i.path.map(String).join("."), message: i.message })),
    );
  }
  return r.data;
}

export function pagination(url: URL, defLimit = 20) {
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? defLimit) || defLimit, 1), 100);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? 0) || 0, 0);
  return { limit, offset };
}

export function page<T>(data: T[], total: number, limit: number, offset: number) {
  return { data, pagination: { total, limit, offset, next_offset: offset + limit < total ? offset + limit : null } };
}
