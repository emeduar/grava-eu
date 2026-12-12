import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ApiContext } from "@/lib/api/auth";
import { hasScope } from "@/lib/api/auth";
import { meetingJson, taskJson } from "@/lib/api/serialize";
import {
  CoreError,
  dbError,
  getMeeting,
  getMinutes,
  getSummary,
  getTranscript,
  importTranscript,
  listMeetings,
  updateMeeting,
  bulkMeetings,
} from "@/lib/core/meetings";
import { createTask, getTask, listTasks, TASK_PRIORITIES, TASK_STATUSES, updateTask } from "@/lib/core/tasks";
import { dispatchJob } from "@/lib/processing/dispatch";
import { detectImportFormat, formatClock, formatTranscript, parseTranscript } from "@/lib/transcript/formats";

/**
 * Servidor MCP do Grava Eu (spec 19). Cada requisição cria um servidor ligado
 * ao usuário da chave: as ferramentas usam o mesmo RLS do aplicativo.
 */
type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };

const MAX_TEXT = 60_000;

function ok(value: unknown, text?: string): ToolResult {
  const body = text ?? JSON.stringify(value, null, 2);
  return {
    content: [{ type: "text", text: body.length > MAX_TEXT ? `${body.slice(0, MAX_TEXT)}\n…(cortado: peça um trecho menor)` : body }],
    ...(value && typeof value === "object" && !Array.isArray(value) ? { structuredContent: value as Record<string, unknown> } : {}),
  };
}

