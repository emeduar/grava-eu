import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { buildTranscriptBundle, safeFileName } from "@/lib/export/transcript-batch";
import { filterHref, readFilterParams, toMeetingFilters, zoneOffset } from "@/lib/meeting-filters";
import {
  detectImportFormat,
  formatCueTime,
  formatTranscript,
  parseTimestamp,
  parseTranscript,
  splitSpeaker,
} from "@/lib/transcript/formats";

describe("importar transcrição pronta", () => {
  it("reconhece o formato pela extensão ou pelo conteúdo", () => {
    expect(detectImportFormat("reuniao.srt", "")).toBe("srt");
    expect(detectImportFormat("legenda.VTT", "")).toBe("vtt");
    expect(detectImportFormat("sem-extensao", "WEBVTT\n\n00:00.000 --> 00:01.000\nOi")).toBe("vtt");
    expect(detectImportFormat("dados", '{"segments": []}')).toBe("json");
    expect(detectImportFormat("x", "1\n00:00:01,000 --> 00:00:02,000\nOi")).toBe("srt");
    expect(detectImportFormat("vazio", "   ")).toBeNull();
  });

  it("lê horários em vários formatos", () => {
    expect(parseTimestamp("01:02:03,450")).toBeCloseTo(3723.45);
    expect(parseTimestamp("02:03.5")).toBeCloseTo(123.5);
    expect(parseTimestamp("1:02:03")).toBe(3723);
    expect(parseTimestamp("99:99")).toBeNull();
    expect(parseTimestamp("abc")).toBeNull();
  });

  it("separa o nome de quem fala", () => {
    expect(splitSpeaker("Ana: bom dia")).toEqual({ speaker: "Ana", text: "bom dia" });
    expect(splitSpeaker("<v João Silva>Tudo certo</v>")).toEqual({ speaker: "João Silva", text: "Tudo certo" });
    expect(splitSpeaker("12: começamos").speaker).toBeNull();
    expect(splitSpeaker("Isto é uma frase longa demais para ser nome de alguém: texto").speaker).toBeNull();
  });

  it("importa SRT juntando blocos quebrados da mesma fala", () => {
    const srt = "1\n00:00:01,000 --> 00:00:02,000\nAna: Vamos começar\n\n2\n00:00:02,100 --> 00:00:03,000\na reunião agora.\n\n3\n00:00:05,000 --> 00:00:06,000\nBruno: Ok.\n";
    const r = parseTranscript(srt, "srt");
    expect(r.warnings).toEqual([]);
    expect(r.segments).toHaveLength(2);
    expect(r.segments[0]).toMatchObject({ speaker: "Ana", start: 1, end: 3, text: "Vamos começar a reunião agora." });
    expect(r.segments[1]).toMatchObject({ speaker: "Bruno", text: "Ok." });
  });

  it("importa VTT com marcação de voz e ignora cabeçalhos", () => {
    const vtt = "WEBVTT\n\nNOTE comentário\n\n00:00.000 --> 00:02.000\n<v Carla>Olá <b>pessoal</b></v>\n";
    const r = parseTranscript(vtt, "vtt");
    expect(r.segments).toEqual([{ start: 0, end: 2, speaker: "Carla", text: "Olá pessoal" }]);
  });

  it("importa TXT sem horários estimando o tempo e avisando", () => {
    const r = parseTranscript("Ana: um dois três quatro cinco\ncontinua a fala\nBruno: certo", "txt");
    expect(r.segments).toHaveLength(2);
    expect(r.segments[0].text).toBe("um dois três quatro cinco continua a fala");
    expect(r.segments[1].start).toBeGreaterThan(r.segments[0].start);
    expect(r.warnings[0]).toMatch(/estimados/);
  });

  it("importa TXT com horários no começo da linha", () => {
    const r = parseTranscript("[00:00:05] Ana: oi\n[00:00:09] Bruno: olá", "txt");
    expect(r.warnings).toEqual([]);
    expect(r.segments.map((s) => s.start)).toEqual([5, 9]);
    expect(r.segments[0].end).toBeLessThanOrEqual(9);
  });

  it("importa JSON do AssemblyAI (milissegundos) e do Deepgram (segundos)", () => {
    const aai = parseTranscript(JSON.stringify({ utterances: [{ start: 1500, end: 3000, speaker: "A", text: "Bom dia" }] }), "json");
    expect(aai.segments[0]).toMatchObject({ start: 1.5, end: 3, speaker: "A" });
    const dg = parseTranscript(JSON.stringify({ results: { utterances: [{ start: 2, end: 4, speaker: 0, transcript: "Oi" }] } }), "json");
    expect(dg.segments[0]).toMatchObject({ start: 2, end: 4, speaker: "Participante 1", text: "Oi" });
  });

  it("avisa quando o JSON está quebrado ou sem falas", () => {
    expect(parseTranscript("{oops", "json").warnings[0]).toMatch(/erro de formato/);
    expect(parseTranscript('{"foo": 1}', "json").warnings[0]).toMatch(/lista de falas/);
  });
});

