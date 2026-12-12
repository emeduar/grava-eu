"use client";

import { Copy, Link2, Share2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createShareLink, revokeShare, revokeShareLink, shareMeeting } from "@/lib/actions/documents";
import { errorMessage, useDocs } from "./context";

/**
 * Compartilhar com controle de acesso (spec 12.2): convite por e-mail como
 * leitor ou editor, e link só de leitura com validade. Tudo pode ser revogado.
 */
export function ShareButton({ timeZone }: { timeZone: string }) {
  const { meetingId, docs } = useDocs();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [permission, setPermission] = useState<"viewer" | "editor">("viewer");
  const [days, setDays] = useState("7");
  const [withTranscript, setWithTranscript] = useState(false);
  const [newLink, setNewLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (docs.permission !== "owner") return null;
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone });
  const linkUrl = (token: string) => `${window.location.origin}/s/${token}`;

  function act(fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, msg: string, after?: (d: unknown) => void) {
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(errorMessage(res.error ?? ""));
      else {
        toast.success(msg);
        after?.(res.data);
        router.refresh();
      }
    });
  }

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <Share2 aria-hidden /> Compartilhar
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Compartilhar conversa" description="Só quem você escolher terá acesso. Você pode revogar quando quiser.">
          <div className="space-y-6">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                act(() => shareMeeting(meetingId, email, permission), "Acesso liberado.", () => setEmail(""));
              }}
            >
              <h3 className="font-semibold">Convidar pessoas</h3>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Label htmlFor="share-email" className="sr-only">
                  E-mail
                </Label>
                <Input
                  id="share-email"
                  type="email"
                  required
                  placeholder="email@empresa.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Label htmlFor="share-perm" className="sr-only">
                  Permissão
                </Label>
                <Select
                  id="share-perm"
                  value={permission}
                  onChange={(e) => setPermission(e.target.value as "viewer")}
                  className="sm:w-40"
                >
                  <option value="viewer">Pode ver</option>
                  <option value="editor">Pode editar</option>
                </Select>
                <Button type="submit" disabled={pending || !email}>
                  Convidar
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                A pessoa entra com esse e-mail no Grava Eu. “Pode editar” permite corrigir participantes, a ata e as tarefas.
              </p>
              {docs.shares.length ? (
                <ul className="divide-y rounded-xl border">
                  {docs.shares.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 p-2.5 text-sm">
                      <span className="min-w-0 flex-1 truncate">{s.email}</span>
                      <span className="text-muted-foreground">{s.permission === "editor" ? "Pode editar" : "Pode ver"}</span>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Remover acesso de ${s.email}`}
                        onClick={() => act(() => revokeShare(meetingId, s.id), "Acesso removido.")}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </form>

            <div className="space-y-3">
              <h3 className="font-semibold">Link só de leitura</h3>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Label htmlFor="link-days" className="shrink-0 text-sm">
                  Válido por
                </Label>
                <Select id="link-days" value={days} onChange={(e) => setDays(e.target.value)} className="sm:w-36">
                  <option value="1">1 dia</option>
                  <option value="7">7 dias</option>
                  <option value="30">30 dias</option>
                  <option value="90">90 dias</option>
                </Select>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={withTranscript}
                    onChange={(e) => setWithTranscript(e.target.checked)}
                    className="accent-primary size-4"
                  />
                  Incluir transcrição
                </label>
              </div>
              <Button
                variant="outline"
                disabled={pending}
                onClick={() =>
                  act(
                    () => createShareLink(meetingId, Number(days), withTranscript),
                    "Link criado.",
                    (token) => setNewLink(typeof token === "string" ? linkUrl(token) : null),
                  )
                }
              >
                <Link2 aria-hidden /> Criar link
              </Button>
              {newLink ? (
                <div className="flex gap-2">
                  <Input readOnly value={newLink} aria-label="Link criado" onFocus={(e) => e.currentTarget.select()} />
                  <Button
                    variant="secondary"
                    onClick={() => navigator.clipboard.writeText(newLink).then(() => toast.success("Link copiado."))}
                  >
                    <Copy aria-hidden /> Copiar
                  </Button>
                </div>
              ) : null}
              {docs.links.length ? (
                <ul className="divide-y rounded-xl border">
                  {docs.links.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-2 p-2.5 text-sm">
                      <span className="min-w-0 flex-1">
                        Link até {fmt.format(new Date(l.expiresAt))}
                        {l.includeTranscript ? " · com transcrição" : ""} · {l.accessCount}{" "}
                        {l.accessCount === 1 ? "acesso" : "acessos"}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigator.clipboard.writeText(linkUrl(l.token)).then(() => toast.success("Link copiado."))}
                      >
                        <Copy aria-hidden /> Copiar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => act(() => revokeShareLink(meetingId, l.id), "Link desativado.")}
                      >
                        Desativar
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
