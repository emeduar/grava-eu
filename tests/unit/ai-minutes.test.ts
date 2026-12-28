// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  nextMinutesNumber,
  renderMinutesMarkdown,
  renderSummaryMarkdown,
  TEST_DOCUMENT_WARNING,
  type MinutesContext,
} from "@/lib/ai/minutes";
import { NAO_DEFINIDO, type MeetingAnalysis } from "@/lib/ai/schema";
import { parseMarkdown, plainText, type Block } from "@/lib/export/markdown-ast";

const ANALYSIS: MeetingAnalysis = {
  titulo: "Proposta comercial do cliente",
  resumo_rapido: "Equipe fechou o plano da proposta.",
  resumo_executivo: "A equipe decidiu revisar a proposta e separar o suporte.",
  resumo_detalhado: "Primeiro parágrafo.\n\nSegundo parágrafo.",
  principais_assuntos: [{ titulo: "Orçamento", descricao: "Ficou em R$ 12 mil.", evidencias: ["s3"] }],
  decisoes: [
    { descricao: "Revisar a proposta e separar o suporte", tipo: "decisao", evidencias: ["s11"] },
    { descricao: "Talvez o jurídico prefira a matriz", tipo: "sugestao", evidencias: ["s15"] },
  ],
  pendencias: [{ descricao: "Revisar o orçamento final", evidencias: ["s13"] }],
  tarefas: [
    {
      titulo: "Enviar o contrato",
      descricao: null,
      responsavel: "Mariana Silva",
      responsavel_speaker: "v2",
      prazo_texto: "até sexta-feira",
      prazo_data: "2026-12-11",
      prioridade: null,
      evidencias: ["s12"],
    },
    {
      titulo: "Revisar o orçamento final",
      descricao: null,
      responsavel: null,
      responsavel_speaker: null,
      prazo_texto: "semana que vem",
      prazo_data: null,
      prioridade: null,
      evidencias: ["s13"],
    },
    {
      titulo: "Confirmar matriz ou filial",
      descricao: null,
      responsavel: null,
      responsavel_speaker: null,
      prazo_texto: null,
      prazo_data: null,
      prioridade: null,
      evidencias: ["s14"],
    },
  ],
  riscos: [{ descricao: "Margem baixa se houver desconto", evidencias: ["s6"] }],
  oportunidades: [],
  perguntas_sem_resposta: [{ descricao: "Assinar com a matriz ou a filial?", evidencias: ["s14"] }],
  proximos_passos: [{ descricao: "Enviar o contrato", evidencias: ["s12"] }],
  compromissos: [{ descricao: "Enviar o contrato", pessoa: "Mariana Silva", evidencias: ["s12"] }],
  valores_financeiros: [{ valor: "R$ 12 mil", contexto: "Orçamento da proposta", evidencias: ["s3"] }],
  contradicoes: [],
  informacoes_incompletas: [{ descricao: "Responsável não definido: revisar orçamento", evidencias: ["s13"] }],
  rascunho_email: { assunto: "Resumo", corpo: "Olá" },
  proxima_reuniao: { sugestao: "Perguntar sobre matriz ou filial", data_texto: null, evidencias: ["s16"] },
  palavras_chave: ["proposta", "contrato"],
  categorias: [],
  etiquetas: [],
  ata: {
    objetivo: "Fechar o plano da proposta comercial",
    pauta: ["Orçamento", "Suporte"],
    local_plataforma: null,
    deliberacoes: [{ descricao: "Revisar a proposta e separar o suporte", evidencias: ["s11"] }],
    encerramento: null,
  },
  plano_5w2h: [],
};

const CTX: MinutesContext = {
  number: "001/2026",
  template: "formal",
  organizationName: "Empresa XYZ",
  meetingTitle: "Planejamento comercial",
  // 09/12/2026 às 09h30 em São Paulo (12h30 UTC).
  startedAtIso: "2026-12-09T12:30:00Z",
  durationSeconds: 42 * 60,
  timeZone: "America/Sao_Paulo",
  participants: [
    { name: "Ana Souza", isIdentified: true },
    { name: "Mariana Silva", company: "Empresa XYZ", role: "Diretora", isIdentified: true },
    { name: "Participante 2", isIdentified: false },
  ],
  isTest: false,
};

