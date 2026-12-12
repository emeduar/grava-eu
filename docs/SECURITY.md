# Segurança e privacidade

## Implementado na etapa 1

- **Isolamento**: RLS em todas as tabelas; testes automáticos de isolamento entre usuários e organizações.
- **Sessão**: cookies httpOnly do Supabase SSR, renovados no `proxy.ts`; JWT validado com `getClaims()`.
- **Redirecionamento seguro**: `safeNextPath` impede open redirect após login.
- **Segredos**: só variáveis `NEXT_PUBLIC_*` chegam ao navegador; `.env*` fora do Git; `.env.example` sem valores.
- **Cabeçalhos HTTP**: HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (microfone só no próprio app).
- **Senhas**: mínimo de 8 caracteres com letras e números (no app e no Supabase).
- **Consentimento de gravação**: confirmação obrigatória antes de gravar, registrada com texto e versão do aviso.
- **Service worker**: não guarda áudio nem dados pessoais em cache.

## Próximas etapas

2FA (TOTP), gerenciamento e encerramento remoto de sessões, central de privacidade, exportação/exclusão de conta, Storage privado com URLs temporárias, limites de uso, CSP com nonce, Sentry sem conteúdo de transcrições.

## Provedores com transferência internacional (a registrar quando escolhidos)

Transcrição (Deepgram ou AssemblyAI) e LLM (OpenAI) processam dados fora do Brasil. Usar opções de não treinamento e retenção mínima.

## Pendências jurídicas

Termos de uso, política de privacidade e encarregado (DPO) dependem de definição e revisão jurídica antes do lançamento comercial.
