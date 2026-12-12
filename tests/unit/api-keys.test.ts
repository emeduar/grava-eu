import { describe, expect, it } from "vitest";
import { extractApiKey, generateApiKey, hashApiKey, looksLikeApiKey } from "@/lib/api/keys";

describe("chaves de API", () => {
  it("gera chave com prefixo e guarda só o hash SHA-256", () => {
    const k = generateApiKey();
    expect(k.token.startsWith("ge_")).toBe(true);
    expect(looksLikeApiKey(k.token)).toBe(true);
    expect(k.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiKey(k.token)).toBe(k.hash);
    expect(k.token.startsWith(k.prefix)).toBe(true);
    expect(generateApiKey().token).not.toBe(k.token);
  });

  it("lê a chave do cabeçalho Authorization ou X-API-Key", () => {
    const k = generateApiKey().token;
    expect(extractApiKey(new Headers({ Authorization: `Bearer ${k}` }))).toBe(k);
    expect(extractApiKey(new Headers({ "X-API-Key": k }))).toBe(k);
    // Formato errado passa adiante e é recusado na validação (looksLikeApiKey)
    expect(looksLikeApiKey(extractApiKey(new Headers({ Authorization: "Bearer qualquer-coisa" }))!)).toBe(false);
    expect(extractApiKey(new Headers({ Authorization: "Basic abc" }))).toBeNull();
    expect(extractApiKey(new Headers())).toBeNull();
  });
});
