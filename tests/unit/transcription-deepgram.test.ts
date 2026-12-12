import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "@/lib/providers/errors";
import {
  buildDeepgramQuery,
  createDeepgramProvider,
  deepgramTranscribeBytes,
  normalizeDeepgramResponse,
  type DeepgramResponse,
} from "@/lib/transcription/deepgram";

/** Resposta no formato da documentação (developers.deepgram.com), adaptada para pt-BR. */
const SAMPLE: DeepgramResponse = {
  metadata: {
    request_id: "a847f427-4ad5-4d67-9b95-db801e58251c",
    duration: 12.5,
    models: ["30089e05-99d1-4376-b32e-c263170674af"],
  },
  results: {
    channels: [
      {
        alternatives: [
          {
            transcript: "Bom dia, pessoal. Bom dia. Vamos começar?",
            confidence: 0.97,
            words: [],
          },
        ],
      },
    ],
    utterances: [
      {
        start: 0.08,
        end: 1.2,
        confidence: 0.98,
        channel: 0,
        transcript: "Bom dia, pessoal.",
        speaker: 0,
        id: "u1",
        words: [
          { word: "bom", punctuated_word: "Bom", start: 0.08, end: 0.3, confidence: 0.99, speaker: 0, speaker_confidence: 0.8 },
          { word: "dia", punctuated_word: "dia,", start: 0.3, end: 0.6, confidence: 0.99, speaker: 0, speaker_confidence: 0.8 },
          { word: "pessoal", punctuated_word: "pessoal.", start: 0.6, end: 1.2, confidence: 0.96, speaker: 0, speaker_confidence: 0.8 },
        ],
      },
      { start: 1.5, end: 2.2, confidence: 0.95, channel: 0, transcript: "Bom dia.", speaker: 1, id: "u2" },
      { start: 2.4, end: 3.6, confidence: 0.45, channel: 0, transcript: "Vamos começar?", speaker: 1, id: "u3" },
      { start: 3.4, end: 5, confidence: 0.9, channel: 0, transcript: "Pode ser.", speaker: 0, id: "u4" },
    ],
  },
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => vi.unstubAllGlobals());