const headings = (md: string) =>
  parseMarkdown(md)
    .filter((b): b is Extract<Block, { type: "heading" }> => b.type === "heading")
    .map((h) => plainText(h.runs));

describe("renderMinutesMarkdown — ata formal", () => {
  const md = renderMinutesMarkdown(ANALYSIS, CTX);

  it("segue a estrutura da spec 12.3", () => {
    expect(md.startsWith("# ATA DE REUNIÃO Nº 001/2026\n")).toBe(true);
    expect(md).not.toContain("TESTE");
    expect(headings(md)).toEqual([
      "ATA DE REUNIÃO Nº 001/2026",
      "Informações gerais",
      "Participantes",
      "1. Objetivo",
      "2. Pauta",
      "3. Assuntos discutidos",
      "4. Deliberações",
      "5. Plano de ação",
      "6. Pendências",
      "7. Próxima reunião",
      "8. Encerramento",
      "Assinaturas",
    ]);
  });

  it("informações gerais no fuso da reunião, com 'Não definido' no que falta", () => {
    expect(md).toContain("**Assunto:** Planejamento comercial");
    expect(md).toContain("**Organização:** Empresa XYZ");
    expect(md).toContain("**Data:** 09/12/2026");
    expect(md).toContain("**Início:** 09h30");
    expect(md).toContain("**Encerramento:** 10h12");
    expect(md).toContain("**Duração:** 42 minutos");
    expect(md).toContain(`**Local ou plataforma:** ${NAO_DEFINIDO}`);
    expect(md).not.toContain("Quórum");
    // Cada rótulo na sua linha (mesmo parágrafo).
    const p = parseMarkdown(md).find((b) => b.type === "paragraph");
    expect(p && p.type === "paragraph" && plainText(p.runs).split("\n")).toHaveLength(7);
  });

  it("participantes, com voz não identificada marcada", () => {
    expect(md).toContain("- Ana Souza\n");
    expect(md).toContain("- Mariana Silva (Empresa XYZ, Diretora)");
    expect(md).toContain("- Participante 2 (não identificado)");
  });

  it("deliberações só com decisões; sugestões separadas", () => {
    const section = md.split("## 4. Deliberações")[1].split("## 5.")[0];
    expect(section).toContain("- Revisar a proposta e separar o suporte");
    // Decisão repetida em ata.deliberacoes não duplica.
    expect(section.match(/Revisar a proposta/g)).toHaveLength(1);
    expect(section).toContain("**Sugestões (não deliberadas)**");
    expect(section.indexOf("Talvez")).toBeGreaterThan(section.indexOf("Sugestões"));
  });

  it("remove decisões repetidas quando a ata reescreve a mesma ideia", () => {
    const paraphrased = {
      ...ANALYSIS,
      decisoes: [{ descricao: "Revisar a proposta e separar o suporte", tipo: "decisao" as const, evidencias: ["s11"] }],
      ata: {
        ...ANALYSIS.ata,
        deliberacoes: [{ descricao: "Separar o suporte da proposta e revisar a proposta comercial.", evidencias: ["s11"] }],
      },
    };
    const rendered = renderMinutesMarkdown(paraphrased, CTX);
    const section = rendered.split("## 4. Deliberações")[1].split("## 5.")[0];
    expect(section.match(/proposta/gi)).toHaveLength(1);
  });

  it("plano de ação em tabela com prazo formatado ou dito", () => {
    expect(md).toContain("| Atividade | Responsável | Prazo |");
    expect(md).toContain("| Enviar o contrato | Mariana Silva | 11/12/2026 |");
    expect(md).toContain(`| Revisar o orçamento final | ${NAO_DEFINIDO} | semana que vem |`);
    expect(md).toContain(`| Confirmar matriz ou filial | ${NAO_DEFINIDO} | ${NAO_DEFINIDO} |`);
    const table = parseMarkdown(md).find((b) => b.type === "table");
    expect(table && table.type === "table" && table.rows).toHaveLength(3);
  });

  it("pendências, informações incompletas, próxima reunião e encerramento", () => {
    expect(md).toContain("- Revisar o orçamento final");
    expect(md).toContain("**Perguntas sem resposta**");
    expect(md).toContain("**Informações incompletas (confirmar)**");
    expect(md).toContain(`**Data:** ${NAO_DEFINIDO}`);
    expect(md).toContain(`## 8. Encerramento\n\n${NAO_DEFINIDO}`);
  });

  it("assinaturas só dos participantes identificados (o exportador reconhece)", () => {
    expect(md).toContain("## Assinaturas\n\n______________________________\nAna Souza");
    expect(md).toContain("______________________________\nMariana Silva\nDiretora\nEmpresa XYZ");
    const sig = parseMarkdown(md).find((b) => b.type === "signatures");
    expect(sig && sig.type === "signatures" && sig.items.map((i) => i.name)).toEqual(["Ana Souza", "Mariana Silva"]);
  });

  it("sem participantes identificados: duas linhas em branco", () => {
    const out = renderMinutesMarkdown(ANALYSIS, { ...CTX, participants: [{ name: "x", isIdentified: false }] });
    expect(out).toContain("- Participante 1 (não identificado)");
    expect(out.split("## Assinaturas")[1]).toBe(
      "\n\n______________________________\n\n______________________________\n",
    );
  });
});

