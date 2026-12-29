// Gera screenshots das telas (celular e desktop, claro e escuro) contra um servidor rodando.
// Uso: node scripts/screenshots.mjs <pasta-de-saida>
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const OUT = process.argv[2] ?? "screenshots";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const email = `demo.${Date.now()}@exemplo.com.br`;
const password = "SenhaForte123!";

const sizes = {
  celular: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};

async function shoot(ctx, path, name, opts = {}) {
  const page = await ctx.newPage();
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: opts.fullPage ?? false, animations: "disabled" });
  await page.close();
}

// Contexto anônimo: telas públicas
for (const [label, size] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ ...size, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: "light" });
  await shoot(ctx, "/", `01-landing-${label}`);
  await shoot(ctx, "/login", `02-login-${label}`);
  await shoot(ctx, "/signup", `03-cadastro-${label}`);
  await shoot(ctx, "/forgot-password", `04-recuperar-senha-${label}`);
  await ctx.close();
}

// Cria a conta pelo fluxo real
{
  const ctx = await browser.newContext({ locale: "pt-BR" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/signup");
  await page.getByLabel("Nome completo").fill("Emerson Eduardo");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Criar conta grátis" }).click();
  await page.waitForURL(/onboarding/);
  await page.getByText("Reuniões de trabalho").click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar sem testar" }).click();
  await page.getByRole("button", { name: "Ir para o início" }).click();
  await page.waitForURL(/dashboard/);
  await ctx.close();
}

for (const scheme of ["light", "dark"]) {
  for (const [label, size] of Object.entries(sizes)) {
    const ctx = await browser.newContext({ ...size, locale: "pt-BR", timezoneId: "America/Sao_Paulo", colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto(BASE + "/login");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL(/dashboard/);
    await page.close();
    const suffix = scheme === "dark" ? `${label}-escuro` : label;
    await shoot(ctx, "/dashboard", `05-inicio-${suffix}`);
    if (scheme === "light") {
      await shoot(ctx, "/recording", `06-gravar-${suffix}`);
      await shoot(ctx, "/meetings", `07-conversas-${suffix}`);
      await shoot(ctx, "/tasks", `08-tarefas-${suffix}`);
      await shoot(ctx, "/profile", `09-perfil-${suffix}`, { fullPage: label === "desktop" });
    }
    await ctx.close();
  }
}

await browser.close();
console.log("screenshots em", OUT);
