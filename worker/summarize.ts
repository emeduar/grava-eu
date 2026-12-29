import { analyzeIdeas, analyzeMeeting, getLlmProvider, MINUTES_TEMPLATES, renderMinutesMarkdown } from "../lib/ai";
import type { AnalysisInput, MeetingAnalysis, MinutesTemplate, StoredIdeas } from "../lib/ai";
import type { Admin } from "./admin";
import { JobError } from "./errors";
import { toJobError } from "./transcribe";

type Job = { id: string; meeting_id: string; organization_id: string; payload?: unknown };

type Evidence = { segment_id: string; start: number; end: number; text: string; speaker: string };

/** Troca os ids curtos ("s12", "v2") usados com a IA pelos ids reais do banco. */
export function mapEvidenceIds<T>(value: T, segMap: Map<string, string>): T {
  if (Array.isArray(value)) return value.map((v) => mapEvidenceIds(v, segMap)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] =
        k === "evidencias" && Array.isArray(v)
          ? v.map((id) => segMap.get(String(id))).filter(Boolean)
          : mapEvidenceIds(v, segMap);
    }
    return out as T;
  }
  return value;
}

/**
 * Etapa "resumo, ata e plano de ação" (spec 11, 12 e 13): monta a transcrição
 * com nomes, chama a IA (resposta estruturada e validada), gera a ata em
 * rascunho e as tarefas "aguardando confirmação" (save_analysis).
 */