describe("renderMinutesMarkdown — dados ausentes, teste e tarefas revisadas", () => {
  it("aviso de documento de teste", () => {
    const md = renderMinutesMarkdown(ANALYSIS, { ...CTX, isTest: true });
    expect(md.split("\n\n")[1]).toBe(TEST_DOCUMENT_WARNING);
    expect(TEST_DOCUMENT_WARNING).toBe(
      "> ⚠️ Documento de TESTE gerado sem serviço real de IA. Não use como ata verdadeira.",
    );
  });

  it("sem data, duração, organização e objetivo → Não definido", () => {
    const md = renderMinutesMarkdown(
      { ...ANALYSIS, ata: { ...ANALYSIS.ata, objetivo: null, pauta: [] } },
      { ...CTX, startedAtIso: null, durationSeconds: null, organizationName: null, participants: [] },
    );
    for (const label of ["Organização", "Data", "Início", "Encerramento", "Duração"]) {
      expect(md).toContain(`**${label}:** ${NAO_DEFINIDO}`);
    }
    expect(md).toContain(`## 1. Objetivo\n\n${NAO_DEFINIDO}`);
    expect(md).toContain(`## 2. Pauta\n\n${NAO_DEFINIDO}`);
    expect(md).toContain(`## Participantes\n\n- ${NAO_DEFINIDO}`);
  });

  it("tarefas revisadas pelo usuário substituem as sugeridas", () => {
    const md = renderMinutesMarkdown(ANALYSIS, {
      ...CTX,
      tasks: [
        { titulo: "Ligar para o cliente", responsavel: "Ana Souza", prazo: "2026-12-15" },
        { titulo: "Ajustar | tabela", responsavel: null, prazo: "fim do mês" },
      ],
    });
    expect(md).toContain("| Ligar para o cliente | Ana Souza | 15/12/2026 |");
    expect(md).toContain(`| Ajustar \\| tabela | ${NAO_DEFINIDO} | fim do mês |`);
    expect(md).not.toContain("| Enviar o contrato |");
  });

  it("sem tarefas", () => {
    const md = renderMinutesMarkdown({ ...ANALYSIS, tarefas: [] }, CTX);
    expect(md).toContain("## 5. Plano de ação\n\nNenhuma tarefa registrada na conversa.");
  });

  it("escapa Markdown vindo do texto", () => {
    const md = renderMinutesMarkdown(
      { ...ANALYSIS, ata: { ...ANALYSIS.ata, objetivo: "# Título *falso*\nlinha 2" } },
      CTX,
    );
    expect(md).toContain("## 1. Objetivo\n\n\\# Título \\*falso\\* linha 2");
  });

  it("preserva notas do usuário", () => {
    const md = renderMinutesMarkdown(ANALYSIS, {
      ...CTX,
      userNotes: [{ offsetSeconds: 75, body: "Cliente sensível a preço." }],
    });
    expect(md).toContain("## Anotações do usuário\n\n- [00:01:15] Cliente sensível a preço.");
  });

  it("horário em outro fuso", () => {
    const md = renderMinutesMarkdown(ANALYSIS, { ...CTX, timeZone: "Europe/Lisbon" });
    expect(md).toContain("**Início:** 12h30");
  });
});