describe("exportar transcrição", () => {
  const segs = [
    { start: 0, end: 2.5, speaker: "Ana", text: "Bom dia" },
    { start: 3725.5, end: 3727, speaker: "Bruno", text: "=SOMA(A1)" },
  ];
  const meta = { title: "Reunião", date: "2026-12-12" };

  it("formata horários de legenda", () => {
    expect(formatCueTime(3725.5, ",")).toBe("01:02:05,500");
    expect(formatCueTime(0, ".")).toBe("00:00:00.000");
  });

  it("gera SRT e VTT que podem ser lidos de volta", () => {
    for (const f of ["srt", "vtt"] as const) {
      const back = parseTranscript(formatTranscript(f, segs, meta), f);
      expect(back.segments.map((s) => s.speaker)).toEqual(["Ana", "Bruno"]);
      expect(back.segments[1].start).toBeCloseTo(3725.5);
    }
  });

  it("protege o CSV contra fórmulas e usa ; como separador", () => {
    const csv = formatTranscript("csv", segs, meta);
    expect(csv.startsWith("﻿inicio;fim")).toBe(true);
    expect(csv).toContain("'=SOMA(A1)");
  });

  it("gera JSON e TXT legíveis", () => {
    expect(JSON.parse(formatTranscript("json", segs, meta)).segments).toHaveLength(2);
    expect(formatTranscript("txt", segs, meta)).toContain("[1:02:05] Bruno: =SOMA(A1)");
  });
});

describe("exportação em lote", () => {
  it("cria nomes de arquivo seguros", () => {
    expect(safeFileName("Reunião: Cliente/Ação?", "2026-12-12T10:00:00Z")).toBe("2026-12-12_Reuniao-Cliente-Acao");
    expect(safeFileName("***", null)).toBe("conversa");
  });

  it("devolve um arquivo só para uma conversa e um zip sem nomes repetidos para várias", () => {
    const item = { meta: { title: "Reunião", date: "2026-12-12" }, segments: [{ start: 0, end: 1, speaker: "Ana", text: "Oi" }] };
    const one = buildTranscriptBundle([item], "txt");
    expect(one.zipped).toBe(false);
    expect(one.filename).toBe("2026-12-12_Reuniao.txt");
    const many = buildTranscriptBundle([item, item], "md");
    expect(many.zipped).toBe(true);
    const files = unzipSync(many.body);
    expect(Object.keys(files).sort()).toEqual(["2026-12-12_Reuniao-2.md", "2026-12-12_Reuniao.md"]);
    expect(strFromU8(files["2026-12-12_Reuniao.md"])).toContain("# Reunião");
  });
});

describe("filtros da lista de conversas", () => {
  it("lê só filtros válidos da URL", () => {
    expect(readFilterParams({ q: " contrato ", view: "lixo", sort: "title", from: "2026-01-01", to: "ontem", page: "2" })).toEqual({
      q: "contrato",
      sort: "title",
      from: "2026-01-01",
      page: "2",
    });
  });

  it("converte em filtros do banco com fuso e paginação", () => {
    const f = toMeetingFilters({ q: "x", from: "2026-01-01", page: "3" }, "-03:00");
    expect(f).toMatchObject({ q: "x", sort: "relevance", from: "2026-01-01T00:00:00-03:00", offset: 60, view: "active" });
  });

  it("monta links que voltam para a página 1 ao mudar um filtro", () => {
    expect(filterHref({ q: "a", page: "4" }, { tag: "t1" })).toBe("/meetings?q=a&tag=t1");
    expect(filterHref({ q: "a" }, { page: "2" })).toBe("/meetings?q=a&page=2");
    expect(filterHref({ view: "active" }, {})).toBe("/meetings");
  });

  it("calcula o deslocamento do fuso", () => {
    expect(zoneOffset("America/Sao_Paulo", new Date("2026-06-01T12:00:00Z"))).toBe("-03:00");
    expect(zoneOffset("UTC")).toBe("+00:00");
  });
});