export async function runSummarize(admin: Admin, job: Job): Promise<Record<string, unknown>> {
  const provider = getLlmProvider();
  if (!provider) throw new JobError("provider_not_configured", "A IA ainda não está ligada (falta a chave da OpenAI).", true);

  const payload = (job.payload ?? {}) as { template?: string };
  const template = (payload.template && payload.template in MINUTES_TEMPLATES ? payload.template : "formal") as MinutesTemplate;

  const { data: meeting } = await admin
    .from("meetings")
    .select("id, title, mode, started_at, created_at, duration_seconds, owner_id, organization_id, organizations (name)")
    .eq("id", job.meeting_id)
    .single();
  if (!meeting) throw new JobError("meeting_missing", "Conversa não encontrada.", false);

  const { data: tr } = await admin
    .from("transcripts")
    .select("id, is_test")
    .eq("meeting_id", job.meeting_id)
    .eq("is_current", true)
    .maybeSingle();
  if (!tr) throw new JobError("no_transcript", "A conversa ainda não tem transcrição.", false);

  const [{ data: speakers }, { data: segments }, { data: notes }, { data: prefs }] = await Promise.all([
    admin
      .from("meeting_speakers")
      .select("id, label, merged_into, created_at, participants (name, company, role_title)")
      .eq("meeting_id", job.meeting_id)
      .order("created_at"),
    admin
      .from("transcript_segments")
      .select("id, start_seconds, end_seconds, speaker_id, text")
      .eq("transcript_id", tr.id)
      .order("start_seconds")
      .order("created_at"),
    admin.from("notes").select("offset_seconds, body").eq("meeting_id", job.meeting_id).eq("kind", "note"),
    admin.from("profiles").select("timezone").eq("id", meeting.owner_id).maybeSingle(),
  ]);
  const timeZone = prefs?.timezone || "America/Sao_Paulo";

  const active = (speakers ?? []).filter((s) => !s.merged_into);
  const spMap = new Map<string, string>(); // uuid -> "v1"
  const spBack = new Map<string, string>(); // "v1" -> uuid
  active.forEach((s, i) => {
    spMap.set(s.id, `v${i + 1}`);
    spBack.set(`v${i + 1}`, s.id);
  });
  const segMap = new Map<string, string>(); // "s1" -> uuid
  const segById = new Map<string, Evidence>();
  const nameOf = (id: string | null) => {
    const s = active.find((x) => x.id === id);
    return s?.participants?.name ?? s?.label ?? "Participante";
  };
  (segments ?? []).forEach((s, i) => {
    segMap.set(`s${i + 1}`, s.id);
    segById.set(s.id, {
      segment_id: s.id,
      start: Number(s.start_seconds),
      end: Number(s.end_seconds),
      text: s.text,
      speaker: nameOf(s.speaker_id),
    });
  });

  const startedAt = meeting.started_at ?? meeting.created_at;
  const input: AnalysisInput = {
    meetingTitle: meeting.title,
    meetingStartedAt: startedAt,
    timeZone,
    durationSeconds: meeting.duration_seconds,
    template,
    speakers: active.map((s) => ({ id: spMap.get(s.id)!, name: nameOf(s.id), isIdentified: Boolean(s.participants) })),
    segments: (segments ?? []).map((s, i) => ({
      id: `s${i + 1}`,
      start: Number(s.start_seconds),
      end: Number(s.end_seconds),
      speakerId: s.speaker_id ? (spMap.get(s.speaker_id) ?? null) : null,
      text: s.text,
    })),
    userNotes: (notes ?? []).filter((n) => n.body).map((n) => ({ offsetSeconds: Number(n.offset_seconds), body: n.body! })),
  };

  if (meeting.mode === "ideas") return saveIdeas(admin, job, provider, input, segMap, tr.is_test);

  let res;
  try {
    res = await analyzeMeeting(provider, input);
  } catch (err) {
    throw toJobError(err, "A IA não conseguiu gerar os documentos. Vamos tentar de novo.");
  }
  // Documento de teste se a IA OU a transcrição forem de teste
  const isTest = res.isTest || tr.is_test;

  const minutesMd = renderMinutesMarkdown(res.analysis, {
    number: "{{NUMERO}}",
    template,
    organizationName: (meeting.organizations as { name: string } | null)?.name ?? null,
    meetingTitle: res.analysis.titulo || meeting.title,
    startedAtIso: startedAt,
    durationSeconds: meeting.duration_seconds,
    timeZone,
    participants: active.map((s) => ({
      name: nameOf(s.id),
      company: s.participants?.company ?? null,
      role: s.participants?.role_title ?? null,
      isIdentified: Boolean(s.participants),
    })),
    userNotes: input.userNotes,
    isTest,
  });

  const content: MeetingAnalysis = mapEvidenceIds(res.analysis, segMap);
  const tasks = res.analysis.tarefas.map((t) => ({
    title: t.titulo,
    description: t.descricao,
    assignee_name: t.responsavel,
    source_speaker_id: t.responsavel_speaker ? (spBack.get(t.responsavel_speaker) ?? null) : null,
    due_text: t.prazo_texto,
    due_date: t.prazo_data,
    priority: t.prioridade ? { baixa: "low", media: "medium", alta: "high", urgente: "urgent" }[t.prioridade] : null,
    evidence: t.evidencias
      .map((id) => segMap.get(id))
      .filter((id): id is string => Boolean(id))
      .map((id) => segById.get(id)!),
  }));

  const { data: saved, error } = await admin.rpc("save_analysis", {
    p_job_id: job.id,
    p_payload: {
      provider: res.provider,
      model: res.model,
      is_test: isTest,
      template,
      content,
      warnings: res.warnings,
      usage: res.usage,
      minutes_md: minutesMd,
      tasks,
    } as never,
  });
  if (error) throw new Error(`save_analysis: ${error.message}`);
  return { ...(saved as Record<string, unknown>), model: res.model, is_test: isTest, warnings: res.warnings.length };
}

/** Modo Ideias: lista de ideias organizadas, sem ata e sem tarefas sugeridas. */
async function saveIdeas(
  admin: Admin,
  job: Job,
  provider: NonNullable<ReturnType<typeof getLlmProvider>>,
  input: AnalysisInput,
  segMap: Map<string, string>,
  transcriptIsTest: boolean,
): Promise<Record<string, unknown>> {
  let res;
  try {
    res = await analyzeIdeas(provider, input);
  } catch (err) {
    throw toJobError(err, "A IA não conseguiu organizar as ideias. Vamos tentar de novo.");
  }
  const isTest = res.isTest || transcriptIsTest;
  const content: StoredIdeas = { modo: "ideias", ...mapEvidenceIds(res.analysis, segMap) };
  const { data: saved, error } = await admin.rpc("save_analysis", {
    p_job_id: job.id,
    p_payload: {
      provider: res.provider,
      model: res.model,
      is_test: isTest,
      template: "ideias",
      content,
      warnings: res.warnings,
      usage: res.usage,
      minutes_md: null,
      tasks: [],
    } as never,
  });
  if (error) throw new Error(`save_analysis: ${error.message}`);
  return {
    ...(saved as Record<string, unknown>),
    model: res.model,
    is_test: isTest,
    ideas: res.analysis.ideias.length,
    warnings: res.warnings.length,
  };
}