describe("Deepgram", () => {
  it("monta o pedido com nova-3, pt-BR, diarização e keyterms", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(SAMPLE));
    vi.stubGlobal("fetch", fetchMock);
    const provider = createDeepgramProvider({ apiKey: "dg-key" });
    expect(provider).toMatchObject({ id: "deepgram", model: "nova-3", usdPerHour: 0.258 });

    await provider.transcribe({
      audioUrl: "https://storage.exemplo/audio.m4a?token=x",
      language: "pt-BR",
      vocabulary: ["Grava Eu", "Grava Eu", " ", "Supabase"],
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://api.deepgram.com/v1/listen");
    expect(u.searchParams.get("model")).toBe("nova-3");
    expect(u.searchParams.get("language")).toBe("pt-BR");
    expect(u.searchParams.get("diarize_model")).toBe("latest");
    expect(u.searchParams.has("diarize")).toBe(false); // não pode ir junto com diarize_model
    expect(u.searchParams.get("smart_format")).toBe("true");
    expect(u.searchParams.get("utterances")).toBe("true");
    expect(u.searchParams.getAll("keyterm")).toEqual(["Grava Eu", "Supabase"]);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Token dg-key");
    expect(JSON.parse(init.body as string)).toEqual({ url: "https://storage.exemplo/audio.m4a?token=x" });
  });

  it("usa keywords em modelos antigos", () => {
    const q = buildDeepgramQuery("nova-2", { language: "pt-BR", vocabulary: ["Grava Eu"] });
    expect(q.getAll("keywords")).toEqual(["Grava Eu"]);
    expect(q.has("keyterm")).toBe(false);
  });

  it("normaliza falas: voz como texto, junção, revisão e sobreposição", () => {
    const t = normalizeDeepgramResponse(SAMPLE, { model: "nova-3", language: "pt-BR" });
    expect(t).toMatchObject({
      provider: "deepgram",
      model: "nova-3",
      language: "pt-BR",
      durationSeconds: 12.5,
      confidence: 0.97,
      isTest: false,
      requestId: "a847f427-4ad5-4d67-9b95-db801e58251c",
    });
    expect(t.segments.map((s) => [s.speaker, s.text])).toEqual([
      ["0", "Bom dia, pessoal."],
      ["1", "Bom dia. Vamos começar?"],
      ["0", "Pode ser."],
    ]);
    expect(t.segments[0].words?.[1]).toEqual({ text: "dia,", start: 0.3, end: 0.6, confidence: 0.99, speaker: "0" });
    expect(t.segments[1].flags).toEqual(["review"]);
    expect(t.segments[2].flags).toEqual([]); // sobreposição de 0,2 s não conta
  });

  it("sem utterances, monta trechos a partir das palavras", () => {
    const t = normalizeDeepgramResponse(
      {
        results: {
          channels: [
            {
              alternatives: [
                {
                  transcript: "Oi. Oi.",
                  words: [
                    { word: "oi", punctuated_word: "Oi.", start: 0, end: 0.3, confidence: 0.9, speaker: 0 },
                    { word: "oi", punctuated_word: "Oi.", start: 0.5, end: 0.8, confidence: 0.9, speaker: 1 },
                  ],
                },
              ],
            },
          ],
        },
      },
      { model: "nova-3", language: "pt-BR" },
    );
    expect(t.segments.map((s) => s.speaker)).toEqual(["0", "1"]);
    expect(t.durationSeconds).toBeNull();
  });

  it("envia bytes direto com o tipo do arquivo", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(SAMPLE));
    vi.stubGlobal("fetch", fetchMock);
    await deepgramTranscribeBytes({ apiKey: "k" }, new Uint8Array([1, 2, 3]), "audio/mp4", { language: "pt-BR" });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("audio/mp4");
    expect(init.body).toBeInstanceOf(Uint8Array);
  });

  describe("erros", () => {
    const provider = createDeepgramProvider({ apiKey: "k" });
    const input = { audioUrl: "https://x/a.m4a", language: "pt-BR" };

    async function errorFor(res: Response | Error): Promise<ProviderError> {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          if (res instanceof Error) throw res;
          return res;
        }),
      );
      const err = await provider.transcribe(input).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ProviderError);
      return err as ProviderError;
    }

    it("401/403 → chave inválida, não repetir", async () => {
      for (const status of [401, 403]) {
        const err = await errorFor(jsonResponse({ err_code: "INVALID_AUTH", err_msg: "Invalid credentials." }, status));
        expect(err).toMatchObject({
          code: "provider_auth",
          retryable: false,
          status,
          userMessage: "A chave do serviço de transcrição é inválida.",
        });
      }
    });

    it("429, 5xx e falha de rede → repetir", async () => {
      expect(await errorFor(jsonResponse({ err_msg: "Too many requests" }, 429))).toMatchObject({ code: "provider_rate_limited", retryable: true });
      expect(await errorFor(new Response("bad gateway", { status: 502 }))).toMatchObject({ code: "provider_unavailable", retryable: true });
      expect(await errorFor(new TypeError("fetch failed"))).toMatchObject({ code: "provider_network", retryable: true });
    });

    it("400 com áudio não suportado → não repetir", async () => {
      const err = await errorFor(
        jsonResponse({ err_code: "Bad Request", err_msg: "Bad Request: failed to process audio: corrupt or unsupported data" }, 400),
      );
      expect(err).toMatchObject({ code: "provider_bad_audio", retryable: false, status: 400 });
      expect(err.userMessage).toMatch(/não conseguiu ler este áudio/);
    });

    it("cancelamento é repassado como está", async () => {
      const ctrl = new AbortController();
      ctrl.abort();
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          throw new DOMException("aborted", "AbortError");
        }),
      );
      await expect(provider.transcribe({ ...input, signal: ctrl.signal })).rejects.toMatchObject({ name: "AbortError" });
    });
  });
});
