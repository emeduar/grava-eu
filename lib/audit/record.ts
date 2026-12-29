import type { Json } from "@/types/database";
import type { Sb } from "@/lib/core/meetings";

export type AuditEvent = {
  action: string;
  entityType?: string;
  entityId?: string | null;
  organizationId?: string | null;
  metadata?: Record<string, Json | undefined>;
};

const MAX_TEXT = 120;
const MAX_TITLES = 10;

/** Corta textos longos e listas grandes: o registro guarda só o necessário para a frase do Histórico. */
export function trimMetadata(meta: Record<string, Json | undefined>): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v === undefined) continue;
    if (typeof v === "string") out[k] = v.length > MAX_TEXT ? `${v.slice(0, MAX_TEXT - 1)}…` : v;
    else if (Array.isArray(v)) out[k] = v.slice(0, MAX_TITLES).map((x) => (typeof x === "string" && x.length > MAX_TEXT ? `${x.slice(0, MAX_TEXT - 1)}…` : x));
    else out[k] = v;
  }
  return out;
}

/**
 * Grava uma linha no registro de auditoria (usado pela tela Histórico).
 * Nunca derruba a ação do usuário: se o registro falhar, só avisa no log do servidor.
 */
export async function recordEvent(sb: Sb, e: AuditEvent): Promise<void> {
  try {
    const { error } = await sb.rpc("log_event", {
      p_action: e.action,
      p_organization_id: e.organizationId ?? undefined,
      p_entity_type: e.entityType,
      p_entity_id: e.entityId ?? undefined,
      p_metadata: trimMetadata(e.metadata ?? {}),
    });
    if (error) console.warn("[audit]", e.action, error.message);
  } catch (err) {
    console.warn("[audit]", e.action, err instanceof Error ? err.message : err);
  }
}
