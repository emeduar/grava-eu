# Passo a passo: criar as contas do Supabase e da Vercel

Tempo estimado: 15 minutos. Você não precisa saber programar.

## Regra de ouro das chaves

| Tipo | Exemplos | Pode mandar no chat? |
| --- | --- | --- |
| **Públicas** | Project URL, Publishable key (`sb_publishable_...`), ID do projeto | Sim |
| **Secretas** | Senha do banco, Secret key (`sb_secret_...`), Access token (`sbp_...`) | **Não.** Cadastre direto no GitHub ou na Vercel |

As chaves secretas ficam só nos cofres do GitHub e da Vercel. Nem o Claude precisa vê-las.

---

## Parte 1 — Supabase (banco de dados e login)

1. Entre em **supabase.com** e clique em **Start your project**. Entre com sua conta do GitHub.
2. Clique em **New project** e preencha:
   - **Name:** `grava-eu`
   - **Database Password:** clique em **Generate a password** e **guarde essa senha** no seu gerenciador de senhas. Ela é secreta.
   - **Region:** **South America (São Paulo)**
   - Clique em **Create new project** e espere uns 2 minutos.
3. No menu da esquerda, abra **Project Settings**:
   - Em **General**, copie o **Project ID** (algo como `abcdxyz...`).
   - Em **API Keys**, copie a **Publishable key**.
   - Em **Data API** (ou na página inicial do projeto), copie a **Project URL** (`https://....supabase.co`).
   - **Mande esses 3 itens no chat do projeto.** Eles são públicos.
4. Crie o token que permite criar as tabelas:
   - Clique no seu avatar (canto superior direito), depois em **Account preferences** e em **Access Tokens**.
   - Clique em **Generate new token**, dê o nome `github-grava-eu` e copie o token (`sbp_...`). **Não mande no chat.**
5. Cadastre os 3 segredos no GitHub. Abra https://github.com/emeduar/grava-eu/settings/secrets/actions/new e crie um de cada vez (Name e Secret):
   - `SUPABASE_ACCESS_TOKEN` → o token do passo 4
   - `SUPABASE_DB_PASSWORD` → a senha do banco do passo 2
   - `SUPABASE_PROJECT_ID` → o Project ID do passo 3
6. Crie as tabelas. Abra https://github.com/emeduar/grava-eu/actions/workflows/supabase-migrations.yml, clique em **Run workflow** e depois no botão verde **Run workflow**. Quando ficar verde ✅, o banco está pronto.

## Parte 2 — Vercel (onde o app fica no ar)

1. Entre em **vercel.com/signup**. Escolha **Hobby** (grátis por enquanto) e clique em **Continue with GitHub**.
2. Clique em **Add New… → Project**. Na lista, encontre **grava-eu** e clique em **Import**.
   - Se ele não aparecer, clique em **Adjust GitHub App Permissions** e libere o repositório `grava-eu`.
3. Antes de clicar em Deploy, abra **Environment Variables** e adicione:
   - `NEXT_PUBLIC_SUPABASE_URL` → a Project URL do Supabase
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` → a Publishable key do Supabase
4. Clique em **Deploy**. Quando terminar, copie o endereço (algo como `grava-eu-xxxx.vercel.app`) e **mande no chat**.

## Parte 3 — Ligar o login ao endereço do app

No Supabase, abra **Authentication → URL Configuration**:

- **Site URL:** `https://SEU-ENDERECO.vercel.app`
- Em **Redirect URLs**, clique em **Add URL** e adicione:
  - `https://SEU-ENDERECO.vercel.app/auth/callback`
  - `https://SEU-ENDERECO.vercel.app/auth/confirm`
- Clique em **Save**.

Pronto. Com isso, o cadastro e o login por e-mail já funcionam no endereço da Vercel. Google, Microsoft e um domínio próprio ficam para depois.

> Observação: o plano Hobby da Vercel é para uso não comercial. Antes de vender o Grava Eu, troque para o plano Pro.
