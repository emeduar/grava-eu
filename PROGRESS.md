# PROGRESS — Grava Eu

Atualizado em: 12/12/2026 · Etapa atual: **3 — Transcrição, IA, atas e plano de ação** (EM ANDAMENTO — trabalho parcial salvo para continuar em outra sessão; ver "Etapa 3 — passagem de bastão")

Percentuais medem o que foi implementado **e verificado** em relação ao escopo do MVP (Fase 1).

| Módulo | Status | Progresso |
| --- | --- | --- |
| Arquitetura | Base + fila de processamento e worker | 45% |
| Design system | Pronto (claro/escuro, tokens, componentes base) | 60% |
| Autenticação | E-mail/senha, magic link, recuperação prontos; Google/Microsoft prontos no código, faltam credenciais | 50% |
| Banco de dados | Núcleo + gravações, notas, fila, Storage privado; RLS testado | 40% |
| Gravação | Gravação real em blocos no aparelho, envio retomável, recuperação, notas, marcações, player | 80% |
| Importação | Áudio e vídeo em lote, WhatsApp, ligações, duplicidade, retomada, extração de áudio | 70% |
| Transcrição | Provedores, fila e banco prontos; telas a ligar; faltam chaves | 50% |
| Participantes | Diarização, "Quem está falando?" e histórico no banco e em componentes; telas a ligar | 45% |
| Inteligência artificial | Camada OpenAI estruturada + validação; falta chave | 50% |
| Atas | Geração, versões, aprovação e exportação prontas; telas a ligar | 45% |
| Plano de ação | Tarefas com evidência, histórico e confirmação; telas a ligar | 40% |
| Ligações | Pendente | 0% |
| API REST | Pendente | 0% |
| MCP | Pendente | 0% |
| Segurança | RLS, Storage privado com URLs temporárias, integridade SHA-256, limites no banco | 35% |
| Testes | Unidade, banco (RLS + fila), ponta a ponta com microfone falso, worker no CI | 40% |
| GitHub | Repositório privado com main/develop e CI | 80% |
| Vercel | Bloqueado: conta/projeto não criados | 0% |

## Etapa 3 — passagem de bastão (12/12/2026, parado no meio)

Branch: `claude/project-thread-aq8k5s` (PR em rascunho para `develop`). Tudo compila: `lint` ok · `typecheck` ok · 208 testes de unidade ok · `test:db` (etapas 1 e 2) ok com a migration nova aplicada.

### Pronto e testado
- **Transcrição** (`lib/transcription/`): Deepgram (nova-3, pt-BR) e AssemblyAI com camada de abstração, normalização, marcações `[Trecho inaudível]`/sobreposição/revisão, provedor de TESTE (`fixture`, só com `ALLOW_TEST_PROVIDERS=1`). Script de comparação pt-BR: `scripts/compare-transcription.ts` (doc: `docs/TRANSCRIPTION.md`). **Não rodado: faltam as chaves.**
- **IA** (`lib/ai/`): esquema estruturado (`schema.ts`, os 22 itens da spec 11), OpenAI Responses API com JSON Schema estrito e `store:false`, prompt, validação anti-invenção (`sanitize.ts`: evidência obrigatória, responsáveis/valores/prazos só se ditos, "Não definido"), datas relativas pt-BR (`lib/dates/relative.ts`), ata em Markdown por modelo (`minutes.ts`, 10 modelos), IA de TESTE (`fixture`). Doc: `docs/AI.md`.
- **Exportação** (`lib/export/`): Markdown → PDF (pdfmake), DOCX (docx) e .md, com cabeçalho, rodapé, nº de página, marca d'água e assinaturas.
- **Banco** (`supabase/migrations/20261212000004_transcripts_documents.sql`, aplicada no local): participants, transcripts, meeting_speakers, transcript_segments, speaker_changes (histórico + desfazer), summaries, meeting_minutes, document_versions, task_history, meeting_shares, share_links; RLS; funções `save_transcript`/`save_analysis` (worker), `identify_speaker` (voz/fala/daqui em diante), `reassign_segment`, `merge_speakers`, `split_segment`, `undo_speaker_change`, `edit_segment_text`, `save_minutes_version`, `approve_minutes`, `restore_minutes_version`, `update_minutes_settings`, `request_analysis`, tarefas (`update/create/delete_action_item`), compartilhamento (`share_meeting`, `revoke_share`, `create_share_link`, `revoke_share_link`, `get_shared_meeting` para link público). `types/database.ts` regenerado.
- **Worker**: `worker/transcribe.ts` e `worker/summarize.ts`; fila extract_audio → transcribe → summarize. Sem chave, a etapa fica na fila (não falha). Testado de ponta a ponta no local com provedores de teste: transcrição (17 trechos, 3 vozes), ata 001/2026 em rascunho, 2 tarefas "aguardando confirmação" com prazo "sexta-feira" convertido em data.
- **Componentes de tela prontos, AINDA NÃO LIGADOS na página da conversa** (`components/documents/`): transcrição com participantes/estatísticas/busca/sincronia com o áudio, "Quem está falando?" (`identify-dialog.tsx`, todas as opções da spec 9), alterar/separar/dividir/corrigir/unificar/histórico/desfazer (`segment-dialogs.tsx`), evidências (`evidence.tsx`), resumo (`summary-panel.tsx`), ata com editor, aprovação, versões, comparação e restauração (`minutes-panel.tsx`), plano de ação (`tasks-panel.tsx`), visualizador seguro de Markdown (`markdown-view.tsx`). Dados: `lib/data/documents.ts`; ações: `lib/actions/documents.ts`. Player ganhou `playRange`/`pause`/`onTime`.

