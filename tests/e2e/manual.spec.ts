import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * Gera os prints e os vídeos curtos do Manual (/manual), com dados de exemplo
 * no Supabase local. Saída em test-results/prints/manual (vai no artefato do CI).
 */

const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "test-results", "prints", "manual");
const env = {
  ...process.env,
  SUPABASE_URL: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
  ALLOW_TEST_PROVIDERS: "1",
  TRANSCRIPTION_PROVIDER: "fixture",
  AI_PROVIDER: "fixture",
};

function seedUser(): string {
  const email = `ana.${Math.random().toString(36).slice(2, 6)}@exemplo.com.br`;
  execFileSync(
    "node",
    ["--import", "tsx", "scripts/seed-demo.ts", path.join(__dirname, "fixtures", "gravador.m4a"), email],
    {
      cwd: ROOT,
      env,
      encoding: "utf8",
    },
  );
  execFileSync("node", ["--import", "tsx", "worker/local.ts", "--once"], { cwd: ROOT, env, stdio: "ignore" });
  return email;
}

/** O aviso "Dados de TESTE" é só do ambiente de testes: some nos prints e vídeos do manual. */
async function hideTestBanner(page: Page) {
  await page.addInitScript(() => {
    const hide = () =>
      document.querySelectorAll("strong").forEach((el) => {
        if (el.textContent === "Dados de TESTE.") {
          const box = el.parentElement?.parentElement;
          if (box) box.style.display = "none";
        }
      });
    new MutationObserver(hide).observe(document, { subtree: true, childList: true });
  });
}

