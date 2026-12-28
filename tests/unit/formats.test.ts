import { describe, expect, it } from "vitest";
import {
  dateFromFilename,
  detectSource,
  formatBytes,
  normalizeMime,
  titleFromFilename,
  uploadErrorMessage,
  validateFile,
} from "@/lib/media/formats";
import { isProcessingActive, jobStatusText, meetingStatusText } from "@/lib/meeting-status";

const limits = { maxFileBytes: 1024 ** 3, maxDurationSeconds: 4 * 3600, maxBatchFiles: 50 };

describe("formatos de importação", () => {
  it("normaliza o tipo pelo nome quando o navegador não informa", () => {
    expect(normalizeMime("PTT-20241210-WA0001.opus", "")).toBe("audio/ogg");
    expect(normalizeMime("gravacao.m4a", "application/octet-stream")).toBe("audio/mp4");
    expect(normalizeMime("reuniao.MP3", "")).toBe("audio/mpeg");
    expect(normalizeMime("zoom.mov", "")).toBe("video/quicktime");
    expect(normalizeMime("sem-extensao", "audio/x-m4a")).toBe("audio/mp4");
    expect(normalizeMime("planilha.txt", "text/plain")).toBeNull();
    expect(normalizeMime("auth.spec.ts", "video/mp2t")).toBeNull();
    expect(normalizeMime("arquivo.exe", "audio/ogg")).toBeNull();
  });

  it("detecta a origem pelo nome do arquivo", () => {
    expect(detectSource("PTT-20241210-WA0001.opus")).toBe("whatsapp");
    expect(detectSource("AUD-20240101-WA0003.opus")).toBe("whatsapp");
    expect(detectSource("WhatsApp Audio 2024-12-10.ogg")).toBe("whatsapp");
    expect(detectSource("Call recording Joao_20241210_143000.m4a")).toBe("phone_call");
    expect(detectSource("Gravação de chamada 123.m4a")).toBe("phone_call");
    expect(detectSource("GMT20241210-140000_Recording.mp4")).toBe("video_call");
    expect(detectSource("Gravação 2024-12-10.m4a")).toBe("voice_recorder");
    expect(detectSource("minha-reuniao.mp3")).toBe("device");
  });

  it("lê a data original do nome quando existe", () => {
    expect(dateFromFilename("PTT-20241210-WA0001.opus")?.getFullYear()).toBe(2024);
    const d = dateFromFilename("Call recording Joao_20241210_143000.m4a");
    expect([d?.getMonth(), d?.getDate(), d?.getHours(), d?.getMinutes()]).toEqual([11, 10, 14, 30]);
    expect(dateFromFilename("reuniao.mp3")).toBeNull();
  });

  it("gera títulos amigáveis", () => {
    expect(titleFromFilename("PTT-20241210-WA0001.opus", "whatsapp")).toBe("Áudio do WhatsApp");
    expect(titleFromFilename("reuniao-cliente_acme.mp3", "device")).toBe("Reuniao cliente acme");
  });

  it("valida tipo e tamanho conforme o plano", () => {
    expect(validateFile({ name: "a.mp3", type: "audio/mpeg", size: 10 }, limits)).toEqual({
      ok: true,
      mime: "audio/mpeg",
    });
    expect(validateFile({ name: "a.mp3", type: "audio/mpeg", size: 0 }, limits).ok).toBe(false);
    expect(validateFile({ name: "a.mp3", type: "audio/mpeg", size: 2 * 1024 ** 3 }, limits).ok).toBe(false);
    expect(validateFile({ name: "a.pdf", type: "application/pdf", size: 10 }, limits).ok).toBe(false);
  });

  it("formata tamanhos e mensagens de erro", () => {
    expect(formatBytes(1536)).toBe("1,5 KB");
    expect(formatBytes(1024 ** 3)).toBe("1 GB");
    expect(uploadErrorMessage("storage_full")).toMatch(/espaço/);
    expect(uploadErrorMessage("qualquer")).toMatch(/Tente de novo/);
  });
});

describe("status do processamento", () => {
  it("distingue a análise de uma transcrição importada da espera pela transcrição do áudio", () => {
    expect(meetingStatusText("queued", "transcript").label).toBe("Gerando documentos");
    expect(meetingStatusText("queued", "meeting", "ready").label).toBe("Áudio pronto");
    expect(meetingStatusText("queued", "meeting").label).toBe("Aguardando transcrição");
  });
  it("explica quando falta ligar o serviço", () => {
    expect(jobStatusText("transcribe", "queued", { transcription: false, ai: false })).toMatch(/falta a chave/);
    expect(jobStatusText("summarize", "queued", { transcription: true, ai: false })).toMatch(/IA/);
    expect(jobStatusText("transcribe", "queued", { transcription: true, ai: true })).toBe("Na fila");
    expect(jobStatusText("extract_audio", "awaiting_quota")).toMatch(/cota/);
  });
  it("atualiza a tela só enquanto há trabalho que vai andar", () => {
    expect(
      isProcessingActive([{ kind: "transcribe", status: "queued" }], { transcription: true, ai: false }),
    ).toBe(true);
    expect(isProcessingActive([{ kind: "summarize", status: "running" }])).toBe(true);
    expect(isProcessingActive([{ kind: "extract_audio", status: "running" }])).toBe(true);
    expect(
      isProcessingActive([
        { kind: "extract_audio", status: "succeeded" },
        { kind: "transcribe", status: "queued" },
      ]),
    ).toBe(false);
  });
});
