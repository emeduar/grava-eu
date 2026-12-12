import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "@/lib/providers/errors";
import {
  assemblyaiUploadBytes,
  assemblyLanguageCode,
  buildAssemblyRequest,
  createAssemblyAIProvider,
  type AssemblyTranscript,
} from "@/lib/transcription/assemblyai";

/** Transcrição concluída no formato da documentação (assemblyai.com/docs), adaptada para pt. */
const COMPLETED: AssemblyTranscript = {
  id: "9ea68fd3-f953-42c1-9742-976c447fb463",
  status: "completed",
  language_code: "pt",
  audio_duration: 27,
  confidence: 0.93,
  speech_model_used: "assemblyai-stt-3-7",
  text: "Bom dia. Eu vou enviar o contrato até sexta-feira. Ótimo.",
  utterances: [
    {
      speaker: "A",
      start: 250,
      end: 1200,
      text: "Bom dia.",
      confidence: 0.97,
      words: [
        { text: "Bom", start: 250, end: 600, confidence: 0.98, speaker: "A" },
        { text: "dia.", start: 600, end: 1200, confidence: 0.96, speaker: "A" },
      ],
    },
    { speaker: "B", start: 1500, end: 4800, text: "Eu vou enviar o contrato até sexta-feira.", confidence: 0.91 },
    { speaker: "A", start: 4200, end: 5600, text: "Ótimo.", confidence: 0.58 },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("AssemblyAI", () => {
  it("monta o pedido com pt, diarização, modelo reserva e keyterms", () => {
    expect(assemblyLanguageCode("pt-BR")).toBe("pt");
    const body = buildAssemblyRequest("assemblyai-stt-3-7", {
      audioUrl: "https://x/a.m4a",
      language: "pt-BR",
      expectedSpeakers: 3,
      vocabulary: ["Grava Eu", "uma frase longa demais com mais de seis palavras", "Grava Eu"],
    });
    expect(body).toEqual({
      audio_url: "https://x/a.m4a",
      speech_models: ["assemblyai-stt-3-7", "universal-2"],
      language_code: "pt",
      punctuate: true,
      format_text: true,
      speaker_labels: true,
      speakers_expected: 3,
      keyterms_prompt: ["Grava Eu"],
    });
    expect(buildAssemblyRequest("universal-2", { audioUrl: "u", language: "pt-BR" }).speech_models).toEqual(["universal-2"]);
  });

  it("envia, consulta até concluir e normaliza (ms → s)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ id: COMPLETED.id, status: "queued" }))
      .mockResolvedValueOnce(jsonResponse({ id: COMPLETED.id, status: "processing" }))
      .mockResolvedValueOnce(jsonResponse(COMPLETED));
    vi.stubGlobal("fetch", fetchMock);
    const provider = createAssemblyAIProvider({ apiKey: "aai-key", pollIntervalMs: 1 });
    expect(provider).toMatchObject({ id: "assemblyai", model: "assemblyai-stt-3-7", usdPerHour: 0.23 });

    const t = await provider.transcribe({ audioUrl: "https://x/a.m4a", language: "pt-BR" });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [submitUrl, submitInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(submitUrl).toBe("https://api.assemblyai.com/v2/transcript");
    expect((submitInit.headers as Record<string, string>).authorization).toBe("aai-key");
    expect(fetchMock.mock.calls[1][0]).toBe(`https://api.assemblyai.com/v2/transcript/${COMPLETED.id}`);

    expect(t).toMatchObject({
      provider: "assemblyai",
      model: "assemblyai-stt-3-7",
      language: "pt",
      durationSeconds: 27,
      confidence: 0.93,
      isTest: false,
      requestId: COMPLETED.id,
    });
    expect(t.segments.map((s) => [s.speaker, s.start, s.end])).toEqual([
      ["A", 0.25, 1.2],
      ["B", 1.5, 4.8],
      ["A", 4.2, 5.6],
    ]);
    expect(t.segments[0].words?.[0]).toEqual({ text: "Bom", start: 0.25, end: 0.6, confidence: 0.98, speaker: "A" });
    expect(t.segments[1].flags).toEqual(["overlap"]);
    expect(t.segments[2].flags).toEqual(["overlap", "review"]);
  });

  it("status error com áudio inválido → não repetir", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ id: "x", status: "queued" }))
        .mockResolvedValueOnce(
          jsonResponse({ id: "x", status: "error", error: "File does not appear to contain audio. File type is text/html." }),
        ),
    );
    const provider = createAssemblyAIProvider({ apiKey: "k", pollIntervalMs: 1 });
    await expect(provider.transcribe({ audioUrl: "u", language: "pt-BR" })).rejects.toMatchObject({
      code: "provider_bad_audio",
      retryable: false,
    });
  });

  it("status error genérico → repetir", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse({ id: "x", status: "error", error: "Internal server error" })));
    const provider = createAssemblyAIProvider({ apiKey: "k", pollIntervalMs: 1 });
    await expect(provider.transcribe({ audioUrl: "u", language: "pt-BR" })).rejects.toMatchObject({
      code: "provider_failed",
      retryable: true,
    });
  });

  it("tempo esgotado → provider_timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ id: "x", status: "processing" })));
    const provider = createAssemblyAIProvider({ apiKey: "k", pollIntervalMs: 1, timeoutMs: 5 });
    await expect(provider.transcribe({ audioUrl: "u", language: "pt-BR" })).rejects.toMatchObject({
      code: "provider_timeout",
      retryable: true,
    });
  });

  it("respeita o cancelamento durante a espera", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ id: "x", status: "processing" }));
    vi.stubGlobal("fetch", fetchMock);
    const ctrl = new AbortController();
    const provider = createAssemblyAIProvider({ apiKey: "k", pollIntervalMs: 60_000 });
    const p = provider.transcribe({ audioUrl: "u", language: "pt-BR", signal: ctrl.signal });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("401 → chave inválida", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ error: "Authentication error, API token missing/invalid" }, 401)));
    const err = await createAssemblyAIProvider({ apiKey: "ruim" })
      .transcribe({ audioUrl: "u", language: "pt-BR" })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ code: "provider_auth", retryable: false, userMessage: "A chave do serviço de transcrição é inválida." });
  });

  it("upload de bytes devolve upload_url", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ upload_url: "https://cdn.assemblyai.com/upload/abc" }));
    vi.stubGlobal("fetch", fetchMock);
    const url = await assemblyaiUploadBytes({ apiKey: "k" }, new Uint8Array([1, 2]));
    expect(url).toBe("https://cdn.assemblyai.com/upload/abc");
    const [u, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(u).toBe("https://api.assemblyai.com/v2/upload");
    expect((init.headers as Record<string, string>)["content-type"]).toBe("application/octet-stream");
  });
});