function fail(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

export function buildMcpServer(ctx: ApiContext): McpServer {
  const server = new McpServer(
    { name: "grava-eu", version: "1.0.0", title: "Grava Eu" },
    {
      instructions:
        "Grava Eu guarda reuniões, ligações e áudios com transcrição, resumo, ata e plano de ação. " +
        "Use search_meetings ou search_knowledge_base para achar conversas por assunto; get_summary traz decisões, " +
        "pendências e riscos com evidências (trechos da transcrição). Nunca invente informações que não estão nas conversas.",
    },
  );

  const tool = <S extends z.ZodRawShape>(
    name: string,
    config: { title: string; description: string; scope: "read" | "write"; annotations: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: boolean }; input: S },
    run: (args: z.infer<z.ZodObject<S>>) => Promise<ToolResult>,
  ) => {
    server.registerTool(
      name,
      { title: config.title, description: config.description, inputSchema: config.input, annotations: config.annotations },
      (async (args: z.infer<z.ZodObject<S>>) => {
        let status = "ok";
        try {
          if (!hasScope(ctx, config.scope)) {
            status = "forbidden";
            return fail(`Esta chave não tem o escopo "${config.scope}". Crie uma chave com permissão de ${config.scope === "write" ? "alteração" : "leitura"} no Perfil.`);
          }
          return await run(args);
        } catch (err) {
          status = "error";
          if (err instanceof CoreError) return fail(err.message);
          console.error("[mcp]", name, err instanceof Error ? err.message : err);
          return fail("Erro interno ao executar a ferramenta. Tente de novo.");
        } finally {
          // Auditoria (spec 19.5): ferramenta usada, nunca o conteúdo
          await ctx.sb.rpc("log_event", {
            p_action: "mcp.tool",
            p_organization_id: ctx.organizationId,
            p_entity_type: "api_key",
            p_entity_id: ctx.keyId,
            p_metadata: { tool: name, status },
          });
        }
      }) as never,
    );
  };

  const id = z.string().uuid().describe("ID da conversa (uuid)");
  const limit = z.number().int().min(1).max(50).default(10).describe("Quantos itens (1 a 50)");

  // -------------------------------------------------------------------------
  // Consulta (19.1)
  // -------------------------------------------------------------------------
  tool(
    "list_meetings",
    {
      title: "Listar conversas",
      description: "Lista as conversas mais recentes (reuniões, ligações, áudios), com filtros opcionais.",
      scope: "read",
      annotations: READ_ONLY,
      input: {
        limit,
        offset: z.number().int().min(0).default(0),
        view: z.enum(["active", "favorites", "archived", "trash"]).default("active"),
        from: z.string().optional().describe("Data inicial (ISO 8601), ex.: 2026-12-01"),
        to: z.string().optional().describe("Data final (ISO 8601)"),
        participant: z.string().optional().describe("Parte do nome de um participante"),
        source: z.enum(["recording", "upload", "call_import", "note", "transcript"]).optional(),
      },
    },
    async (a) => {
      const r = await listMeetings(ctx.sb, ctx.userId, { ...a });
      return ok({ total: r.total, next_offset: r.nextOffset, meetings: r.items.map(meetingJson) });
    },
  );

  tool(
    "get_meeting",
    { title: "Detalhes da conversa", description: "Dados de uma conversa: título, data, duração, status, pasta, etiquetas e arquivo.", scope: "read", annotations: READ_ONLY, input: { meeting_id: id } },
    async (a) => ok(meetingJson(await getMeeting(ctx.sb, ctx.userId, a.meeting_id))),
  );

  tool(
    "search_meetings",
    {
      title: "Buscar conversas",
      description: "Busca palavras no título e na transcrição das conversas. Devolve as conversas e o trecho que bateu.",
      scope: "read",
      annotations: READ_ONLY,
      input: { query: z.string().min(2).max(200), limit },
    },
    async (a) => {
      const r = await listMeetings(ctx.sb, ctx.userId, { q: a.query, sort: "relevance", limit: a.limit });
      return ok({ total: r.total, meetings: r.items.map(meetingJson) });
    },
  );

  tool(
    "get_transcript",
    {
      title: "Transcrição",
      description: "Transcrição com quem falou e quando. Use start/end (segundos) para pegar só um trecho de conversas longas.",
      scope: "read",
      annotations: READ_ONLY,
      input: { meeting_id: id, start: z.number().min(0).optional(), end: z.number().min(0).optional() },
    },
    async (a) => {
      const m = await getMeeting(ctx.sb, ctx.userId, a.meeting_id);
      const tr = await getTranscript(ctx.sb, a.meeting_id);
      if (!tr) return fail("A conversa ainda não tem transcrição.");
      const segs = tr.segments.filter((s) => (a.start === undefined || s.end >= a.start) && (a.end === undefined || s.start <= a.end));
      const text = formatTranscript("txt", segs, { title: m.title, date: m.startedAt ?? m.createdAt });
      return ok({ meeting_id: m.id, title: m.title, is_test: tr.isTest, segments: segs.length }, text);
    },
  );

  tool(
    "get_summary",
    {
      title: "Resumo e análise",
      description: "Resumo, decisões, pendências, riscos, próximos passos e evidências gerados pela IA.",
      scope: "read",
      annotations: READ_ONLY,
      input: { meeting_id: id },
    },
    async (a) => {
      await getMeeting(ctx.sb, ctx.userId, a.meeting_id);
      const s = await getSummary(ctx.sb, a.meeting_id);
      if (!s) return fail("O resumo ainda não foi gerado. Use generate_summary.");
      return ok({ meeting_id: a.meeting_id, version: s.version, is_test: s.isTest, needs_review: s.needsReview, content: s.content });
    },
  );

  tool(
    "get_meeting_minutes",
    { title: "Ata", description: "Ata da reunião em Markdown (rascunho ou aprovada).", scope: "read", annotations: READ_ONLY, input: { meeting_id: id } },
    async (a) => {
      await getMeeting(ctx.sb, ctx.userId, a.meeting_id);
      const m = await getMinutes(ctx.sb, a.meeting_id);
      if (!m?.markdown) return fail("A ata ainda não foi gerada. Use generate_meeting_minutes.");
      const head = `Ata ${m.number} · ${m.status === "approved" && m.approvedVersion === m.version ? "aprovada" : "rascunho"} · versão ${m.version}${m.isTest ? " · TESTE" : ""}\n\n`;
      return ok({ number: m.number, status: m.status, version: m.version }, head + m.markdown);
    },
  );

  tool(
    "get_action_plan",
    { title: "Plano de ação", description: "Tarefas da conversa com responsável, prazo, status e evidência.", scope: "read", annotations: READ_ONLY, input: { meeting_id: id } },
    async (a) => {
      await getMeeting(ctx.sb, ctx.userId, a.meeting_id);
      const r = await listTasks(ctx.sb, { meetingId: a.meeting_id, limit: 200 });
      return ok({ meeting_id: a.meeting_id, tasks: r.items.map(taskJson) });
    },
  );

  tool(
    "list_participants",
    { title: "Participantes", description: "Vozes da conversa, quem é cada uma e o tempo de fala.", scope: "read", annotations: READ_ONLY, input: { meeting_id: id } },
    async (a) => {
      await getMeeting(ctx.sb, ctx.userId, a.meeting_id);
      const tr = await getTranscript(ctx.sb, a.meeting_id);
      return ok({
        meeting_id: a.meeting_id,
        participants: (tr?.speakers ?? []).map((s) => ({
          speaker_id: s.id,
          name: s.name,
          identified: Boolean(s.participantId),
          company: s.company,
          role: s.roleTitle,
          talk_time: formatClock(s.talkSeconds),
          turns: s.turns,
        })),
      });
    },
  );

  tool(
    "list_pending_tasks",
    {
      title: "Tarefas pendentes",
      description: "Tarefas em aberto de todas as conversas (inclui as sugeridas pela IA aguardando confirmação).",
      scope: "read",
      annotations: READ_ONLY,
      input: { limit: z.number().int().min(1).max(100).default(30), overdue_only: z.boolean().default(false) },
    },
    async (a) => {
      const r = await listTasks(ctx.sb, { open: true, overdue: a.overdue_only, limit: a.limit });
      return ok({ total: r.total, tasks: r.items.map(taskJson) });
    },
  );

  tool(
    "list_calls",
    {
      title: "Ligações",
      description: "Ligações importadas, opcionalmente filtradas por participante (ex.: um cliente).",
      scope: "read",
      annotations: READ_ONLY,
      input: { limit, participant: z.string().optional() },
    },
    async (a) => {
      const r = await listMeetings(ctx.sb, ctx.userId, { source: "call_import", participant: a.participant, limit: a.limit });
      return ok({ total: r.total, calls: r.items.map(meetingJson) });
    },
  );

  tool(
    "get_call",
    { title: "Detalhes da ligação", description: "Dados de uma ligação importada.", scope: "read", annotations: READ_ONLY, input: { call_id: id } },
    async (a) => {
      const m = await getMeeting(ctx.sb, ctx.userId, a.call_id);
      if (m.source !== "call_import" && m.recording?.source !== "phone_call") return fail("Ligação não encontrada.");
      return ok(meetingJson(m));
    },
  );

  tool(
    "get_recording_metadata",
    {
      title: "Metadados do arquivo",
      description: "Origem, formato, tamanho, duração, data original, aparelho e integridade (SHA-256) do arquivo.",
      scope: "read",
      annotations: READ_ONLY,
      input: { meeting_id: id },
    },
    async (a) => {
      const m = await getMeeting(ctx.sb, ctx.userId, a.meeting_id);
      if (!m.recording) return fail("Esta conversa não tem arquivo de áudio (por exemplo, foi uma transcrição importada).");
      return ok(meetingJson(m).recording ?? {});
    },
  );

  // -------------------------------------------------------------------------
  // Alteração (19.2)
  // -------------------------------------------------------------------------
  tool(
    "import_file",
    {
      title: "Importar transcrição",
      description:
        "Cria uma conversa a partir de uma transcrição em texto (TXT, SRT, VTT ou JSON). Áudio e vídeo devem ser enviados pelo aplicativo ou pela API (/api/v1/uploads).",
      scope: "write",
      annotations: WRITE,
      input: {
        title: z.string().min(1).max(200),
        content: z.string().min(1).max(2_000_000).describe("Conteúdo do arquivo"),
        format: z.enum(["txt", "srt", "vtt", "json"]).optional(),
        started_at: z.string().datetime({ offset: true }).optional(),
        analyze: z.boolean().default(true).describe("Gerar resumo, ata e plano de ação"),
      },
    },
    async (a) => {
      const format = a.format ?? detectImportFormat("", a.content) ?? "txt";
      const parsed = parseTranscript(a.content, format);
      if (!parsed.segments.length) return fail("Não encontramos falas no conteúdo enviado.");
      const r = await importTranscript(ctx.sb, {
        title: a.title,
        startedAt: a.started_at,
        format,
        segments: parsed.segments,
        analyze: a.analyze,
      });
      if (r.jobId) await dispatchJob(r.jobId);
      return ok({ meeting_id: r.meetingId, segments: r.segments, speakers: r.speakers, analysis_queued: Boolean(r.jobId), warnings: parsed.warnings });
    },
  );

  tool(
    "identify_participant",
    {
      title: "Identificar participante",
      description:
        "Diz quem é uma voz (speaker_id de list_participants). Por padrão vale para todas as falas dessa voz. Fica no histórico e pode ser desfeito no app.",
      scope: "write",
      annotations: WRITE,
      input: {
        meeting_id: id,
        speaker_id: z.string().uuid(),
        name: z.string().min(1).max(120),
        company: z.string().max(120).optional(),
        role: z.string().max(120).optional(),
        email: z.string().email().max(254).optional(),
      },
    },
    async (a) => {
      const { error } = await ctx.sb.rpc("identify_speaker", {
        p_meeting: a.meeting_id,
        p_speaker: a.speaker_id,
        p_scope: "voice",
        p_new: { name: a.name, company: a.company ?? "", role_title: a.role ?? "", email: a.email ?? "" },
      });
      if (error) throw dbError(error);
      return ok({ meeting_id: a.meeting_id, speaker_id: a.speaker_id, name: a.name, applied_to: "todas as falas desta voz" });
    },
  );

  tool(
    "create_task",
    {
      title: "Criar tarefa",
      description: "Cria uma tarefa confirmada, ligada ou não a uma conversa.",
      scope: "write",
      annotations: WRITE,
      input: {
        title: z.string().min(1).max(300),
        meeting_id: z.string().uuid().optional(),
        assignee: z.string().max(120).optional(),
        due_at: z.string().datetime({ offset: true }).optional(),
      },
    },
    async (a) => ok(taskJson(await createTask(ctx.sb, { title: a.title, meetingId: a.meeting_id, assigneeName: a.assignee, dueAt: a.due_at }))),
  );

  tool(
    "update_task",
    {
      title: "Atualizar tarefa",
      description: "Muda status (ex.: done), prazo, responsável ou prioridade de uma tarefa. Tudo fica no histórico.",
      scope: "write",
      annotations: WRITE,
      input: {
        task_id: z.string().uuid(),
        status: z.enum(TASK_STATUSES).optional(),
        priority: z.enum(TASK_PRIORITIES).optional(),
        title: z.string().min(1).max(300).optional(),
        assignee: z.string().max(120).optional(),
        due_at: z.string().datetime({ offset: true }).nullable().optional(),
        notes: z.string().max(4000).optional(),
      },
    },
    async (a) => {
      await getTask(ctx.sb, a.task_id);
      const t = await updateTask(ctx.sb, a.task_id, {
        status: a.status,
        priority: a.priority,
        title: a.title,
        assigneeName: a.assignee,
        dueAt: a.due_at,
        notes: a.notes,
      });
      return ok(taskJson(t));
    },
  );

  tool(
    "update_meeting",
    {
      title: "Atualizar conversa",
      description:
        "Renomeia, favorita, arquiva, move de pasta ou manda para a lixeira. Mandar para a lixeira exige confirm: true (pode ser restaurada por 30 dias). Excluir de vez só pelo aplicativo.",
      scope: "write",
      annotations: { ...WRITE, destructiveHint: true },
      input: {
        meeting_id: id,
        title: z.string().min(1).max(200).optional(),
        is_favorite: z.boolean().optional(),
        archived: z.boolean().optional(),
        folder_id: z.string().uuid().nullable().optional(),
        move_to_trash: z.boolean().optional(),
        confirm: z.boolean().optional().describe("Obrigatório (true) para mandar para a lixeira, depois de perguntar ao usuário"),
      },
    },
    async (a) => {
      if (a.move_to_trash) {
        if (a.confirm !== true) {
          return fail("Mandar para a lixeira é uma operação destrutiva. Pergunte ao usuário e chame de novo com confirm: true.");
        }
        const n = await bulkMeetings(ctx.sb, ctx.userId, [a.meeting_id], { kind: "trash" });
        if (!n) return fail("Conversa não encontrada ou não é sua.");
        return ok({ meeting_id: a.meeting_id, in_trash: true, restore: "Pode ser restaurada pela lixeira do aplicativo por 30 dias." });
      }
      await updateMeeting(ctx.sb, ctx.userId, a.meeting_id, {
        title: a.title,
        isFavorite: a.is_favorite,
        archived: a.archived,
        folderId: a.folder_id,
      });
      return ok(meetingJson(await getMeeting(ctx.sb, ctx.userId, a.meeting_id)));
    },
  );

  // -------------------------------------------------------------------------
  // Inteligência (19.3)
  // -------------------------------------------------------------------------
  tool(
    "search_knowledge_base",
    {
      title: "Pesquisar em todas as conversas",
      description:
        "Procura um assunto (ex.: um contrato, cliente ou fornecedor) em todas as transcrições e devolve os trechos com conversa, data e minuto.",
      scope: "read",
      annotations: READ_ONLY,
      input: { query: z.string().min(2).max(200), limit: z.number().int().min(1).max(30).default(10) },
    },
    async (a) => {
      const r = await listMeetings(ctx.sb, ctx.userId, { q: a.query, sort: "relevance", limit: a.limit });
      const lines = r.items.map(
        (m) =>
          `• ${m.title} (${(m.startedAt ?? m.createdAt).slice(0, 10)}, id ${m.id})` +
          (m.snippet ? `\n  [${formatClock(m.snippet.startSeconds)}] "${m.snippet.text.slice(0, 400)}"` : "\n  (bateu no título)"),
      );
      return ok(
        { total: r.total, results: r.items.map((m) => ({ meeting_id: m.id, title: m.title, date: m.startedAt ?? m.createdAt, match: m.snippet })) },
        r.items.length ? `${r.total} conversa(s) sobre "${a.query}":\n\n${lines.join("\n")}` : `Nada encontrado sobre "${a.query}".`,
      );
    },
  );

  tool(
    "generate_report",
    {
      title: "Relatório de reuniões",
      description:
        "Relatório em Markdown das conversas de um período: resumo rápido, decisões e tarefas de cada uma. Usa o que já foi gerado; não inventa.",
      scope: "read",
      annotations: READ_ONLY,
      input: {
        from: z.string().describe("Data inicial (ISO 8601)"),
        to: z.string().describe("Data final (ISO 8601)"),
        participant: z.string().optional(),
        limit: z.number().int().min(1).max(30).default(15),
      },
    },
    async (a) => {
      const r = await listMeetings(ctx.sb, ctx.userId, { from: a.from, to: a.to, participant: a.participant, limit: a.limit, sort: "oldest" });
      const parts: string[] = [`# Relatório de reuniões\n\nPeríodo: ${a.from} a ${a.to} · ${r.total} conversa(s)${r.total > r.items.length ? ` (mostrando ${r.items.length})` : ""}\n`];
      for (const m of r.items) {
        const s = await getSummary(ctx.sb, m.id);
        const c = (s?.content ?? {}) as Record<string, unknown>;
        parts.push(`## ${m.title}\n_${(m.startedAt ?? m.createdAt).slice(0, 10)}_ · id ${m.id}\n`);
        if (!s) {
          parts.push("Resumo ainda não gerado.\n");
          continue;
        }
        parts.push(summaryDigest(c));
      }
      return ok({ total: r.total }, parts.join("\n"));
    },
  );

  tool(
    "compare_meetings",
    {
      title: "Comparar conversas",
      description: "Compara duas ou mais conversas lado a lado: decisões, pendências e tarefas de cada uma.",
      scope: "read",
      annotations: READ_ONLY,
      input: { meeting_ids: z.array(z.string().uuid()).min(2).max(5) },
    },
    async (a) => {
      const parts: string[] = ["# Comparação de conversas\n"];
      for (const mid of a.meeting_ids) {
        const m = await getMeeting(ctx.sb, ctx.userId, mid);
        const s = await getSummary(ctx.sb, mid);
        parts.push(`## ${m.title} (${(m.startedAt ?? m.createdAt).slice(0, 10)})\n`);
        parts.push(s ? summaryDigest((s.content ?? {}) as Record<string, unknown>) : "Resumo ainda não gerado.\n");
      }
      return ok({ meetings: a.meeting_ids.length }, parts.join("\n"));
    },
  );

  const generate = (name: string, title: string, what: string) =>
    tool(
      name,
      {
        title,
        description: `Gera (ou gera de novo) ${what} da conversa com a IA. Roda em segundo plano: consulte depois com get_summary, get_meeting_minutes ou get_action_plan.`,
        scope: "write",
        annotations: WRITE,
        input: {
          meeting_id: id,
          template: z
            .enum(["formal", "executiva", "simplificada", "administrativa", "comercial", "diretoria", "assembleia", "condominio", "projetos", "personalizado"])
            .optional()
            .describe("Modelo de ata"),
        },
      },
      async (a) => {
        await getMeeting(ctx.sb, ctx.userId, a.meeting_id);
        const { data, error } = await ctx.sb.rpc("request_analysis", { p_meeting: a.meeting_id, p_template: a.template });
        if (error) {
          if (error.message === "no_transcript") return fail("A conversa ainda não tem transcrição.");
          throw dbError(error);
        }
        await dispatchJob(data as string);
        return ok({ meeting_id: a.meeting_id, job_id: data, status: "na fila", note: "Resumo, ata e plano de ação são gerados juntos, em geral em menos de 1 minuto." });
      },
    );
  generate("generate_summary", "Gerar resumo", "o resumo e a análise");
  generate("generate_meeting_minutes", "Gerar ata", "a ata (sempre como rascunho, para aprovação)");
  generate("generate_action_plan", "Gerar plano de ação", "o plano de ação (tarefas aguardando confirmação)");

  return server;
}

/** Texto curto com o essencial do resumo da IA (campos em português, ver lib/ai/schema.ts). */
export function summaryDigest(c: Record<string, unknown>): string {
  const list = (v: unknown): string[] =>
    Array.isArray(v)
      ? v
          .map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? String((x as Record<string, unknown>).texto ?? (x as Record<string, unknown>).titulo ?? (x as Record<string, unknown>).descricao ?? "") : ""))
          .filter(Boolean)
      : [];
  const out: string[] = [];
  if (typeof c.resumo_rapido === "string") out.push(c.resumo_rapido);
  const sec = (label: string, key: string) => {
    const items = list(c[key]);
    if (items.length) out.push(`**${label}:**\n${items.map((i) => `- ${i}`).join("\n")}`);
  };
  sec("Decisões", "decisoes");
  sec("Pendências", "pendencias");
  sec("Próximos passos", "proximos_passos");
  sec("Tarefas", "tarefas");
  return `${out.join("\n\n")}\n`;
}
