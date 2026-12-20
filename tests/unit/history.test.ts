import { describe, expect, it, vi } from "vitest";
import {
  actionsForFilter,
  describeAuditEntry,
  groupHistoryByDay,
  HIDDEN_ACTIONS,
  KNOWN_ACTIONS,
  parseHistoryFilter,
  type AuditEntry,
} from "@/lib/audit/catalog";
import { recordEvent, trimMetadata } from "@/lib/audit/record";
import type { Sb } from "@/lib/core/meetings";

const MEETING = "11111111-1111-4111-8111-111111111111";

const entry = (action: string, metadata: unknown = {}, extra: Partial<AuditEntry> = {}): AuditEntry => ({
  id: 1,
  action,
  entity_type: "meeting",
  entity_id: MEETING,
  metadata,
  created_at: "2026-12-20T15:00:00Z",
  ...extra,
});

describe("Histórico: frases", () => {
  it("descreve renomear com o nome antigo e o novo", () => {
    const item = describeAuditEntry(entry("meeting.renamed", { from: "Reunião 1", to: "Kickoff" }));
    expect(item.text).toBe("Renomeou a conversa “Reunião 1” para “Kickoff”");
    expect(item.kind).toBe("changed");
    expect(item.href).toBe(`/meetings/${MEETING}`);
  });

  it("lixeira e exclusão de vez contam como exclusão e não têm link", () => {
    const trashed = describeAuditEntry(entry("meeting.trashed", { count: 1, titles: ["Venda"] }));
    expect(trashed).toMatchObject({ kind: "deleted", text: "Mandou para a lixeira a conversa “Venda”", href: null });
    const purged = describeAuditEntry(entry("meeting.purged", { count: 3 }, { entity_id: null }));
    expect(purged).toMatchObject({ kind: "deleted", href: null });
    expect(purged.text).toContain("3 conversas");
  });

  it("ações em lote com várias conversas não apontam para uma só", () => {
    const item = describeAuditEntry(entry("meeting.archived", { value: true, count: 4, titles: ["a", "b"] }, { entity_id: null }));
    expect(item.text).toBe("Arquivou 4 conversas");
    expect(item.href).toBeNull();
  });

  it("tarefa alterada mostra o título e os campos em português", () => {
    const item = describeAuditEntry(
      entry("task.updated", { title: "Enviar proposta", meeting_id: MEETING, fields: ["status", "due_at"] }, { entity_type: "action_item" }),
    );
    expect(item.text).toBe("Alterou a tarefa “Enviar proposta” (status, prazo)");
    expect(item.href).toBe(`/meetings/${MEETING}`);
  });

  it("tarefa excluída ainda leva para a conversa", () => {
    const item = describeAuditEntry(entry("task.deleted", { title: "X", meeting_id: MEETING }, { entity_type: "action_item", entity_id: null }));
    expect(item).toMatchObject({ kind: "deleted", href: `/meetings/${MEETING}` });
  });

  it("pasta excluída sem nome não deixa espaço sobrando", () => {
    expect(describeAuditEntry(entry("folder.deleted", {}, { entity_type: "folder" })).text).toBe(
      "Excluiu a pasta (as conversas foram para “Sem pasta”)",
    );
  });

  it("metadados estranhos não quebram a tela", () => {
    expect(describeAuditEntry(entry("meeting.renamed", null)).text).toBe("Renomeou a conversa para um novo nome");
    expect(describeAuditEntry(entry("task.created", [1, 2])).text).toBe("Criou a tarefa sem título");
    const unknown = describeAuditEntry(entry("algo.novo"));
    expect(unknown).toMatchObject({ kind: "other", text: "Ação registrada: algo.novo" });
  });
});

describe("Histórico: filtros", () => {
  it("Exclusões traz só ações de exclusão", () => {
    const deleted = actionsForFilter("deleted")!;
    expect(deleted).toEqual(expect.arrayContaining(["meeting.trashed", "meeting.purged", "task.deleted", "folder.deleted", "tag.deleted"]));
    expect(deleted).not.toContain("meeting.renamed");
  });

  it("Alterações não mistura exclusões", () => {
    const changed = actionsForFilter("changed")!;
    expect(changed).toContain("meeting.renamed");
    expect(changed).toContain("task.updated");
    expect(changed).not.toContain("task.deleted");
  });

  it("Tudo usa a lista de ocultas, que não tem ação do catálogo", () => {
    expect(actionsForFilter("all")).toBeNull();
    for (const a of HIDDEN_ACTIONS) expect(KNOWN_ACTIONS).not.toContain(a);
  });

  it("filtro inválido vira Tudo", () => {
    expect(parseHistoryFilter("deleted")).toBe("deleted");
    expect(parseHistoryFilter("drop table")).toBe("all");
    expect(parseHistoryFilter(undefined)).toBe("all");
    expect(parseHistoryFilter(["deleted"])).toBe("all");
  });
});

describe("Histórico: agrupar por dia", () => {
  it("usa Hoje, Ontem e a data, no fuso da pessoa", () => {
    const now = new Date("2026-12-20T15:00:00Z"); // 12h em São Paulo
    const items = [
      "2026-12-20T14:00:00Z",
      "2026-12-20T02:30:00Z", // 23h30 do dia 19 em São Paulo
      "2026-12-18T12:00:00Z",
    ].map((at, i) => ({ ...describeAuditEntry(entry("profile.updated")), id: String(i), at }));
    const days = groupHistoryByDay(items, "America/Sao_Paulo", now);
    expect(days.map((d) => d.label)).toEqual(["Hoje", "Ontem", "18 de dezembro de 2026"]);
    expect(days.map((d) => d.items.length)).toEqual([1, 1, 1]);
  });
});

describe("registro de eventos", () => {
  it("corta textos longos e listas grandes, e tira campos vazios", () => {
    const out = trimMetadata({ title: "a".repeat(500), titles: Array.from({ length: 30 }, (_, i) => `t${i}`), skip: undefined, n: 3 });
    expect((out.title as string).length).toBe(120);
    expect(out.titles).toHaveLength(10);
    expect(out).not.toHaveProperty("skip");
    expect(out.n).toBe(3);
  });

  it("chama log_event com os campos do banco", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    await recordEvent({ rpc } as unknown as Sb, { action: "task.deleted", entityType: "action_item", entityId: MEETING, metadata: { title: "X" } });
    expect(rpc).toHaveBeenCalledWith("log_event", {
      p_action: "task.deleted",
      p_organization_id: undefined,
      p_entity_type: "action_item",
      p_entity_id: MEETING,
      p_metadata: { title: "X" },
    });
  });

  it("se o registro falhar, a ação do usuário continua", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(recordEvent({ rpc: vi.fn().mockRejectedValue(new Error("rede")) } as unknown as Sb, { action: "x" })).resolves.toBeUndefined();
    await expect(recordEvent({ rpc: vi.fn().mockResolvedValue({ error: { message: "negado" } }) } as unknown as Sb, { action: "x" })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