### Falta (próximos passos, nesta ordem)
1. **Ligar as telas**: reescrever `components/meetings/meeting-workspace.tsx` com abas (Resumo · Transcrição · Ata · Plano de ação · Notas · Processamento), criar o `DocsContext` (ver `components/documents/context.tsx`) com `getMeetingDocuments()` chamado em `app/(app)/meetings/[id]/page.tsx`; aviso de "DADOS DE TESTE" quando `transcript.isTest`/`summary.isTest`; atualizar `lib/meeting-status.ts` (textos de transcribe/summarize e `isProcessingActive`).
2. **Exportar**: rota `app/(app)/meetings/[id]/export/route.ts` (`?doc=minutes|summary&format=pdf|docx|md&version=N`) usando `lib/export` (runtime Node; talvez `serverExternalPackages: ["pdfmake"]` no next.config).
3. **Compartilhar**: diálogo (convidar e-mail leitor/editor, link com validade e opção de transcrição, revogar) + página pública `app/s/[token]/page.tsx` via `get_shared_meeting` (fora das rotas protegidas).
4. Tela **Tarefas** (`app/(app)/tasks`, `lib/data/tasks.ts`): incluir status novos `awaiting_confirmation` e `blocked` (labels em `lib/task-status.ts`).
5. **Testes**: `tests/db/documents.sql` (RLS das tabelas novas, compartilhamento, desfazer), e2e da etapa 3 (rodar o worker com `ALLOW_TEST_PROVIDERS=1 TRANSCRIPTION_PROVIDER=fixture AI_PROVIDER=fixture`), adicionar ao CI.
6. Screenshots celular/desktop em `/mnt/project-files/grava-eu-telas/etapa-3/`; atualizar docs (PROCESSING, DATABASE, SECURITY com provedores fora do Brasil) e esta tabela de progresso.
7. Rodar a comparação Deepgram × AssemblyAI com ≥10 amostras reais e escolher o provedor (`docs/TRANSCRIPTION.md`).

### O que o responsável precisa providenciar
- `OPENAI_API_KEY` (IA), `DEEPGRAM_API_KEY` e/ou `ASSEMBLYAI_API_KEY` (transcrição) — na Vercel e no Trigger.dev.
- Nada foi publicado em produção; a migration 0004 só foi aplicada no Supabase local.

### Como rodar localmente (resumo)
`npm ci` · `npx supabase start` · `.env.local` com as chaves locais · demonstração: `node --import tsx scripts/seed-demo.ts tests/e2e/fixtures/reuniao-cliente.mp3` e depois `ALLOW_TEST_PROVIDERS=1 TRANSCRIPTION_PROVIDER=fixture AI_PROVIDER=fixture npm run worker -- --once`.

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
