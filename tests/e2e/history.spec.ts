import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * Tela Histórico (Aula 12, critério 3): alterações e exclusões feitas no app
 * aparecem com data e hora, filtram por tipo e não vazam para outra conta.
 * Precisa do Supabase local (SUPABASE_SERVICE_ROLE_KEY e NEXT_PUBLIC_SUPABASE_*).
 */

const ROOT = path.join(__dirname, "..", "..");
const PRINTS = path.join(ROOT, "test-results", "prints");
const env = { ...process.env, SUPABASE_URL: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL };
const MEETING = "Reunião de planejamento comercial";

function seedUser(prefix: string): string {
  const email = `${prefix}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@exemplo.com.br`;
  execFileSync("node", ["--import", "tsx", "scripts/seed-demo.ts", path.join(__dirname, "fixtures", "gravador.m4a"), email], {
    cwd: ROOT,
    env,
    encoding: "utf8",
  });
  return email;
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("SenhaForte123!");
  await page.getByRole("button", { name: /^Entrar$/ }).click();
  await page.waitForURL(/dashboard/);
}

test.describe("Histórico", () => {
  test.describe.configure({ timeout: 150_000 });

  test("mostra alterações e exclusões, filtra e não mostra o que é de outra pessoa", async ({ page, browser }, info) => {
    const email = seedUser("hist");
    await login(page, email);

    // Alterações e exclusões pela tela de Conversas
    await page.goto("/meetings");
    await page.getByRole("button", { name: "Nova pasta" }).click();
    await page.getByRole("dialog").getByLabel("Nome da pasta").fill("Clientes");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Pasta criada.")).toBeVisible();
    await page.getByRole("button", { name: "Renomear Clientes" }).click();
    await page.getByRole("dialog").getByLabel("Novo nome").fill("Clientes VIP");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Pasta renomeada.")).toBeVisible();

    const toolbar = page.getByRole("toolbar", { name: "Ações para as conversas selecionadas" });
    await page.getByLabel(`Selecionar ${MEETING}`).check();
    await toolbar.getByLabel("Mover para a pasta").selectOption({ label: "Clientes VIP" });
    await expect(page.getByText("1 conversa movida.")).toBeVisible();
    await page.getByLabel(`Selecionar ${MEETING}`).check();
    await toolbar.getByRole("button", { name: "Lixeira" }).click();
    await expect(page.getByText(/enviada para a lixeira/)).toBeVisible();

    await page.getByRole("button", { name: "Apagar Clientes VIP" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Apagar pasta" }).click();
    await expect(page.getByText("Pasta apagada.")).toBeVisible();

    // Histórico: tudo, do mais novo para o mais antigo
    await page.goto("/history");
    await expect(page.getByRole("heading", { name: "Histórico", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Hoje" })).toBeVisible();
    const items = page.locator("li[data-kind]");
    await expect(items.first()).toContainText("Excluiu a pasta “Clientes VIP”");
    await expect(page.getByText(`Mandou para a lixeira a conversa “${MEETING}”`)).toBeVisible();
    await expect(page.getByText(`Moveu a conversa “${MEETING}” para a pasta “Clientes VIP”`)).toBeVisible();
    await expect(page.getByText("Renomeou a pasta “Clientes” para “Clientes VIP”")).toBeVisible();
    await expect(page.getByText("Criou a pasta “Clientes”")).toBeVisible();
    await expect(page.getByText("Criou a conta no Grava Eu")).toBeVisible();
    await page.screenshot({ path: path.join(PRINTS, `historico-${info.project.name}.png`), fullPage: true });

    // Filtro Exclusões
    await page.getByRole("navigation", { name: "Filtrar histórico" }).getByRole("link", { name: "Exclusões" }).click();
    await page.waitForURL(/filtro=deleted/);
    await expect(page.locator("li[data-kind]")).toHaveCount(2);
    await expect(page.locator("li[data-kind=changed]")).toHaveCount(0);
    await page.screenshot({ path: path.join(PRINTS, `historico-exclusoes-${info.project.name}.png`), fullPage: true });

    // Filtro Alterações
    await page.getByRole("navigation", { name: "Filtrar histórico" }).getByRole("link", { name: "Alterações" }).click();
    await page.waitForURL(/filtro=changed/);
    await expect(page.getByText("Renomeou a pasta “Clientes” para “Clientes VIP”")).toBeVisible();
    await expect(page.locator("li[data-kind=deleted]")).toHaveCount(0);

    // Outra conta não vê nada disso
    const other = await browser.newContext({ ...info.project.use, baseURL: info.project.use.baseURL });
    const page2 = await other.newPage();
    await login(page2, seedUser("hist2"));
    await page2.goto("/history");
    await expect(page2.getByText("Criou a conta no Grava Eu")).toBeVisible();
    await expect(page2.getByText(/Clientes VIP/)).toHaveCount(0);
    await other.close();
  });
});
