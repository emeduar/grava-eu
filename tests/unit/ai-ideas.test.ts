// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  analyzeIdeas,
  buildIdeasMessages,
  groupIdeasByTheme,
  isStoredIdeas,
  renderIdeasMarkdown,
  sanitizeIdeas,
  type AnalysisInput,
  type IdeasAnalysis,
} from "@/lib/ai";
import { createFixtureProvider } from "@/lib/ai/fixture";
import { buildOpenAiRequestBody } from "@/lib/ai/openai";
import { parseCaptureMode } from "@/lib/capture-modes";

function input(texts: string[]): AnalysisInput {
  return {
    meetingTitle: "Ideias de 20/12 às 15h00",
    meetingStartedAt: "2026-12-20T18:00:00Z",
    timeZone: "America/Sao_Paulo",
    durationSeconds: 60,
    template: "formal",
    speakers: [{ id: "v1", name: "Participante 1", isIdentified: false }],
    segments: texts.map((text, i) => ({ id: `s${i + 1}`, start: i * 10, end: i * 10 + 9, speakerId: "v1", text })),
    userNotes: [],
  };
}

const IN = input([
  "Quero criar um aplicativo para vender bolo de pote no bairro.",
  "Preciso conversar com a padaria da esquina sobre parceria.",
  "Também pensei em escrever um livro sobre a história da minha avó.",
]);

describe("modo Ideias", () => {
  it("monta o pedido com as regras de não inventar e a transcrição", () => {
    const { system, user } = buildIdeasMessages(IN);
    expect(system).toContain("Não acrescente ideias");
    expect(user).toContain("[s2 00:00:10] Preciso conversar com a padaria");
  });

  it("usa o formato de ideias no pedido à OpenAI", () => {
    const body = buildOpenAiRequestBody(IN, { model: "gpt-5", kind: "ideas" }) as {
      text: { format: { name: string; schema: { properties: Record<string, unknown> } } };
    };
    expect(body.text.format.name).toBe("ideas_analysis");
    expect(Object.keys(body.text.format.schema.properties)).toEqual(["titulo", "resumo", "ideias", "temas"]);
    const meeting = buildOpenAiRequestBody(IN, { model: "gpt-5" }) as { text: { format: { name: string } } };
    expect(meeting.text.format.name).toBe("meeting_analysis");
  });

  it("remove ideias sem trecho real e temas que sobraram", () => {
    const raw: IdeasAnalysis = {
      titulo: " Ideias ",
      resumo: "Duas ideias.",
      ideias: [
        {
          titulo: "App de bolo",
          descricao: "Vender bolo.",
          tema: "Negócio",
          proximo_passo: " ",
          evidencias: ["s1", "s99"],
        },
        { titulo: "Inventada", descricao: "Nunca dita.", tema: "Viagem", proximo_passo: null, evidencias: ["s42"] },
      ],
      temas: ["Negócio", "Viagem", "Negócio"],
    };
    const { analysis, warnings } = sanitizeIdeas(raw, IN);
    expect(analysis.ideias).toHaveLength(1);
    expect(analysis.ideias[0].evidencias).toEqual(["s1"]);
    expect(analysis.ideias[0].proximo_passo).toBeNull();
    expect(analysis.temas).toEqual(["Negócio"]);
    expect(analysis.titulo).toBe("Ideias");
    expect(warnings).toHaveLength(1);
  });

  it("provedor de teste gera ideias ligadas às falas", async () => {
    const res = await analyzeIdeas(createFixtureProvider(), IN);
    expect(res.isTest).toBe(true);
    expect(res.analysis.ideias).toHaveLength(3);
    expect(res.analysis.ideias[1].proximo_passo).toContain("conversar com a padaria");
    expect(res.analysis.ideias.map((i) => i.tema)).toEqual(["Negócio", "Geral", "Escrita"]);
    const groups = groupIdeasByTheme(res.analysis);
    expect(groups.map((g) => g.tema)).toEqual(["Negócio", "Geral", "Escrita"]);
  });

  it("gera o texto para copiar, agrupado por tema", async () => {
    const { analysis } = await analyzeIdeas(createFixtureProvider(), IN);
    const md = renderIdeasMarkdown(analysis, { isTest: true });
    expect(md).toContain("## Negócio");
    expect(md).toContain("Próximo passo: conversar com a padaria");
    expect(md.startsWith("> Documento de TESTE")).toBe(true);
  });

  it("reconhece o conteúdo guardado e o modo da URL", () => {
    expect(isStoredIdeas({ modo: "ideias", ideias: [] })).toBe(true);
    expect(isStoredIdeas({ resumo_rapido: "x" })).toBe(false);
    expect(parseCaptureMode("ideias")).toBe("ideas");
    expect(parseCaptureMode("reuniao")).toBe("meeting");
    expect(parseCaptureMode("diario")).toBeNull();
  });
});
