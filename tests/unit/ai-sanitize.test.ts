// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sanitizeAnalysis } from "@/lib/ai/sanitize";
import type { AnalysisInput, AnalysisTask, MeetingAnalysis } from "@/lib/ai/schema";

// Quarta-feira, 09/12/2026, 10h00 em São Paulo.
const INPUT: AnalysisInput = {
  meetingTitle: "Reunião de teste",
  meetingStartedAt: "2026-12-09T13:00:00Z",
  timeZone: "America/Sao_Paulo",
  durationSeconds: 600,
  template: "formal",
  speakers: [
    { id: "v1", name: "Ana Souza", isIdentified: true },
    { id: "v2", name: "Mariana Silva", isIdentified: true },
    { id: "v3", name: "", isIdentified: false },
  ],
  segments: [
    { id: "s1", start: 0, end: 5, speakerId: "v1", text: "Fica decidido: vamos revisar a proposta." },
    { id: "s2", start: 5, end: 10, speakerId: "v2", text: "Eu vou enviar o contrato até sexta-feira." },
    { id: "s3", start: 10, end: 15, speakerId: "v3", text: "O orçamento ficou em R$ 12 mil." },
    { id: "s4", start: 15, end: 20, speakerId: "v3", text: "Alguém precisa revisar o orçamento final." },
  ],
  userNotes: [],
};

function emptyAnalysis(): MeetingAnalysis {
  return {
    titulo: "Teste",
    resumo_rapido: "Resumo.",
    resumo_executivo: "Resumo.",
    resumo_detalhado: "Resumo.",
    principais_assuntos: [],
    decisoes: [],
    pendencias: [],
    tarefas: [],
    riscos: [],
    oportunidades: [],
    perguntas_sem_resposta: [],
    proximos_passos: [],
    compromissos: [],
    valores_financeiros: [],
    contradicoes: [],
    informacoes_incompletas: [],
    rascunho_email: { assunto: "a", corpo: "b" },
    proxima_reuniao: { sugestao: null, data_texto: null, evidencias: [] },
    palavras_chave: [],
    categorias: [],
    etiquetas: [],
    ata: { objetivo: null, pauta: [], local_plataforma: null, deliberacoes: [], encerramento: null },
    plano_5w2h: [],
  };
}

function task(over: Partial<AnalysisTask>): AnalysisTask {
  return {
    titulo: "Enviar contrato",
    descricao: null,
    responsavel: "Mariana Silva",
    responsavel_speaker: "v2",
    prazo_texto: "até sexta-feira",
    prazo_data: "2026-12-11",
    prioridade: null,
    evidencias: ["s2"],
    ...over,
  };
}

