import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * Etapa 3 (critérios 28.4 e 28.5) com provedores de TESTE (fixture):
 * transcrição, separação de vozes, "Quem está falando?", desfazer, evidências,
 * tarefas, edição/aprovação/versões da ata, exportação e compartilhamento.
 * Precisa de SUPABASE_SERVICE_ROLE_KEY e NEXT_PUBLIC_SUPABASE_* do Supabase local.
 */

const ROOT = path.join(__dirname, "..", "..");
const env = {
  ...process.env,
  SUPABASE_URL: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
  ALLOW_TEST_PROVIDERS: "1",
  TRANSCRIPTION_PROVIDER: "fixture",
  AI_PROVIDER: "fixture",
};

function seedMeeting(): { email: string; meetingId: string } {
  const email = `docs.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@exemplo.com.br`;
  const out = execFileSync(
    "node",
    ["--import", "tsx", "scripts/seed-demo.ts", path.join(__dirname, "fixtures", "gravador.m4a"), email],
    { cwd: ROOT, env, encoding: "utf8" },
  );
  const { meeting_id } = JSON.parse(out.trim().split("\n").pop()!);
  execFileSync("node", ["--import", "tsx", "worker/local.ts", "--once"], { cwd: ROOT, env, stdio: "ignore" });
  return { email, meetingId: meeting_id };
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("SenhaForte123!");
  await page.getByRole("button", { name: /^Entrar$/ }).click();
  await page.waitForURL(/dashboard/);
}

