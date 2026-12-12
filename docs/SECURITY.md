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

## Implementado na etapa 2

- **Storage privado** (`recordings`): sem acesso público; envio só para o caminho de uma gravação registrada pelo próprio usuário; leitura só por quem pode ver a conversa; player e download com URLs temporárias de 1 h.
- **Integridade**: SHA-256 calculado no aparelho e conferido pelo worker; tamanho conferido no banco antes de processar.
- **Limites do plano no banco**: tamanho, duração, armazenamento e lote validados no servidor (`register_upload`), não só na tela.
- **Fila protegida**: usuários não escrevem em `recordings` nem em `processing_jobs`; o worker usa `service_role`, que nunca vai ao navegador.
- **Dados no aparelho**: os blocos da gravação ficam no IndexedDB só até o envio ser confirmado, e são ligados ao usuário (não aparecem para outra conta no mesmo aparelho).

## Próximas etapas

2FA (TOTP), gerenciamento e encerramento remoto de sessões, central de privacidade, exportação/exclusão de conta, CSP com nonce, Sentry sem conteúdo de transcrições, exclusão segura de áudios (retenção).

## Provedores com transferência internacional (a registrar quando escolhidos)

Transcrição (Deepgram ou AssemblyAI) e LLM (OpenAI) processam dados fora do Brasil. Usar opções de não treinamento e retenção mínima.

## Pendências jurídicas

Termos de uso, política de privacidade e encarregado (DPO) dependem de definição e revisão jurídica antes do lançamento comercial.

## Etapa 3 — provedores externos e compartilhamento

- Transcrição (Deepgram/AssemblyAI) e IA (OpenAI) processam o áudio e o texto **fora do Brasil**. OpenAI é chamada com `store: false`. Informar na política de privacidade.
- O provedor de transcrição recebe só uma URL temporária do áudio (6 h).
- Ata exibida sem HTML gerado a partir do texto (mesmo leitor dos exportadores), evitando XSS entre quem compartilha.
- Compartilhamento: por e-mail (o convidado entra com o mesmo e-mail), leitor ou editor, revogável; link público só leitura, token aleatório de 192 bits, validade de 1 a 90 dias, contador de acessos, revogável, lido por `get_shared_meeting` (nunca acesso direto às tabelas).
- Provedores de TESTE só ligam com `ALLOW_TEST_PROVIDERS=1` e o resultado é marcado como teste.
