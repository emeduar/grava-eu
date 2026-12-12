# Grava Eu

> Você conversa. O Grava Eu organiza.

Plataforma (PWA mobile-first, pt-BR) que transforma reuniões, ligações e áudios em transcrições, atas e planos de ação.
Especificação completa: `grava-eu-prompt-mestre-v2.1` (pasta de especificações do projeto). Andamento em [PROGRESS.md](PROGRESS.md).

## Stack

- **Next.js 16** (App Router, Cache Components, `proxy.ts`) + **React 19** + **TypeScript estrito**
- **Tailwind CSS 4** com componentes no padrão shadcn/ui (Radix), **Lucide**, **next-themes** (claro/escuro)
- **Supabase**: Auth (e-mail/senha, magic link, Google, Microsoft), Postgres com **RLS** multiusuário/multiempresa
- **Zod** + **React Hook Form**, **TanStack Query**
- Testes: **Vitest** (unidade), **Playwright** (ponta a ponta), SQL (isolamento RLS)

## Rodando localmente

Pré-requisitos: Node 22+, Docker (para o Supabase local).

```bash
npm install
npm run db:start          # sobe o Supabase local e aplica as migrations
cp .env.example .env.local
# preencha NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY com os valores de `npx supabase status`
npm run dev               # http://localhost:3000
npm run worker            # em outro terminal: processa a fila (precisa do FFmpeg instalado)
```

O worker usa `SUPABASE_SERVICE_ROLE_KEY` do `.env.local` (valor em `npx supabase status`).

E-mails locais (confirmação, magic link, recuperação) chegam no Mailpit: http://127.0.0.1:54324

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` / `build` / `start` | Desenvolvimento, build e servidor de produção |
| `npm run lint` / `typecheck` | ESLint e checagem de tipos |
| `npm test` | Testes de unidade (Vitest) |
| `npm run test:db` | Testes de isolamento RLS no banco local |
| `npm run test:e2e` | Testes ponta a ponta (Playwright) contra o app + Supabase local |
| `npm run db:reset` | Recria o banco local a partir das migrations |
| `npm run db:types` | Regera `types/database.ts` a partir do banco local |
| `npm run icons` | Regera os ícones do PWA |
| `npm run worker` | Worker local da fila (extração de áudio com FFmpeg); `-- --once` processa e sai |
| `npm run trigger:dev` / `trigger:deploy` | Tarefas no Trigger.dev (produção) |

## Estrutura

```
app/
  (auth)/        login, signup, forgot-password, reset-password
  (app)/         dashboard, meetings, meetings/[id], recording, import, tasks, profile (área logada)
  onboarding/    primeiros passos (3 telas)
  auth/          callback (OAuth/PKCE), confirm (token_hash), signout
  manifest.ts    manifesto do PWA
components/      ui/ (design system), layout/, auth/, dashboard/, recording/, ...
lib/             supabase/, auth/, data/, actions/, media/, recording/ (IndexedDB), upload/ (TUS), processing/
worker/          worker da fila (FFmpeg), usado localmente e pelo Trigger.dev
trigger/         tarefas do Trigger.dev
supabase/        config.jsonc, migrations/, seed.sql
tests/           unit/, e2e/, db/
docs/            arquitetura, banco, segurança, deploy, integrações
```

## Documentação

- [Arquitetura](docs/ARCHITECTURE.md) · [Banco de dados](docs/DATABASE.md) · [Segurança](docs/SECURITY.md) · [Captura e processamento](docs/PROCESSING.md)
- [Criar contas (passo a passo simples)](docs/CONTAS.md) · [Deploy](docs/DEPLOY.md) · [Integrações e credenciais](docs/INTEGRATIONS.md) · [Design system](docs/DESIGN.md)
- [API](docs/API.md) · [MCP](docs/MCP.md) · [Telefonia](docs/TELEPHONY.md)
