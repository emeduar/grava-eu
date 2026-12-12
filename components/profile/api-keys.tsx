"use client";

import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createApiKeyAction, revokeApiKeyAction } from "@/lib/actions/organize";

export type ApiKeyRow = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  lastUsedVia: string | null;
  createdAt: string;
  expired: boolean;
};

/**
 * Chaves para a API REST e o MCP (spec 18/19). A chave completa aparece uma
 * única vez, na criação; o banco guarda só o hash. Revogar é imediato.
 */
export function ApiKeys({ keys, timeZone, origin }: { keys: ApiKeyRow[]; timeZone: string; origin: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [write, setWrite] = useState(false);
  const [days, setDays] = useState("90");
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<ApiKeyRow | null>(null);
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone });

  function create(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await createApiKeyAction({
        name,
        write,
        expiresDays: days === "never" ? null : (Number(days) as 30 | 90 | 365),
      });
      if (!r.ok || !r.data) return void toast.error(r.ok ? "Não foi possível criar a chave." : r.error);
      setToken(r.data.token);
      setName("");
      router.refresh();
    });
  }

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Copiado.");
    window.setTimeout(() => setCopied(false), 2000);
  }

  const closeCreate = (o: boolean) => {
    setOpen(o);
    if (!o) {
      setToken(null);
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      {keys.length ? (
        <ul className="divide-y rounded-xl border">
          {keys.map((k) => {
            const expired = k.expired;
            return (
              <li key={k.id} className="flex items-start gap-3 p-3">
                <KeyRound className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate font-medium">{k.name}</p>
                  <p className="text-muted-foreground font-mono text-xs">{k.prefix}…</p>
                  <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                    <span>{k.scopes.includes("write") ? "Ler e alterar" : "Só leitura"}</span>
                    <span>{k.expiresAt ? `${expired ? "Venceu" : "Vence"} em ${fmt.format(new Date(k.expiresAt))}` : "Sem validade"}</span>
                    <span>
                      {k.lastUsedAt
                        ? `Último uso ${fmt.format(new Date(k.lastUsedAt))}${k.lastUsedVia ? ` (${k.lastUsedVia === "mcp" ? "MCP" : "API"})` : ""}`
                        : "Nunca usada"}
                    </span>
                  </div>
                </div>
                {expired ? <Badge variant="warning">Vencida</Badge> : null}
                <Button size="icon-sm" variant="ghost" aria-label={`Revogar ${k.name}`} onClick={() => setRevoking(k)}>
                  <Trash2 aria-hidden />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">Nenhuma chave criada.</p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setOpen(true)}>
          <Plus aria-hidden /> Nova chave
        </Button>
        <Button variant="link" asChild>
          <a href="/api/docs" target="_blank" rel="noreferrer">
            Ver a documentação da API
          </a>
        </Button>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Como conectar a um assistente de IA (MCP)</summary>
        <div className="text-muted-foreground mt-2 space-y-2">
          <p>No Claude, ChatGPT ou outro assistente compatível com MCP, adicione um servidor remoto com:</p>
          <p>
            Endereço: <code className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">{origin}/api/mcp</code>
          </p>
          <p>
            Cabeçalho: <code className="bg-muted rounded px-1.5 py-0.5 font-mono text-xs">Authorization: Bearer sua-chave</code>
          </p>
          <p>O assistente enxerga só o que você enxerga. Use uma chave “só leitura” se ele não precisar alterar nada.</p>
        </div>
      </details>

      <Dialog open={open} onOpenChange={closeCreate}>
        <DialogContent title={token ? "Copie sua chave agora" : "Nova chave de API"} description={token ? "Por segurança, ela não será mostrada de novo." : undefined}>
          {token ? (
            <div className="space-y-4">
              <div className="flex gap-2">
                <Input readOnly value={token} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Chave de API" />
                <Button variant="outline" size="icon" aria-label="Copiar chave" onClick={() => copy(token)}>
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                </Button>
              </div>
              <Alert variant="warning">
                <p className="text-sm">Guarde a chave num gerenciador de senhas. Quem tiver a chave acessa suas conversas como se fosse você.</p>
              </Alert>
              <div className="flex justify-end">
                <Button onClick={() => closeCreate(false)}>Pronto</Button>
              </div>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={create}>
              <div className="space-y-2">
                <Label htmlFor="key-name">Nome</Label>
                <Input id="key-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Claude no notebook" autoFocus />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="key-scope">Permissão</Label>
                  <Select id="key-scope" value={write ? "write" : "read"} onChange={(e) => setWrite(e.target.value === "write")}>
                    <option value="read">Só leitura</option>
                    <option value="write">Ler e alterar</option>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="key-days">Validade</Label>
                  <Select id="key-days" value={days} onChange={(e) => setDays(e.target.value)}>
                    <option value="30">30 dias</option>
                    <option value="90">90 dias</option>
                    <option value="365">1 ano</option>
                    <option value="never">Sem validade</option>
                  </Select>
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={pending || !name.trim()}>
                  Criar chave
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={revoking !== null} onOpenChange={(o) => !o && setRevoking(null)}>
        <DialogContent title={`Revogar "${revoking?.name ?? ""}"?`} description="Tudo o que usa essa chave para de funcionar na hora.">
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRevoking(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                const id = revoking!.id;
                setRevoking(null);
                start(async () => {
                  const r = await revokeApiKeyAction(id);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Chave revogada.");
                  router.refresh();
                });
              }}
            >
              Revogar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
