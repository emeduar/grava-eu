import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * Etapa 4 (critérios 28.6 e 28.7): importar transcrição pronta, pastas,
 * etiquetas, busca, ações em lote, exportação em lote, lixeira, chaves de API,
 * API REST e MCP. Salva prints das telas em test-results/prints.
 * Precisa de SUPABASE_SERVICE_ROLE_KEY e NEXT_PUBLIC_SUPABASE_* do Supabase local.
 */

const ROOT = path.join(__dirname, "..", "..");
const PRINTS = path.join(ROOT, "test-results", "prints");
const env = {
  ...process.env,
  SUPABASE_URL: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
  ALLOW_TEST_PROVIDERS: "1",
  TRANSCRIPTION_PROVIDER: "fixture",
  AI_PROVIDER: "fixture",
};

const SRT = `1
00:00:01,000 --> 00:00:04,000
Gil: Vamos revisar o contrato de locação do galpão.

2
00:00:04,500 --> 00:00:08,000
Ivo: Concordo. O reajuste precisa mudar até sexta.
`;

function seedUser(): string {
  const email = `org.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@exemplo.com.br`;
  execFileSync("node", ["--import", "tsx", "scripts/seed-demo.ts", path.join(__dirname, "fixtures", "gravador.m4a"), email], {
    cwd: ROOT,
    env,
    encoding: "utf8",
  });
  execFileSync("node", ["--import", "tsx", "worker/local.ts", "--once"], { cwd: ROOT, env, stdio: "ignore" });
  return email;
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("SenhaForte123");
  await page.getByRole("button", { name: /^Entrar$/ }).click();
  await page.waitForURL(/dashboard/);
}

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(PRINTS, `${name}.png`), fullPage: true });

