# PROGRESS — Grava Eu

Atualizado em: 12/12/2026 · Etapa atual: **2 — Captura e importação** (concluída localmente; aguardando Supabase/Vercel/Trigger.dev reais)

Percentuais medem o que foi implementado **e verificado** em relação ao escopo do MVP (Fase 1).

| Módulo | Status | Progresso |
| --- | --- | --- |
| Arquitetura | Base + fila de processamento e worker | 45% |
| Design system | Pronto (claro/escuro, tokens, componentes base) | 60% |
| Autenticação | E-mail/senha, magic link, recuperação prontos; Google/Microsoft prontos no código, faltam credenciais | 50% |
| Banco de dados | Núcleo + gravações, notas, fila, Storage privado; RLS testado | 40% |
| Gravação | Gravação real em blocos no aparelho, envio retomável, recuperação, notas, marcações, player | 80% |
| Importação | Áudio e vídeo em lote, WhatsApp, ligações, duplicidade, retomada, extração de áudio | 70% |
| Transcrição | Pendente | 0% |
| Participantes | Pendente | 0% |
| Inteligência artificial | Pendente | 0% |
| Atas | Pendente | 0% |
| Plano de ação | Tabela e listagem básica | 5% |
| Ligações | Pendente | 0% |
| API REST | Pendente | 0% |
| MCP | Pendente | 0% |
| Segurança | RLS, Storage privado com URLs temporárias, integridade SHA-256, limites no banco | 35% |
| Testes | Unidade, banco (RLS + fila), ponta a ponta com microfone falso, worker no CI | 40% |
| GitHub | Repositório privado com main/develop e CI | 80% |
| Vercel | Bloqueado: conta/projeto não criados | 0% |

## Etapa 2 — o que foi entregue e verificado

- **Onboarding em 3 telas**: nome e uso principal, teste do microfone, primeira gravação ou importação.
- **Gravação real**: blocos a cada 2 s salvos no IndexedDB, título editável, escolha do microfone, pausa, marcações, notas, cancelar com confirmação, tela ligada (Wake Lock), avisos de silêncio, de microfone desconectado e de pouco espaço.
- **Envio retomável** (TUS) para o Storage privado, com hash SHA-256, conferência de tamanho e reenvio automático quando a internet volta.
- **Recuperação de gravação interrompida**: aviso no Início e na tela Gravar; enviar ou descartar.
- **Central de importação**: MP3, M4A, WAV, OGG, OPUS (WhatsApp), AAC, FLAC, AMR, MP4, MOV, WEBM, MKV, AVI; lote de até 50; origem detectada pelo nome; data original separada da data de importação; duplicidade por hash com "importar mesmo assim"; retomada de envios interrompidos.
- **Página da conversa** com player (±10 s, 0,5x–3x, volume, forma de onda, marcadores clicáveis, download do original), notas, processamento por etapa com "tentar de novo" e detalhes do arquivo.
- **Fila de processamento** (`processing_jobs`) com retentativas e espera crescente; **worker** com FFmpeg que confere integridade, extrai o áudio (também de vídeos), calcula duração e forma de onda e enfileira a transcrição (ou "Aguardando cota"). Roda localmente (`npm run worker`) e no Trigger.dev (`trigger/`).

Verificação (12/12/2026, Supabase local): `lint` ok · `typecheck` ok · 24 testes de unidade ok · testes de banco ok (RLS + captura/fila/cota) · 14 testes ponta a ponta ok (celular e desktop: gravar, recuperar, importar) · worker processou 39 arquivos sem falha · `build` ok.

## Etapa 1 — o que foi entregue e verificado

- Projeto Next.js 16 + TypeScript estrito, PWA instalável (manifesto, ícones, service worker, página offline).
- Design system com a paleta oficial, fonte Geist, modo claro/escuro, foco visível, `prefers-reduced-motion`.
- Navegação: barra inferior no celular (Início · Conversas · Gravar · Tarefas · Perfil) e barra lateral recolhível no desktop.
- Telas: landing, login, cadastro, recuperação e redefinição de senha, dashboard, conversas, gravar, tarefas, perfil, offline.
- Supabase: 2 migrations (perfis, organizações, membros, planos, assinaturas, consumo, dispositivos, auditoria, conversas, tarefas, consentimentos) com RLS em todas as tabelas.
- Cadastro cria automaticamente organização pessoal + plano Gratuito (decisão 1).
- Gravação no navegador com medidor de nível real, pausa, e consentimento registrado em `recording_consents`.
- CI no GitHub Actions: lint, tipos, unidade, build, RLS e ponta a ponta.

Verificação (12/12/2026, ambiente local com Supabase local): `lint` ok · `typecheck` ok · 16 testes de unidade ok · testes RLS ok · 8 testes ponta a ponta ok (celular e desktop) · `build` ok.

## Bloqueios e o que falta (dependências externas)

| Item | O que falta | Quem |
| --- | --- | --- |
| Supabase (dev/homolog/prod, sa-east-1) | Criar conta/projetos e informar URL + anon key + service role | Responsável |
| Login com Google | Client ID/Secret no Google Cloud + ativar no Supabase | Responsável |
| Login com Microsoft | App no Microsoft Entra (client ID/secret/tenant) + ativar no Supabase | Responsável |
| E-mails transacionais | Conta Resend + domínio próprio (decisão 11) | Responsável |
| Vercel | Conta/projeto ligado ao GitHub | Responsável |
| Trigger.dev (fila em produção) | Conta + projeto; informar `TRIGGER_PROJECT_REF` e `TRIGGER_SECRET_KEY` (ver docs/PROCESSING.md) | Responsável |
| Arquivos acima de 50 MB | Plano Pro do Supabase (o Gratuito limita 50 MB por arquivo) | Responsável |

## Decisões da seção 31 (todas aceitas com o padrão recomendado em 12/12/2026)

1. Público inicial: profissional individual com organização pessoal automática — **implementado**.
2. Fase 1 dividida em 1A e 1B — adotado no plano.
3. Capacitor fora do MVP.
4. Fila e workers: Trigger.dev com FFmpeg — **estrutura pronta**; worker local equivalente em uso até existir a conta.
5. Limites: 1 GB e 4 h por arquivo — **gravados na tabela `plans`**.
6. Planos e cotas da seção 30.5 — **gravados na tabela `plans`**.
7. Fim da cota: salvar áudio e enfileirar (status `awaiting_quota` já existe).
8. Encarregado (DPO): nome e contato ainda a definir.
9. Retenção: áudio 365 dias, documentos até exclusão, lixeira 30 dias, logs 6–12 meses.
10. Backup: MVP RPO 24 h / RTO 4 h.
11. Domínio e e-mail remetente: a definir.
12. Logo e textos da landing: marca provisória em uso, a definir.

## Próxima etapa (3)

Transcrição (avaliação Deepgram × AssemblyAI em português), diarização, identificação manual de participantes, importação de transcrições prontas (TXT, SRT, VTT, JSON) e documentos.
