# Banco de dados

Supabase Postgres. Migrations em `supabase/migrations`. Instantes em `timestamptz` (UTC). Todas as tabelas com RLS.

## Tabelas (etapa 1)

| Tabela | Para quê | Quem lê | Quem escreve |
| --- | --- | --- | --- |
| `plans` | Planos e limites (Gratuito, Pro, Equipe, Empresa) | Todos | Só servidor |
| `organizations` | Empresas e organizações pessoais | Membros | Admins (atualizar) |
| `organization_members` | Vínculo usuário ↔ organização + papel | Membros da mesma org | Admins; o próprio usuário pode sair |
| `profiles` | Dados do usuário (spec 3.2) | Próprio e colegas de org | Próprio (sem poder se tornar superadmin) |
| `user_preferences` | Tema e preferências | Próprio | Próprio |
| `devices` | Histórico de dispositivos | Próprio | Próprio |
| `subscriptions` | Plano atual da organização | Membros | Só servidor |
| `usage_metrics` | Consumo por período (minutos, armazenamento) | Membros | Só servidor |
| `audit_logs` | Eventos de auditoria | Próprio; admins veem a org | Só pela função `log_event` ou servidor |
| `meetings` | Conversas (base; ampliada nas próximas etapas) | Dono; admins/gestores da org | Dono |
| `action_items` | Tarefas do plano de ação | Criador, responsável; admins/gestores | Criador/responsável |
| `recording_consents` | Registro de consentimento antes de gravar (spec 30.6) | Próprio | Próprio (imutável) |

## Papéis

`admin`, `manager`, `member`, `guest` por organização (spec 3.3). Superadministrador da plataforma: `profiles.is_platform_admin` (só alterável pelo servidor).

## Funções

- `private.is_org_member(org)`, `private.has_org_role(org, roles)`, `private.shares_org_with(user)` — usadas nas políticas; `SECURITY DEFINER` com `search_path` vazio.
- `private.handle_new_user()` — no cadastro cria perfil, organização pessoal, membro admin, preferências, assinatura Gratuita e evento de auditoria.
- `public.log_event(...)` — registra auditoria do usuário logado.

## Testes

`npm run test:db` executa `tests/db/rls.sql`: cria dois usuários e verifica que um não lê nem escreve dados do outro, não se promove a superadmin, não grava auditoria/consumo diretamente, e que anônimos não leem nada além dos planos.