test.describe("transcrição, participantes e documentos", () => {
  test.describe.configure({ timeout: 120_000 });

  test("exporta os dados e permite excluir a conta de teste após reautenticar", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "Fluxo de privacidade roda no desktop.");
    const { email } = seedMeeting();
    await login(page, email);
    await page.goto("/profile");

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Exportar meus dados" }).click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const exported = JSON.parse(await fs.readFile(downloadPath!, "utf8")) as { exportedAt: string; meetings: unknown[] };
    expect(exported.exportedAt).toBeTruthy();
    expect(Array.isArray(exported.meetings)).toBe(true);

    await page.getByLabel("Senha atual").fill("SenhaForte123!");
    await page.getByLabel("Digite EXCLUIR para confirmar").fill("EXCLUIR");
    await page.getByRole("button", { name: "Excluir conta permanentemente" }).click();
    await expect(page.getByText("Conta excluída.")).toBeVisible();
    await page.waitForURL("/");
  });

  test("identifica participante, confere evidência, aprova e exporta a ata, compartilha", async ({ page, browser }) => {
    const { email, meetingId } = seedMeeting();
    await login(page, email);
    await page.goto(`/meetings/${meetingId}`);
    await expect(page.getByText("Dados de TESTE.")).toBeVisible();

    // Transcrição com vozes separadas e marcações
    await page.getByRole("tab", { name: /^Transcrição/ }).click();
    await expect(page.getByRole("heading", { name: "Participantes" })).toBeVisible();
    await expect(page.getByText("Trecho inaudível").first()).toBeVisible();
    await expect(page.getByText("Participante 3", { exact: true }).first()).toBeVisible();

    // "Quem está falando?" — todas as falas da voz
    await page.getByRole("button", { name: "Quem está falando?" }).nth(1).click();
    const dialog = page.getByRole("dialog", { name: "Identificar participante" });
    await expect(dialog.getByRole("button", { name: "Ouvir trecho da voz" })).toBeVisible();
    await dialog.getByLabel("Nome").fill("Mariana Silva");
    await dialog.getByLabel("Empresa").fill("Empresa XYZ");
    await dialog.getByLabel("Cargo").fill("Diretora");
    await dialog.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText("Mariana Silva").first()).toBeVisible();
    await expect(page.getByText("Diretora · Empresa XYZ")).toBeVisible();

    // A ata em rascunho e as tarefas são atualizadas com o nome
    await page.getByRole("tab", { name: /^Ata/ }).click();
    await expect(page.getByRole("cell", { name: "Mariana Silva" })).toBeVisible();

    // Desfazer pelo histórico e refazer
    await page.getByRole("tab", { name: /^Transcrição/ }).click();
    await page.getByRole("button", { name: "Histórico" }).click();
    await expect(page.getByText(/agora são de Mariana Silva/)).toBeVisible();
    await page.getByRole("button", { name: "Desfazer" }).click();
    await expect(page.getByText("Alteração desfeita.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Mariana Silva")).toHaveCount(0);

    // Corrigir uma fala isolada
    await page.getByRole("button", { name: "Mais opções desta fala" }).first().click();
    await page.getByRole("menuitem", { name: "Quem está falando? (só esta fala)" }).click();
    const d2 = page.getByRole("dialog", { name: "Identificar participante" });
    await expect(d2.getByLabel("Aplicar somente nesta fala")).toBeChecked();
    await d2.getByLabel("Nome").fill("Eduardo");
    await d2.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByRole("button", { name: "Eduardo: quem está falando?" })).toHaveCount(1);

    // Evidências do resumo
    await page.getByRole("tab", { name: /^Resumo/ }).click();
    await page.getByRole("button", { name: /Ver evidência/ }).first().click();
    await expect(page.getByText("Trechos originais da conversa")).toBeVisible();
    await page.keyboard.press("Escape");

    // Plano de ação: tarefa sem responsável fica "Não definido"; confirmar
    await page.getByRole("tab", { name: /^Plano de ação/ }).click();
    await expect(page.getByText("Não definido").first()).toBeVisible();
    await page.getByRole("button", { name: "Confirmar" }).first().click();
    await expect(page.getByText("Tarefa confirmada.")).toBeVisible();

    // Ata: editar (nova versão), aprovar e ver versões
    await page.getByRole("tab", { name: /^Ata/ }).click();
    await page.getByRole("button", { name: "Editar" }).click();
    const editor = page.getByLabel("Texto da ata");
    await editor.fill((await editor.inputValue()) + "\n\nObservação adicionada no teste.");
    await page.getByRole("button", { name: "Salvar nova versão" }).click();
    await expect(page.getByText("Nova versão salva como rascunho.")).toBeVisible();
    await page.getByRole("button", { name: "Aprovar" }).click();
    await expect(page.getByText(/^Aprovada · v\d+$/)).toBeVisible();
    await page.getByRole("button", { name: /^Versões/ }).click();
    await expect(page.getByRole("dialog").getByText("Gerada pela IA", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");

    // Exportação
    for (const [format, type, magic] of [
      ["pdf", "application/pdf", "%PDF"],
      ["docx", "application/vnd.openxmlformats", "PK"],
      ["md", "text/markdown", "<!--"],
    ] as const) {
      const res = await page.request.get(`/meetings/${meetingId}/export?doc=minutes&format=${format}`);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain(type);
      const body = await res.body();
      expect(body.subarray(0, 4).toString("latin1").startsWith(magic.slice(0, 2))).toBe(true);
    }

    // Compartilhar por link e abrir sem login
    await page.getByRole("button", { name: "Compartilhar" }).click();
    await page.getByRole("button", { name: "Criar link" }).click();
    const link = await page.getByLabel("Link criado").inputValue();
    expect(link).toMatch(/\/s\/[0-9a-f]{48}$/);
    const anon = await browser.newContext();
    const p2 = await anon.newPage();
    await p2.goto(link);
    await expect(p2.getByText("Compartilhado com você · somente leitura")).toBeVisible();
    await expect(p2.getByText("Ata aprovada")).toBeVisible();
    const token = new URL(link).pathname.split("/").pop();
    expect(token).toMatch(/^[0-9a-f]{48}$/);

    // Links públicos devem carregar o módulo e exportar cada formato.
    for (const [format, type] of [
      ["pdf", "application/pdf"],
      ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
      ["md", "text/markdown"],
    ] as const) {
      const res = await p2.request.get(`/s/${token}/export?format=${format}`);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toContain(type);
      expect((await res.body()).length).toBeGreaterThan(0);
    }
    await anon.close();
  });

  test("exportação de link inválido devolve erro de cliente, não 500", async ({ request }) => {
    const malformed = await request.get("/s/invalid-token/export?format=pdf");
    expect(malformed.status()).toBe(400);
    const unknown = await request.get("/s/000000000000000000000000000000000000000000000000/export?format=pdf");
    expect(unknown.status()).toBe(404);
  });
});
