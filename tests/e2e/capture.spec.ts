import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

/**
 * Etapa 2: gravação real (microfone falso do Chrome), recuperação de gravação
 * interrompida e central de importação, contra o Supabase local.
 */

const FIXTURES = path.join(__dirname, "fixtures");

async function signUpAndSkipOnboarding(page: Page) {
  const email = `cap.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@exemplo.com.br`;
  await page.goto("/signup");
  await page.getByLabel("Nome completo").fill("Teste Captura");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("SenhaForte123");
  await page.getByRole("checkbox", { name: /Informei os participantes/ }).check();
  await page.getByRole("button", { name: "Criar conta grátis" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByText("Outro", { exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar sem testar" }).click();
  await page.getByRole("button", { name: "Ir para o início" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

async function startRecording(page: Page, title: string) {
  await page.goto("/recording", { waitUntil: "networkidle" });
  await page.getByLabel("Título da conversa").fill(title);
  await page.getByRole("checkbox", { name: /Informei os participantes/ }).check();
  await page.getByRole("button", { name: "Iniciar gravação" }).click();
  await expect(page.getByText(/Gravando/)).toBeVisible({ timeout: 15_000 });
}

test.describe("captura e importação", () => {
  test.describe.configure({ timeout: 120_000 });

  test("grava, marca, anota, salva na nuvem e toca no player", async ({ page }) => {
    await signUpAndSkipOnboarding(page);
    await startRecording(page, "Reunião de teste");
    await page.waitForTimeout(3000);
    await page.getByRole("button", { name: "Marcar momento importante" }).click();
    await page.getByPlaceholder("Escreva uma nota…").fill("Precisamos revisar a proposta.");
    await page.getByRole("button", { name: "Anotar" }).click();
    await page.getByRole("button", { name: "Pausar" }).click();
    await expect(page.getByText("Pausado")).toBeVisible();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.waitForTimeout(2500);
    await page.getByRole("button", { name: "Parar e salvar" }).click();
    await expect(page.getByText("Gravação salva na nuvem").first()).toBeVisible({ timeout: 45_000 });

    await page.getByRole("link", { name: "Abrir conversa" }).click();
    await expect(page.getByRole("heading", { name: "Reunião de teste" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Player de áudio" })).toBeVisible();
    await page.getByRole("tab", { name: /^Notas/ }).click();
    await expect(page.getByText("Precisamos revisar a proposta.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Ir para 00:0\d: Momento marcado$/ })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Player de áudio" }).getByRole("button", { name: "Tocar" }),
    ).toBeVisible();
    await page.getByRole("tab", { name: /^Processamento/ }).click();
    await expect(page.getByText("Preparar o áudio")).toBeVisible();
  });

  test("recupera uma gravação interrompida", async ({ page }) => {
    await signUpAndSkipOnboarding(page);
    await startRecording(page, "Gravação que caiu");
    await page.waitForTimeout(5000);
    // Simula o fechamento inesperado da aba no meio da gravação
    await page.goto("about:blank");
    await page.waitForTimeout(11_000);
    await page.goto("/recording", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Gravações para recuperar" })).toBeVisible();
    await expect(page.getByText("Gravação que caiu")).toBeVisible();
    await page.getByRole("button", { name: "Enviar agora" }).click();
    await page.getByRole("link", { name: "Abrir conversa" }).click();
    await expect(page.getByRole("heading", { name: "Gravação que caiu" })).toBeVisible();
  });

  test("importa em lote, recusa formato inválido e detecta duplicado", async ({ page }) => {
    await signUpAndSkipOnboarding(page);
    await page.goto("/import", { waitUntil: "networkidle" });
    const files = [
      "reuniao-cliente.mp3",
      "gravador.m4a",
      "PTT-20241210-WA0001.opus",
      "video-reuniao.mp4",
      "Call recording Joao_20241210_143000.m4a",
    ].map((f) => path.join(FIXTURES, f));
    await page.locator("#import-input").setInputFiles([...files, path.join(FIXTURES, "..", "auth.spec.ts")]);
    await expect(page.getByText("5 de 6 concluídos")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/Formato não aceito/)).toBeVisible();
    await expect(page.getByRole("list").getByText("WhatsApp", { exact: true })).toBeVisible();
    await expect(page.getByRole("list").getByText("Ligação gravada", { exact: true })).toBeVisible();

    await page.locator("#import-input").setInputFiles([files[0]]);
    await expect(page.getByText("Este arquivo já foi importado")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: "Abrir existente" })).toBeVisible();

    await page.goto("/meetings");
    await expect(page.getByText("Áudio do WhatsApp")).toBeVisible();
    await expect(page.getByText("Call recording Joao 20241210 143000")).toBeVisible();
  });
});