test.describe("organização, API e MCP", () => {
  test.describe.configure({ timeout: 180_000 });

  test("importa transcrição, organiza, exporta, usa a lixeira e acessa por API e MCP", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "Fluxo completo só no desktop.");
    const email = seedUser();
    await login(page, email);

    // 1) Importar transcrição pronta (SRT)
    await page.goto("/import");
    await page.getByRole("tab", { name: "Transcrição pronta" }).click();
    await page.locator('input[type=file][accept*=".srt"]').setInputFiles({
      name: "reuniao-contrato.srt",
      mimeType: "application/x-subrip",
      buffer: Buffer.from(SRT, "utf8"),
    });
    await expect(page.getByText("Legenda SRT · 2 falas · 2 participantes")).toBeVisible();
    await page.getByLabel("Título da conversa").fill("Reunião do contrato");
    await page.getByLabel(/Gerar resumo, ata e plano de ação/).uncheck();
    await shot(page, "01-importar-transcricao");
    await page.getByRole("button", { name: "Importar transcrição" }).click();
    await page.waitForURL(/\/meetings\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Reunião do contrato" })).toBeVisible();
    await expect(page.getByText("Transcrição importada").first()).toBeVisible();

    // 2) Pasta e etiqueta
    await page.goto("/meetings");
    await page.getByRole("button", { name: "Nova pasta" }).click();
    await page.getByRole("dialog").getByLabel("Nome da pasta").fill("Clientes");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("link", { name: /Clientes/ })).toBeVisible();
    await page.getByRole("button", { name: "Nova etiqueta" }).click();
    await page.getByRole("dialog").getByLabel("Nome da etiqueta").fill("Contrato");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("link", { name: /^Contrato/ })).toBeVisible();

    // 3) Busca no que foi dito, com trecho
    await page.getByLabel("Buscar conversas").fill("reajuste");
    await page.getByLabel("Buscar conversas").press("Enter");
    await page.waitForURL(/q=reajuste/);
    await expect(page.getByRole("link", { name: "Reunião do contrato" })).toBeVisible();
    await expect(page.getByText(/O reajuste precisa mudar/)).toBeVisible();

    // 4) Ações em lote: mover para a pasta e etiquetar
    const toolbar = page.getByRole("toolbar", { name: "Ações para as conversas selecionadas" });
    await page.getByLabel("Selecionar Reunião do contrato").check();
    await toolbar.getByLabel("Mover para a pasta").selectOption({ label: "Clientes" });
    await expect(page.getByText("1 conversa movida.")).toBeVisible();
    await page.getByLabel("Selecionar Reunião do contrato").check();
    await toolbar.getByLabel("Etiquetar").selectOption({ label: "Contrato" });
    await expect(page.getByText("Etiqueta aplicada em 1.")).toBeVisible();
    await page.getByRole("link", { name: /Clientes/ }).click();
    await expect(page.getByRole("link", { name: "Reunião do contrato" })).toBeVisible();
    await expect(page.getByText("Contrato", { exact: true }).first()).toBeVisible();
    await shot(page, "02-conversas-pasta-etiqueta");

    // 5) Exportação em lote (.zip)
    await page.goto("/meetings");
    await page.getByLabel("Selecionar todas desta página").check();
    await shot(page, "03-selecao-em-lote");
    await page.getByRole("toolbar").getByRole("button", { name: "Exportar" }).click();
    await page.getByLabel("Formato").selectOption("srt");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar" }).click()]);
    expect(download.suggestedFilename()).toBe("grava-eu-transcricoes-srt.zip");
    await page.keyboard.press("Escape");

    // 6) Lixeira e restaurar
    await page.goto("/meetings");
    await page.getByLabel("Selecionar Reunião do contrato").check();
    await page.getByRole("toolbar").getByRole("button", { name: "Lixeira" }).click();
    await expect(page.getByText(/enviada para a lixeira/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Reunião do contrato" })).toHaveCount(0);
    await page.getByRole("navigation", { name: "Visões" }).getByRole("link", { name: "Lixeira" }).click();
    await expect(page.getByText("Reunião do contrato")).toBeVisible();
    await shot(page, "04-lixeira");
    await page.getByLabel("Selecionar Reunião do contrato").check();
    await page.getByRole("toolbar").getByRole("button", { name: "Restaurar" }).click();
    await expect(page.getByText("1 conversa restaurada.")).toBeVisible();

    // 7) Chave de API no Perfil
    await page.goto("/profile");
    await page.getByRole("button", { name: "Nova chave" }).click();
    const dialog = page.getByRole("dialog", { name: "Nova chave de API" });
    await dialog.getByLabel("Nome").fill("Teste automático");
    await dialog.getByLabel("Permissão").selectOption("write");
    await dialog.getByRole("button", { name: "Criar chave" }).click();
    const token = await page.getByRole("dialog", { name: "Copie sua chave agora" }).getByLabel("Chave de API").inputValue();
    expect(token).toMatch(/^ge_[A-Za-z0-9_-]{30,}$/);
    await page.getByRole("button", { name: "Pronto" }).click();
    await expect(page.getByText("Teste automático")).toBeVisible();
    await shot(page, "05-perfil-chaves-api");

    // 8) API REST com a chave
    const auth = { Authorization: `Bearer ${token}` };
    const list = await page.request.get("/api/v1/meetings?q=contrato", { headers: auth });
    expect(list.status()).toBe(200);
    const body = await list.json();
    expect(body.data.map((m: { title: string }) => m.title)).toContain("Reunião do contrato");
    expect(list.headers()["x-ratelimit-limit"]).toBeTruthy();
    const meetingId = body.data.find((m: { title: string }) => m.title === "Reunião do contrato").id;
    const srt = await page.request.get(`/api/v1/meetings/${meetingId}/transcript?format=srt`, { headers: auth });
    expect(await srt.text()).toContain("Gil: Vamos revisar o contrato");
    expect((await page.request.get("/api/v1/meetings", { headers: { Authorization: "Bearer ge_falsa_000000000000000000000000000000" } })).status()).toBe(401);
    expect((await page.request.get("/api/v1/openapi.json")).status()).toBe(200);

    // 9) MCP (JSON-RPC por HTTP)
    const mcp = (msg: object) =>
      page.request.post("/api/mcp", {
        headers: { ...auth, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        data: { jsonrpc: "2.0", ...msg },
      });
    const init = await mcp({
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1.0.0" } },
    });
    expect(init.status()).toBe(200);
    const tools = await (await mcp({ id: 2, method: "tools/list", params: {} })).json();
    const names = tools.result.tools.map((t: { name: string }) => t.name);
    expect(names).toEqual(expect.arrayContaining(["list_meetings", "get_transcript", "search_meetings", "create_task"]));
    const call = await (await mcp({ id: 3, method: "tools/call", params: { name: "search_meetings", arguments: { query: "galpão" } } })).json();
    expect(JSON.stringify(call.result.content)).toContain("Reunião do contrato");
  });
});
