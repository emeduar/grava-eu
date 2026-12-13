import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { labelFromAddress, reverseGeocode } = await import("@/lib/location/geocode");
const { mapUrl } = await import("@/lib/location/map-url");
const { csvCell } = await import("@/lib/data/admin");

describe("localização", () => {
  it("monta rua, bairro e cidade sem repetir", () => {
    expect(labelFromAddress({ road: "Av. Boa Viagem", suburb: "Boa Viagem", city: "Recife", state: "Pernambuco" })).toEqual({
      label: "Av. Boa Viagem, Boa Viagem, Recife",
      city: "Recife",
    });
    expect(labelFromAddress({ town: "Gravatá", suburb: "Gravatá" })).toEqual({ label: "Gravatá", city: "Gravatá" });
    expect(labelFromAddress(undefined)).toEqual({ label: null, city: null });
  });

  it("se o serviço de mapas falhar, fica sem endereço (a gravação não quebra)", async () => {
    const fail = vi.fn().mockRejectedValue(new Error("rede"));
    await expect(reverseGeocode(-8.05, -34.9, fail)).resolves.toEqual({ label: null, city: null });
    const notOk = vi.fn().mockResolvedValue(new Response("x", { status: 429 }));
    await expect(reverseGeocode(-8.05, -34.9, notOk)).resolves.toEqual({ label: null, city: null });
  });

  it("pede o endereço com User-Agent próprio e em português", async () => {
    const ok = vi.fn().mockResolvedValue(Response.json({ address: { city: "Olinda" } }));
    await expect(reverseGeocode(-8.0, -34.85, ok)).resolves.toEqual({ label: "Olinda", city: "Olinda" });
    const [url, init] = ok.mock.calls[0] as [URL, RequestInit];
    expect(url.searchParams.get("accept-language")).toBe("pt-BR");
    expect((init.headers as Record<string, string>)["User-Agent"]).toMatch(/GravaEu/);
  });

  it("link do mapa", () => {
    expect(mapUrl(-8.05, -34.9)).toContain("mlat=-8.050000&mlon=-34.900000");
  });
});

describe("planilha do admin", () => {
  it("protege contra fórmulas e escapa separadores", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("Silva; Filhos")).toBe('"Silva; Filhos"');
    expect(csvCell('diz "oi"')).toBe('"diz ""oi"""');
    expect(csvCell(null)).toBe("");
    expect(csvCell(12)).toBe("12");
  });
});
