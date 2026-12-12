import { describe, expect, it } from "vitest";
import {
  getTranscriptionProvider,
  resolveTranscriptionProviderId,
  transcriptionConfigStatus,
} from "@/lib/transcription";

describe("getTranscriptionProvider", () => {
  it("sem nenhuma chave → null", () => {
    expect(getTranscriptionProvider({})).toBeNull();
    expect(resolveTranscriptionProviderId({})).toBeNull();
  });

  it("padrão: Deepgram quando há DEEPGRAM_API_KEY (mesmo com as duas chaves)", () => {
    const p = getTranscriptionProvider({ DEEPGRAM_API_KEY: "dg", ASSEMBLYAI_API_KEY: "aai" });
    expect(p?.id).toBe("deepgram");
    expect(p?.model).toBe("nova-3");
  });

  it("padrão: AssemblyAI quando só há ASSEMBLYAI_API_KEY", () => {
    const p = getTranscriptionProvider({ ASSEMBLYAI_API_KEY: "aai" });
    expect(p?.id).toBe("assemblyai");
    expect(p?.model).toBe("assemblyai-stt-3-7");
  });

  it("chaves só com espaços contam como ausentes", () => {
    expect(getTranscriptionProvider({ DEEPGRAM_API_KEY: "  " })).toBeNull();
  });

  it("TRANSCRIPTION_PROVIDER escolhe o provedor (sem diferenciar maiúsculas)", () => {
    const p = getTranscriptionProvider({
      TRANSCRIPTION_PROVIDER: "AssemblyAI",
      DEEPGRAM_API_KEY: "dg",
      ASSEMBLYAI_API_KEY: "aai",
    });
    expect(p?.id).toBe("assemblyai");
  });

  it("provedor escolhido sem a chave correspondente → null", () => {
    expect(getTranscriptionProvider({ TRANSCRIPTION_PROVIDER: "deepgram", ASSEMBLYAI_API_KEY: "aai" })).toBeNull();
  });

  it("valor desconhecido em TRANSCRIPTION_PROVIDER → null", () => {
    expect(getTranscriptionProvider({ TRANSCRIPTION_PROVIDER: "whisper", DEEPGRAM_API_KEY: "dg" })).toBeNull();
  });

  it("modelos configuráveis por DEEPGRAM_MODEL e ASSEMBLYAI_MODEL", () => {
    expect(getTranscriptionProvider({ DEEPGRAM_API_KEY: "dg", DEEPGRAM_MODEL: "nova-3-multilingual" })?.model).toBe(
      "nova-3-multilingual",
    );
    expect(getTranscriptionProvider({ ASSEMBLYAI_API_KEY: "aai", ASSEMBLYAI_MODEL: "universal-2" })?.model).toBe(
      "universal-2",
    );
  });

  it("fixture só com ALLOW_TEST_PROVIDERS=1", () => {
    expect(getTranscriptionProvider({ TRANSCRIPTION_PROVIDER: "fixture" })).toBeNull();
    expect(getTranscriptionProvider({ TRANSCRIPTION_PROVIDER: "fixture", ALLOW_TEST_PROVIDERS: "true" })).toBeNull();
    const p = getTranscriptionProvider({ TRANSCRIPTION_PROVIDER: "fixture", ALLOW_TEST_PROVIDERS: "1" });
    expect(p?.id).toBe("fixture");
  });

  it("fixture nunca é escolhido automaticamente", () => {
    expect(getTranscriptionProvider({ ALLOW_TEST_PROVIDERS: "1" })).toBeNull();
  });
});

describe("transcriptionConfigStatus", () => {
  it("nada configurado", () => {
    const s = transcriptionConfigStatus({});
    expect(s).toMatchObject({ provider: null, ready: false, isTest: false });
    expect(s.missing).toEqual(["DEEPGRAM_API_KEY", "ASSEMBLYAI_API_KEY"]);
    expect(s.messages[0]).toMatch(/Nenhum serviço de transcrição/);
  });

  it("Deepgram pronto", () => {
    expect(transcriptionConfigStatus({ DEEPGRAM_API_KEY: "dg" })).toEqual({
      provider: "deepgram",
      ready: true,
      isTest: false,
      missing: [],
      messages: [],
    });
  });

  it("AssemblyAI escolhido sem chave", () => {
    const s = transcriptionConfigStatus({ TRANSCRIPTION_PROVIDER: "assemblyai", DEEPGRAM_API_KEY: "dg" });
    expect(s).toMatchObject({ provider: "assemblyai", ready: false, missing: ["ASSEMBLYAI_API_KEY"] });
  });

  it("valor desconhecido", () => {
    const s = transcriptionConfigStatus({ TRANSCRIPTION_PROVIDER: "whisper" });
    expect(s.ready).toBe(false);
    expect(s.provider).toBeNull();
    expect(s.messages[0]).toMatch(/não é reconhecido/);
  });

  it("fixture sem permissão e com permissão", () => {
    const blocked = transcriptionConfigStatus({ TRANSCRIPTION_PROVIDER: "fixture" });
    expect(blocked).toMatchObject({ provider: "fixture", ready: false, isTest: true, missing: ["ALLOW_TEST_PROVIDERS"] });
    const ok = transcriptionConfigStatus({ TRANSCRIPTION_PROVIDER: "fixture", ALLOW_TEST_PROVIDERS: "1" });
    expect(ok).toMatchObject({ provider: "fixture", ready: true, isTest: true, missing: [] });
    expect(ok.messages.join(" ")).toMatch(/TESTE/);
  });

  it("status e getTranscriptionProvider concordam", () => {
    const envs = [
      {},
      { DEEPGRAM_API_KEY: "dg" },
      { ASSEMBLYAI_API_KEY: "aai" },
      { TRANSCRIPTION_PROVIDER: "deepgram" },
      { TRANSCRIPTION_PROVIDER: "fixture" },
      { TRANSCRIPTION_PROVIDER: "fixture", ALLOW_TEST_PROVIDERS: "1" },
      { TRANSCRIPTION_PROVIDER: "x", DEEPGRAM_API_KEY: "dg" },
    ];
    for (const env of envs) {
      expect(transcriptionConfigStatus(env).ready).toBe(getTranscriptionProvider(env) !== null);
    }
  });
});