describe("sanitizeAnalysis — conferência de 'não inventar'", () => {
  it("mantém item correto sem avisos", () => {
    const a = { ...emptyAnalysis(), tarefas: [task({})] };
    const { analysis, warnings } = sanitizeAnalysis(a, INPUT);
    expect(warnings).toEqual([]);
    expect(analysis.tarefas).toEqual([task({})]);
  });

  it("descarta ids de evidência inexistentes e remove itens sem evidência válida", () => {
    const a: MeetingAnalysis = {
      ...emptyAnalysis(),
      decisoes: [
        { descricao: "Revisar a proposta", tipo: "decisao", evidencias: ["s1", "s99", "s1"] },
        { descricao: "Contratar mais 3 pessoas", tipo: "decisao", evidencias: ["s42"] },
      ],
      riscos: [{ descricao: "Risco", evidencias: ["x1"] }],
      tarefas: [task({ evidencias: ["s77"] })],
    };
    const { analysis, warnings } = sanitizeAnalysis(a, INPUT);
    expect(analysis.decisoes).toEqual([{ descricao: "Revisar a proposta", tipo: "decisao", evidencias: ["s1"] }]);
    expect(analysis.tarefas).toEqual([]);
    expect(analysis.riscos[0].evidencias).toEqual([]);
    expect(warnings.some((w) => w.includes("Contratar mais 3 pessoas"))).toBe(true);
    expect(warnings.some((w) => w.startsWith("Tarefa"))).toBe(true);
  });

  it("remove responsável inventado e voz que não fala na evidência", () => {
    const a = {
      ...emptyAnalysis(),
      tarefas: [task({ responsavel: "Carlos Pereira", responsavel_speaker: "v1" })],
      compromissos: [{ descricao: "Enviar contrato", pessoa: "Roberto", evidencias: ["s2"] }],
      plano_5w2h: [
        {
          what: "Enviar contrato",
          why: null,
          where: null,
          when: null,
          who: "Joana",
          how: null,
          how_much: null,
          evidencias: ["s2"],
        },
      ],
    };
    const { analysis, warnings } = sanitizeAnalysis(a, INPUT);
    expect(analysis.tarefas[0].responsavel).toBeNull();
    expect(analysis.tarefas[0].responsavel_speaker).toBeNull();
    expect(analysis.compromissos[0].pessoa).toBeNull();
    expect(analysis.plano_5w2h[0].who).toBeNull();
    expect(warnings.some((w) => w.includes("Carlos Pereira"))).toBe(true);
  });

  it("aceita primeiro nome de participante e nome citado na fala", () => {
    const input = {
      ...INPUT,
      segments: [...INPUT.segments, { id: "s5", start: 20, end: 25, speakerId: "v1", text: "O Pedro faz a revisão." }],
    };
    const a = {
      ...emptyAnalysis(),
      tarefas: [
        task({ responsavel: "Mariana" }),
        task({
          titulo: "Revisar",
          responsavel: "Pedro",
          responsavel_speaker: null,
          prazo_texto: null,
          prazo_data: null,
          evidencias: ["s5"],
        }),
      ],
    };
    const { analysis, warnings } = sanitizeAnalysis(a, input);
    expect(analysis.tarefas.map((t) => t.responsavel)).toEqual(["Mariana", "Pedro"]);
    expect(warnings).toEqual([]);
  });

  it("nunca transforma rótulo provisório em nome real inventado", () => {
    const a = {
      ...emptyAnalysis(),
      tarefas: [
        task({
          titulo: "Revisar",
          responsavel: "João",
          responsavel_speaker: "v3",
          prazo_texto: null,
          prazo_data: null,
          evidencias: ["s4"],
        }),
      ],
    };
    const { analysis } = sanitizeAnalysis(a, INPUT);
    expect(analysis.tarefas[0].responsavel).toBeNull();
    // v3 fala em s4, então o id da voz pode ficar (o app mostra "Participante 1").
    expect(analysis.tarefas[0].responsavel_speaker).toBe("v3");
  });

  it("remove valor financeiro inventado e mantém o dito", () => {
    const a = {
      ...emptyAnalysis(),
      valores_financeiros: [
        { valor: "R$ 12 mil", contexto: "Orçamento", evidencias: ["s3"] },
        { valor: "R$ 15 mil", contexto: "Orçamento revisado", evidencias: ["s3"] },
        { valor: "R$ 12 mil", contexto: "Sem evidência", evidencias: ["s3x"] },
      ],
    };
    const { analysis, warnings } = sanitizeAnalysis(a, INPUT);
    expect(analysis.valores_financeiros.map((v) => v.valor)).toEqual(["R$ 12 mil"]);
    expect(warnings.some((w) => w.includes("R$ 15 mil"))).toBe(true);
  });

  it("prazo_data sem prazo_texto é removido (data inventada)", () => {
    const a = { ...emptyAnalysis(), tarefas: [task({ prazo_texto: null, prazo_data: "2026-12-20" })] };
    const { analysis } = sanitizeAnalysis(a, INPUT);
    expect(analysis.tarefas[0].prazo_texto).toBeNull();
    expect(analysis.tarefas[0].prazo_data).toBeNull();
  });

  it("prazo que não foi dito é removido", () => {
    const a = { ...emptyAnalysis(), tarefas: [task({ prazo_texto: "até 30/12", prazo_data: "2026-12-30" })] };
    const { analysis, warnings } = sanitizeAnalysis(a, INPUT);
    expect(analysis.tarefas[0].prazo_texto).toBeNull();
    expect(analysis.tarefas[0].prazo_data).toBeNull();
    expect(warnings.some((w) => w.includes("até 30/12"))).toBe(true);
  });

  it("recalcula prazo_data a partir da data e fuso da reunião", () => {
    const a = { ...emptyAnalysis(), tarefas: [task({ prazo_data: "2026-12-18" })] };
    const { analysis, warnings } = sanitizeAnalysis(a, INPUT);
    expect(analysis.tarefas[0].prazo_data).toBe("2026-12-11");
    expect(warnings.some((w) => w.includes("corrigida"))).toBe(true);
  });

  it("prazo vago fica só com o texto", () => {
    const input = {
      ...INPUT,
      segments: [
        ...INPUT.segments,
        { id: "s5", start: 20, end: 25, speakerId: "v2", text: "Eu mando o relatório na semana que vem." },
      ],
    };
    const a = {
      ...emptyAnalysis(),
      tarefas: [
        task({
          titulo: "Mandar relatório",
          prazo_texto: "na semana que vem",
          prazo_data: "2026-12-14",
          evidencias: ["s5"],
        }),
      ],
    };
    const { analysis } = sanitizeAnalysis(a, input);
    expect(analysis.tarefas[0].prazo_texto).toBe("na semana que vem");
    expect(analysis.tarefas[0].prazo_data).toBeNull();
  });

  it("remove deliberação sem evidência, apara textos e tira repetições", () => {
    const a = {
      ...emptyAnalysis(),
      titulo: "  Teste  ",
      palavras_chave: ["Contrato", "contrato", " proposta "],
      ata: {
        ...emptyAnalysis().ata,
        objetivo: "",
        deliberacoes: [
          { descricao: "Revisar a proposta", evidencias: ["s1"] },
          { descricao: "Aumentar o preço", evidencias: [] },
        ],
      },
    };
    const { analysis } = sanitizeAnalysis(a, INPUT);
    expect(analysis.titulo).toBe("Teste");
    expect(analysis.palavras_chave).toEqual(["Contrato", "proposta"]);
    expect(analysis.ata.objetivo).toBeNull();
    expect(analysis.ata.deliberacoes.map((d) => d.descricao)).toEqual(["Revisar a proposta"]);
  });

  it("não altera o objeto original", () => {
    const a = { ...emptyAnalysis(), tarefas: [task({ responsavel: "Inventado" })] };
    const copy = structuredClone(a);
    sanitizeAnalysis(a, INPUT);
    expect(a).toEqual(copy);
  });
});
