import { createHash, randomBytes } from "node:crypto";

/** Chaves de API: "ge_" + 40 caracteres aleatórios. Só o hash SHA-256 vai para o banco. */
export const API_KEY_PREFIX = "ge_";
export const API_SCOPES = ["read", "write"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export function generateApiKey(): { token: string; prefix: string; hash: string } {
  const token = API_KEY_PREFIX + randomBytes(30).toString("base64url");
  return { token, prefix: token.slice(0, 11), hash: hashApiKey(token) };
}

export function hashApiKey(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function looksLikeApiKey(token: string): boolean {
  return token.startsWith(API_KEY_PREFIX) && /^ge_[A-Za-z0-9_-]{30,80}$/.test(token);
}

/** "Bearer ge_..." ou cabeçalho X-API-Key. */
export function extractApiKey(headers: Headers): string | null {
  const auth = headers.get("authorization");
  if (auth) {
    const m = /^Bearer\s+(\S+)$/i.exec(auth.trim());
    if (m) return m[1];
  }
  const x = headers.get("x-api-key");
  return x ? x.trim() : null;
}
