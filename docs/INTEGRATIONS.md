# Integrações e credenciais

| Serviço | Para quê | Variáveis | Situação |
| --- | --- | --- | --- |
| Supabase | Auth, banco, Storage | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Código pronto; falta criar projetos |
| Google OAuth | Entrar com Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (no Supabase) | Código pronto; falta credencial |
| Microsoft Entra | Entrar com Microsoft | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_TENANT_ID` (no Supabase, provedor `azure`) | Código pronto; falta credencial |
| Resend | E-mails do Auth e notificações | `RESEND_API_KEY`, `EMAIL_FROM` | Falta conta e domínio |
| OpenAI | Resumos, atas, planos | `OPENAI_API_KEY` | Próximas etapas |
| Deepgram / AssemblyAI | Transcrição e diarização | `DEEPGRAM_API_KEY` / `ASSEMBLYAI_API_KEY` | Próximas etapas |
| Trigger.dev | Fila e workers com FFmpeg | `TRIGGER_SECRET_KEY`, `WORKER_URL`, `WORKER_SECRET` | Próximas etapas |
| Sentry | Erros e desempenho | `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` | Próximas etapas |
| Twilio | Telefonia (Fase 2) | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Fase 2 |

## Google

Google Cloud Console → APIs e serviços → Credenciais → ID do cliente OAuth (Aplicativo da Web).
URI de redirecionamento autorizado: `https://<ref>.supabase.co/auth/v1/callback`. Copie ID e segredo para Supabase → Authentication → Providers → Google.

## Microsoft

Portal Azure → Microsoft Entra ID → Registros de aplicativo → Novo registro (contas em qualquer diretório e contas pessoais).
URI de redirecionamento (Web): `https://<ref>.supabase.co/auth/v1/callback`. Crie um segredo do cliente e informe ID/segredo em Supabase → Providers → Azure (URL: `https://login.microsoftonline.com/common/v2.0`).