async function login(page: Page, email: string) {
  await hideTestBanner(page);
  await page.goto("/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("SenhaForte123");
  await page.getByRole("button", { name: /^Entrar$/ }).click();
  await page.waitForURL(/dashboard/);
}

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

/** Abre uma janela que grava vídeo, roda o roteiro e salva como <nome>.webm. */
async function film(
  browser: Browser,
  baseURL: string,
  email: string,
  name: string,
  size: { width: number; height: number },
  script: (page: Page) => Promise<void>,
  mobile = false,
) {
  const dir = path.join(OUT, "raw");
  const ctx = await browser.newContext({
    baseURL,
    viewport: size,
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    permissions: ["microphone"],
    recordVideo: { dir, size },
  });
  const page = await ctx.newPage();
  await login(page, email);
  await page.waitForTimeout(400);
  await script(page);
  await page.waitForTimeout(800);
  const video = page.video();
  await ctx.close();
  if (video) await video.saveAs(path.join(OUT, `${name}.webm`));
}

const pause = (page: Page, ms = 900) => page.waitForTimeout(ms);

test.describe("manual: prints e vídeos", () => {
  test.describe.configure({ timeout: 300_000 });

  test("gera o material do manual", async ({ page, browser, baseURL }, info) => {
    test.skip(info.project.name !== "desktop", "Gerado só uma vez, no computador.");
    fs.mkdirSync(OUT, { recursive: true });
    const email = seedUser();
    const meeting = "Reunião de planejamento comercial";
    const desk = { width: 1280, height: 800 };
    const base = baseURL ?? "http://localhost:3000";

    // ---------- Prints (computador) ----------
    await login(page, email);
    await page.setViewportSize(desk);
    await pause(page);
    await shot(page, "01-inicio");

    await page.goto("/recording", { waitUntil: "networkidle" });
    await shot(page, "02-gravar");

    await page.goto("/meetings");
    await expect(page.getByRole("link", { name: meeting })).toBeVisible();
    await shot(page, "03-conversas");

    await page.getByRole("link", { name: meeting }).click();
    await expect(page.getByRole("heading", { name: meeting })).toBeVisible();
    await pause(page);
    await shot(page, "04-conversa-resumo");
    for (const [tab, file] of [
      [/^Transcrição/, "05-conversa-transcricao"],
      [/^Ata/, "06-conversa-ata"],
      [/^Plano de ação/, "07-conversa-tarefas"],
    ] as const) {
      await page.getByRole("tab", { name: tab }).first().click();
      await pause(page, 600);
      await shot(page, file);
    }

    await page.goto("/tasks");
    await pause(page);
    await shot(page, "08-tarefas");

    await page.goto("/import");
    await pause(page);
    await shot(page, "09-importar");

    await page.goto("/profile");
    await pause(page);
    await shot(page, "10-perfil");

    // ---------- Prints (celular) ----------
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard");
    await pause(page);
    await shot(page, "11-celular-inicio");
    await page.goto("/recording", { waitUntil: "networkidle" });
    await shot(page, "12-celular-gravar");
    const music = page.getByRole("checkbox", { name: /Gravar música e som ambiente/ });
    await music.check();
    await music.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await pause(page, 500);
    await shot(page, "13-celular-musica");

    // ---------- Vídeos curtos ----------
    await film(browser, base, email, "video-gravar", desk, async (p) => {
      await p.goto("/recording", { waitUntil: "networkidle" });
      await pause(p);
      await p.getByLabel("Título da conversa").pressSequentially("Reunião com o cliente", { delay: 60 });
      await pause(p, 500);
      await p.getByRole("checkbox", { name: /Informei os participantes/ }).check();
      await pause(p, 600);
      await p.getByRole("button", { name: "Iniciar gravação" }).click();
      await expect(p.getByText(/Gravando/)).toBeVisible({ timeout: 15_000 });
      await pause(p, 3500);
      await p.getByRole("button", { name: "Marcar momento importante" }).click();
      await pause(p, 600);
      await p
        .getByPlaceholder("Escreva uma nota…")
        .pressSequentially("Cliente pediu proposta até sexta", { delay: 45 });
      await p.getByRole("button", { name: "Anotar" }).click();
      await pause(p, 2500);
      await p.getByRole("button", { name: "Parar e salvar" }).click();
      await expect(p.getByText("Gravação salva na nuvem").first()).toBeVisible({ timeout: 45_000 });
      await pause(p, 1500);
    });

    await film(browser, base, email, "video-conversa", desk, async (p) => {
      await p.goto("/meetings");
      await pause(p);
      await p.getByRole("link", { name: meeting }).click();
      await expect(p.getByRole("heading", { name: meeting })).toBeVisible();
      await pause(p, 1800);
      for (const tab of [/^Transcrição/, /^Ata/, /^Plano de ação/]) {
        await p.getByRole("tab", { name: tab }).first().click();
        await pause(p, 1600);
        await p.mouse.wheel(0, 300);
        await pause(p, 900);
        await p.mouse.wheel(0, -300);
      }
      await p
        .getByRole("tab", { name: /^Resumo/ })
        .first()
        .click();
      await pause(p, 1500);
    });

    await film(browser, base, email, "video-buscar", desk, async (p) => {
      await p.goto("/meetings");
      await pause(p);
      await p.getByLabel("Buscar conversas").pressSequentially("proposta", { delay: 90 });
      await p.getByLabel("Buscar conversas").press("Enter");
      await p.waitForURL(/q=proposta/);
      await pause(p, 2500);
    });

    await film(
      browser,
      base,
      email,
      "video-celular",
      { width: 390, height: 844 },
      async (p) => {
        await pause(p);
        await p.goto("/meetings");
        await pause(p, 1500);
        await p.getByRole("link", { name: meeting }).first().click();
        await expect(p.getByRole("heading", { name: meeting })).toBeVisible();
        await pause(p, 1500);
        await p.mouse.wheel(0, 500);
        await pause(p, 1500);
        await p.goto("/recording", { waitUntil: "networkidle" });
        await pause(p, 1800);
      },
      true,
    );

    expect(fs.existsSync(path.join(OUT, "video-gravar.webm"))).toBe(true);

    // ---------- O próprio manual (para conferência) ----------
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/manual");
    await expect(page.getByRole("heading", { name: "Grave. Entenda. Aja." })).toBeVisible();
    await pause(page, 1500);
    await page.screenshot({ path: path.join(OUT, "conferir-manual.png"), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await pause(page, 1000);
    await page.screenshot({ path: path.join(OUT, "conferir-manual-celular.png"), fullPage: true });
  });
});
