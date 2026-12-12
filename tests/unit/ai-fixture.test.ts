// @vitest-environment node
import { describe, expect, it } from "vitest";
import { analyzeMeeting, sanitizeAnalysis, type AnalysisInput } from "@/lib/ai";
import { createFixtureProvider } from "@/lib/ai/fixture";
import { buildFixtureSegments } from "@/lib/transcription/fixture";

// Quarta-feira, 09/12/2026, 10h00 em São Paulo.
const MEETING_ISO = "2026-12-09T13:00:00Z";

/** Transcrição de teste (lib/transcription/fixture.ts) no formato da análise. */
function fixtureInput(): AnalysisInput {
  const segments = buildFixtureSegments(180);
  return {
    meetingTitle: "Proposta comercial",
    meetingStartedAt: MEETING_ISO,
    timeZone: "America/Sao_Paulo",
    durationSeconds: 180,
    template: "formal",
    speakers: [
      { id: "v1", name: "Ana Souza", isIdentified: true },
      { id: "v2", name: "Mariana Silva", isIdentified: true },
      { id: "v3", name: "Participante 3", isIdentified: false },
    ],
    segments: segments.map((s, i) => ({
      id: `s${i + 1}`,
      start: s.start,
      end: s.end,
      speakerId: s.speaker != null ? `v${Number(s.speaker) + 1}` : null,
      text: s.text,
    })),
    userNotes: [{ offsetSeconds: 60, body: "Cliente sensível a preço." }],
  };
}

describe("provedor de IA de teste (fixture)", () => {
  it("é marcado como teste", () => {
    const p = createFixtureProvider();
    expect(p.isTest).toBe(true);
    expect(p.id).toBe("fixture");
  });

  it("extrai decisão, tarefas, valor e pergunta da transcrição de teste", async () => {
    const input = fixtureInput();
    const { analysis } = await createFixtureProvider().generateAnalysis(input);

    const decisions = analysis.decisoes.filter((d) => d.tipo === "decisao");
    expect(decisions).toHaveLength(1);
    expect(decisions[0].descricao).toMatch(/revisar a proposta comercial e separar o suporte/i);
    expect(decisions[0].evidencias).toEqual(["s11"]);
    expect(analysis.ata.deliberacoes.map((d) => d.descricao)).toEqual([decisions[0].descricao]);
    // "Talvez..." é sugestão, nunca decisão.
    expect(analysis.decisoes.some((d) => d.tipo === "sugestao" && /talvez/i.test(d.descricao))).toBe(true);

    const contrato = analysis.tarefas.find((t) => /enviar o contrato/i.test(t.titulo));
    expect(contrato).toBeDefined();
    expect(contrato!.responsavel).toBe("Mariana Silva");
    expect(contrato!.responsavel_speaker).toBe("v2");
    expect(contrato!.prazo_texto).toMatch(/sexta/);
    expect(contrato!.prazo_data).toBe("2026-12-11");
    expect(contrato!.evidencias).toEqual(["s12"]);

    const semDono = analysis.tarefas.find((t) => /revisar o or[cç]amento/i.test(t.titulo));
    expect(semDono).toBeDefined();
    expect(semDono!.responsavel).toBeNull();
    expect(semDono!.responsavel_speaker).toBeNull();
    expect(semDono!.prazo_texto).toBeNull();
    expect(semDono!.prazo_data).toBeNull();
    expect(analysis.informacoes_incompletas.some((i) => /respons[aá]vel n[aã]o definido/i.test(i.descricao))).toBe(
      true,
    );

    expect(analysis.valores_financeiros.map((v) => v.valor)).toEqual(["R$ 12 mil"]);
    expect(analysis.valores_financeiros[0].evidencias).toEqual(["s3"]);

    expect(analysis.perguntas_sem_resposta.some((q) => /matriz ou com a filial/.test(q.descricao))).toBe(true);
    expect(analysis.riscos.length).toBeGreaterThan(0);
    expect(analysis.proxima_reuniao.evidencias).toEqual(["s16"]);
    // Nada inventado: sem objetivo, local ou encerramento ditos.
    expect(analysis.ata.objetivo).toBeNull();
    expect(analysis.ata.local_plataforma).toBeNull();
    // Rótulo provisório nunca vira responsável.
    expect(analysis.tarefas.every((t) => t.responsavel !== "Participante 3")).toBe(true);
  });

  it("todas as evidências existem na transcrição", async () => {
    const input = fixtureInput();
    const ids = new Set(input.segments.map((s) => s.id));
    const { analysis } = await createFixtureProvider().generateAnalysis(input);
    const all: string[] = [];
    JSON.stringify(analysis, (k, v) => {
      if (k === "evidencias") all.push(...(v as string[]));
      return v;
    });
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((id) => ids.has(id))).toBe(true);
  });

  it("sanitizeAnalysis não altera o resultado do fixture", async () => {
    const input = fixtureInput();
    const { analysis } = await createFixtureProvider().generateAnalysis(input);
    const result = sanitizeAnalysis(analysis, input);
    expect(result.warnings).toEqual([]);
    expect(result.analysis).toEqual(analysis);
  });

  it("analyzeMeeting devolve análise, modelo e marcação de teste", async () => {
    const result = await analyzeMeeting(createFixtureProvider(), fixtureInput());
    expect(result.provider).toBe("fixture");
    expect(result.model).toBe("fixture-v1");
    expect(result.isTest).toBe(true);
    expect(result.warnings).toEqual([]);
    expect(result.usage).toBeNull();
    expect(result.analysis.tarefas.length).toBeGreaterThanOrEqual(2);
  });

  it("respeita cancelamento", async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(createFixtureProvider().generateAnalysis(fixtureInput(), { signal: ctrl.signal })).rejects.toThrow();
  });

  it("transcrição vazia não quebra e não inventa itens", async () => {
    const input = { ...fixtureInput(), segments: [] };
    const { analysis } = await createFixtureProvider().generateAnalysis(input);
    expect(analysis.tarefas).toEqual([]);
    expect(analysis.decisoes).toEqual([]);
    expect(analysis.valores_financeiros).toEqual([]);
    expect(sanitizeAnalysis(analysis, input).warnings).toEqual([]);
  });
});
