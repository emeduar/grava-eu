# Deploy

> Nada vai para produção sem autorização explícita do responsável.

## Ambientes (spec 30.8)

| Ambiente | Branch | Supabase | Vercel |
| --- | --- | --- | --- |
| Desenvolvimento | qualquer | local (`supabase start`) | `npm run dev` |
| Homologação | `develop` | projeto `grava-eu-homolog` (sa-east-1) | Preview |
| Produção | `main` | projeto `grava-eu-prod` (sa-east-1) | Production (após aprovação) |

## Passo a passo (quando as contas existirem)

1. **GitHub**: repositório privado `grava-eu`, branches `main` e `develop`, proteção de branch exigindo o CI.
2. **Supabase**: criar os projetos na região São Paulo; `supabase link --project-ref <ref>` e `supabase db push` para aplicar as migrations.
3. **Auth no Supabase** (Authentication → URL Configuration): Site URL = domínio do app; Redirect URLs = `https://<domínio>/auth/callback` e `https://<domínio>/auth/confirm` (+ URLs de preview da Vercel).
4. **Provedores**: Google e Microsoft (Azure) em Authentication → Providers (ver INTEGRATIONS.md).
5. **SMTP**: Resend como SMTP personalizado do Supabase Auth.
6. **Vercel**: importar o repositório, região `gru1`, variáveis de ambiente por ambiente (ver `.env.example`).
7. Conferir PWA instalável, login e RLS no ambiente de homologação antes de pedir aprovação para produção.

## Backup (decisão 10)

MVP: backups diários do Supabase Pro (RPO 24 h, RTO 4 h). Antes do lançamento comercial: PITR (RPO 5 min) e réplica diária do Storage para S3 em região brasileira. Testar restauração mensalmente e registrar aqui.
