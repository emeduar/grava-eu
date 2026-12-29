import { expect, test } from "@playwright/test";

/**
 * Fluxo real contra o Supabase local (supabase start, confirmação de e-mail desligada).
 * Cria um usuário novo por execução.
 */
test.describe("autenticação", () => {
  test("rotas internas exigem login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
    await expect(page.getByRole("heading", { name: "Bem-vindo de volta" })).toBeVisible();
  });

  test("validação do formulário de login", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByText("Informe seu e-mail.")).toBeVisible();
    await expect(page.getByText("Informe sua senha.")).toBeVisible();
  });

  test("cadastro, dashboard, navegação, sair e entrar de novo", async ({ page }) => {
    const email = `teste.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@exemplo.com.br`;
    const password = "SenhaForte123!";

    await page.goto("/signup");
    await page.getByLabel("Nome completo").fill("Maria Teste");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill(password);
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Criar conta grátis" }).click();

    // Onboarding em 3 telas (spec 30.1)
    await expect(page).toHaveURL(/\/onboarding/);
    await expect(page.getByLabel("Como você se chama?")).toHaveValue("Maria Teste");
    await page.getByText("Reuniões de trabalho").click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Continuar sem testar" }).click();
    await expect(page.getByRole("heading", { name: "Tudo pronto!" })).toBeVisible();
    await page.getByRole("button", { name: "Ir para o início" }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Maria!");
    await expect(page.getByText("Plano Gratuito").first()).toBeVisible();
    await expect(page.getByText("Nenhuma conversa ainda")).toBeVisible();

    const nav = page.getByRole("navigation", { name: "Navegação principal" }).filter({ visible: true });
    await nav.getByRole("link", { name: "Tarefas" }).click();
    await expect(page.getByRole("heading", { name: "Tarefas" })).toBeVisible();
    await nav.getByRole("link", { name: "Conversas" }).click();
    await expect(page.getByRole("heading", { name: "Conversas" })).toBeVisible();
    await nav.getByRole("link", { name: "Perfil" }).click();
    await expect(page.getByRole("heading", { name: "Perfil" })).toBeVisible();

    // Editar perfil grava no banco
    await page.getByLabel("Empresa (opcional)").fill("Empresa Teste");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByText("Perfil atualizado.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Empresa (opcional)")).toHaveValue("Empresa Teste");

    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("senha errada mostra mensagem em português", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill("ninguem@exemplo.com.br");
    await page.getByLabel("Senha", { exact: true }).fill("errada123");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  });
});
