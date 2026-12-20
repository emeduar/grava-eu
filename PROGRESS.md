# PROGRESS — Grava Eu

Atualizado em: 20/12/2026 · Etapa atual: **Aula 12 — Histórico, versão v1.0 e backup** (Fase 1 publicada em https://grava-eu.vercel.app)

Percentuais medem o que foi implementado **e verificado** em relação ao escopo do MVP (Fase 1).

| Módulo | Status | Progresso |
| --- | --- | --- |
| Arquitetura | Base + fila de processamento e worker | 45% |
| Design system | Pronto (claro/escuro, tokens, componentes base) | 60% |
| Autenticação | E-mail/senha, magic link, recuperação prontos; Google/Microsoft prontos no código, faltam credenciais | 50% |
| Banco de dados | Núcleo, captura, transcrição, documentos, organização, chaves de API; RLS testado | 70% |
| Gravação | Gravação real em blocos no aparelho, envio retomável, recuperação, notas, marcações, player | 80% |
| Importação | Áudio e vídeo em lote, WhatsApp, ligações, duplicidade, retomada, extração de áudio + transcrições prontas (TXT, SRT, VTT, JSON) | 85% |
| Transcrição | Pronta (pós-gravação, marcações, busca, edição, sincronia); falta chave e comparação real | 70% |
| Participantes | Diarização, "Quem está falando?" completo, histórico e desfazer | 80% |
| Inteligência artificial | Resumos, evidências, validação anti-invenção; falta chave | 65% |
| Atas | Modelos, editor, aprovação, versões, PDF/DOCX/MD, compartilhamento | 85% |
| Plano de ação | Tarefas com evidência, confirmação, histórico (lista) | 60% |
| Ligações | Pendente | 0% |
| API REST | `/api/v1` com chaves por usuário, escopos, limite por minuto, idempotência, OpenAPI e /api/docs | 70% |
| MCP | `/api/mcp` com 25 ferramentas, mesmas permissões do usuário, auditoria | 60% |
| Segurança | RLS, Storage privado com URLs temporárias, integridade SHA-256, limites no banco | 35% |
| Testes | Unidade, banco (RLS, captura, documentos, organização), ponta a ponta com prints das telas | 60% |
| GitHub | Repositório privado com main/develop e CI | 80% |
| Vercel | Publicado: a main vai para https://grava-eu.vercel.app | 100% |

## Histórico (20/12/2026)

- Tela **Histórico** (`/history`, menu lateral e cartão no Perfil): tudo o que a pessoa criou, alterou e excluiu, agrupado por dia, com hora e filtros **Tudo / Alterações / Exclusões**. Cada item leva para a conversa quando ela ainda existe.
- Registro em `audit_logs` (função `log_event`, sem mudar o banco) para: renomear, favoritar, arquivar, mover, etiquetar, lixeira, restaurar e excluir conversas; criar/renomear/apagar pastas e etiquetas; criar/alterar/excluir tarefas; correções na transcrição e em "quem falou"; versões e cabeçalho da ata; links públicos; local; descartar envio. Vale para o app, a API e o MCP.
- `GET /api/v1/audit-logs?kind=changed|deleted|all` usa o mesmo filtro.
- Testes: `tests/unit/history.test.ts` e `tests/e2e/history.spec.ts` (inclui conferir que outra conta não vê o histórico).

## Etapa 4 — o que foi entregue (12/12/2026)

- **Organização das conversas**: pastas com um nível de subpasta, etiquetas coloridas, favoritas, arquivadas e **lixeira** (restaurar ou excluir para sempre; apagada de vez depois de 30 dias pelo worker/Trigger.dev, com os arquivos de áudio).
- **Busca global** no título e no que foi dito (português, com trecho e minuto), filtros por origem, situação, pasta, etiqueta, participante e período, ordenação e paginação.
- **Seleção múltipla** com ações em lote: favoritar, arquivar, mover, etiquetar, lixeira, restaurar, excluir e **exportar transcrições em lote** (.zip em TXT, Markdown, JSON, CSV, SRT ou VTT).
- **Página da conversa**: favoritar, pasta, etiquetas, arquivar, lixeira e baixar a transcrição em 6 formatos.
- **Importar transcrição pronta** (TXT "Nome: fala", SRT, VTT, JSON do Deepgram/AssemblyAI) com prévia, avisos e opção de gerar resumo/ata/plano sem gastar minutos de transcrição.
- **API REST `/api/v1`** (docs/API.md) e **MCP `/api/mcp`** (docs/MCP.md) com chaves criadas no Perfil (mostradas uma vez, só o hash guardado), escopos, validade, revogação, limite por minuto, auditoria e as mesmas permissões do usuário (RLS).
- Camada de dados única (`lib/core`) usada pelo app, pela API e pelo MCP.

Verificação (CI do GitHub, Supabase local, 12/12/2026): `lint` ok · `typecheck` ok · 227 testes de unidade ok · testes de banco ok (inclui `tests/db/organization.sql`) · 17 testes ponta a ponta ok (importar → organizar → exportar zip → lixeira → chave → API REST → MCP) · `build` ok · tipos do banco conferidos.

Fica para depois: OAuth 2.1 para API/MCP (hoje chaves por usuário), webhooks, pastas compartilhadas com a equipe, busca semântica (Fase 2).

## Etapa 3 — o que foi entregue e verificado (12/12/2026)

- **Transcrição** com camada de abstração (Deepgram nova-3 e AssemblyAI), marcações `[Trecho inaudível]`/sobreposição/revisão, script de comparação pt-BR (`scripts/compare-transcription.ts`, `docs/TRANSCRIPTION.md`).
- **Vozes e participantes**: separação automática com cores, tempo de fala, intervenções e %; **"Quem está falando?"** com ouvir trecho, nome novo ou existente, empresa, cargo, e-mail; aplicar em todas as falas, só nesta fala ou daqui em diante; alterar quem falou, separar, dividir uma fala, unificar duplicados, corrigir texto, histórico com antes/depois e desfazer. Correções atualizam rascunho da ata e tarefas não confirmadas; ata aprovada fica preservada e marcada "para revisar".
- **IA** (OpenAI, resposta estruturada validada): os 22 itens da spec 11, evidências clicáveis (ouvir trecho / abrir na transcrição), "Não definido" para o que não foi dito, decisões × sugestões, contradições e informações incompletas, datas relativas pelo dia da reunião (`docs/AI.md`).
- **Ata**: 10 modelos, rascunho → aprovação, editor com tabela e assinatura, versões, comparação e restauração, cabeçalho/rodapé, exportação **PDF, DOCX e Markdown** (marca d'água RASCUNHO/TESTE).
- **Plano de ação**: tarefas com evidência, prazo dito e data calculada, "aguardando confirmação" → confirmar/descartar, editar, concluir, histórico; tela Tarefas com os status novos.
- **Compartilhamento**: por e-mail (pode ver / pode editar) e link só leitura com validade, com página pública `/s/[token]` e download.
- **Fila**: `extract_audio` → `transcribe` → `summarize`; sem chave a etapa espera na fila.

Verificação (Supabase local): `lint` ok · `typecheck` ok · 208 testes de unidade ok · testes de banco ok (inclui `tests/db/documents.sql`: isolamento, leitor/editor, revogação, desfazer, aprovação, link público) · 16 testes ponta a ponta ok (celular e desktop; inclui o fluxo completo da etapa 3 com provedores de TESTE) · `build` ok. Telas em `/mnt/project-files/grava-eu-telas/etapa-3/`.

**Importante:** sem as chaves, tudo foi verificado com provedores de TESTE (marcados como teste na tela e nos documentos). A qualidade real em português só será medida com as chaves e a comparação Deepgram × AssemblyAI.

Fica para depois (fora do critério 28.4/28.5 ou dependente de chaves): comparação real dos provedores e escolha do principal; logotipo próprio na ata (hoje usa a marca Grava Eu); importação de transcrições prontas e documentos; tradução; memória de voz (Fase 2).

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

## Próxima etapa

Fechar a Fase 1 em produção: publicar (merge na main), aplicar as migrations no Supabase de produção, ligar as chaves (OpenAI, Deepgram/AssemblyAI, Trigger.dev, service role na Vercel) e rodar a comparação real de transcrição. Depois: ligações telefônicas e Fase 2.