describe("renderMinutesMarkdown — modelos", () => {
  it("simplificada", () => {
    const md = renderMinutesMarkdown(ANALYSIS, { ...CTX, template: "simplificada" });
    expect(headings(md)).toEqual([
      "ATA DE REUNIÃO Nº 001/2026",
      "Informações gerais",
      "Participantes",
      "1. Deliberações",
      "2. Plano de ação",
      "3. Pendências",
    ]);
  });

  it.each(["condominio", "assembleia"] as const)("%s tem quórum e votações", (template) => {
    const md = renderMinutesMarkdown(ANALYSIS, { ...CTX, template });
    expect(md).toContain(`**Quórum:** ${NAO_DEFINIDO}`);
    expect(headings(md)).toContain("4. Votações e deliberações");
    expect(md).toContain("**Propostas (não votadas)**");
  });

  it("projetos tem status dos projetos", () => {
    const md = renderMinutesMarkdown(ANALYSIS, { ...CTX, template: "projetos" });
    expect(headings(md)).toContain("4. Status dos projetos");
    expect(md.split("## 4. Status dos projetos")[1]).toContain("**Orçamento:** Ficou em R$ 12 mil.");
    expect(headings(md)).toContain("9. Encerramento");
  });

  it("executiva usa o resumo executivo e é mais curta", () => {
    const md = renderMinutesMarkdown(ANALYSIS, { ...CTX, template: "executiva" });
    expect(headings(md)).toEqual([
      "ATA DE REUNIÃO Nº 001/2026",
      "Informações gerais",
      "Participantes",
      "1. Objetivo e resumo",
      "2. Deliberações",
      "3. Plano de ação",
      "4. Pendências",
      "5. Próxima reunião",
      "Assinaturas",
    ]);
    expect(md).toContain("**Objetivo:** Fechar o plano da proposta comercial");
    expect(md).toContain("A equipe decidiu revisar a proposta e separar o suporte.");
  });

  it.each(["administrativa", "comercial", "diretoria", "personalizado"] as const)(
    "%s usa o layout completo",
    (template) => {
      expect(headings(renderMinutesMarkdown(ANALYSIS, { ...CTX, template }))).toContain("8. Encerramento");
    },
  );
});

describe("renderSummaryMarkdown", () => {
  const md = renderSummaryMarkdown(ANALYSIS, {
    timeZone: "America/Sao_Paulo",
    isTest: false,
    startedAtIso: CTX.startedAtIso,
    durationSeconds: 2520,
  });

  it("tem todas as seções", () => {
    expect(headings(md)).toEqual([
      "Proposta comercial do cliente",
      "Resumo rápido",
      "Resumo executivo",
      "Resumo detalhado",
      "Principais assuntos",
      "Decisões",
      "Riscos",
      "Oportunidades",
      "Perguntas sem resposta",
      "Próximos passos",
      "Valores citados",
      "Compromissos",
      "Informações a confirmar",
      "Palavras-chave",
    ]);
  });

  it("conteúdo", () => {
    expect(md).toContain("**Data:** 09/12/2026, 09h30");
    expect(md).toContain("**Duração:** 42 minutos");
    expect(md).toContain("Primeiro parágrafo.\n\nSegundo parágrafo.");
    expect(md).toContain("- **R$ 12 mil** — Orçamento da proposta");
    expect(md).toContain("- Enviar o contrato — **Responsável:** Mariana Silva");
    expect(md).toContain("Nenhuma oportunidade citada.");
    expect(md).toContain("proposta, contrato");
    expect(md).toContain("**Sugestões (não deliberadas)**");
  });

  it("aviso de teste e data ausente", () => {
    const out = renderSummaryMarkdown(ANALYSIS, { timeZone: "America/Sao_Paulo", isTest: true });
    expect(out).toContain("Resumo de TESTE");
    expect(out).toContain(`**Data:** ${NAO_DEFINIDO}`);
  });
});

describe("nextMinutesNumber", () => {
  it("sequência no mesmo ano", () => {
    expect(nextMinutesNumber("001/2026", 2026)).toBe("002/2026");
    expect(nextMinutesNumber("099/2026", 2026)).toBe("100/2026");
    expect(nextMinutesNumber("999/2026", 2026)).toBe("1000/2026");
  });

  it("primeira ata, ano novo ou número inválido recomeçam", () => {
    expect(nextMinutesNumber(null, 2026)).toBe("001/2026");
    expect(nextMinutesNumber("042/2025", 2026)).toBe("001/2026");
    expect(nextMinutesNumber("abc", 2027)).toBe("001/2027");
  });
});
