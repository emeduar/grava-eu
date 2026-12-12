# Captura, envio e processamento (etapa 2)

## Gravação no navegador (spec 5)

1. Antes de gravar, o usuário confirma o aviso de consentimento (registrado em `recording_consents`).
2. O `MediaRecorder` entrega um bloco a cada **2 s**. Cada bloco é gravado na hora no **IndexedDB** do aparelho (`lib/recording/local-store.ts`), junto com título, notas, marcações e tempo.
3. Ao parar, os blocos são juntados num arquivo, o hash SHA-256 é calculado e o envio segue o fluxo abaixo.
4. Os blocos locais só são apagados depois que o servidor confirma o arquivo.
5. Se a aba fechar, o navegador travar ou a internet cair, a gravação aparece em **"Gravações para recuperar"** (tela Gravar e aviso no Início) e pode ser enviada depois. Sem internet, o envio recomeça sozinho quando a conexão volta.
6. Outros cuidados: tela mantida ligada (Wake Lock), aviso de pouco espaço (< 500 MB), aviso de silêncio (20 s), aviso de microfone desconectado, limite de duração do plano, escolha do microfone, cancelamento com confirmação.

## Envio (gravação e importação usam o mesmo fluxo — `lib/upload/pipeline.ts`)

| Passo | Onde | O que faz |
| --- | --- | --- |
| 1. Hash | navegador (`hash-wasm`, em fatias de 4 MB) | SHA-256 para duplicidade e integridade |
| 2. Registrar | `register_upload` (Postgres) | confere tipo, tamanho, duração e armazenamento do plano; detecta duplicado por hash; retoma envio interrompido; cria conversa + arquivo |
| 3. Enviar | Supabase Storage via **TUS** (`tus-js-client`, blocos de 6 MB) | envio retomável; o endereço fica salvo no navegador e o envio continua de onde parou |
| 4. Confirmar | `complete_upload` (Postgres) | confere se o arquivo existe no Storage com o tamanho certo, soma o consumo de armazenamento e cria o job `extract_audio` |

Storage: bucket privado `recordings`, caminho `{organização}/{usuário}/{gravação}/original.ext`. O usuário só consegue enviar para o caminho de uma gravação sua em envio, e só lê arquivos que pode ver (RLS em `storage.objects`). O player usa URLs temporárias (1 h).

## Fila e worker (spec 30.2)

- Tabela `processing_jobs` com status (`queued`, `running`, `succeeded`, `failed`, `awaiting_quota`, `canceled`), tentativas, `run_after` e chave de idempotência.
- O worker usa só a chave `service_role` e as funções `claim_processing_job` (pega com `FOR UPDATE SKIP LOCKED`), `finish_processing_job` e `fail_processing_job` (espera crescente 30 s, 60 s, 120 s; erros em `processing_errors`).
- Jobs presos em execução por mais de 30 min voltam para a fila.
- **Etapa `extract_audio`** (`worker/extract-audio.ts`): baixa o original, confere o SHA-256, lê a duração com `ffprobe`, extrai o áudio com FFmpeg para **M4A/AAC mono 48 kbps** (toca em qualquer navegador e serve para transcrição), gera a forma de onda (240 picos) e salva `audio.m4a` ao lado do original.
- Ao concluir, o banco cria o job `transcribe` (ou `awaiting_quota` se a cota acabou — o áudio nunca é perdido). A transcrição é implementada na etapa 3.
- Reprocessamento manual: botão "Tentar de novo" na conversa (`retry_processing_job`).

### Onde o worker roda

| Ambiente | Como |
| --- | --- |
| Local | `npm run worker` (usa o FFmpeg da máquina e o `.env.local`) |
| CI | `npx tsx worker/local.ts --once` depois dos testes ponta a ponta |
| Produção (decisão 4) | **Trigger.dev** com a extensão oficial de FFmpeg: tarefas em `trigger/` e configuração em `trigger.config.ts` |

A Vercel nunca processa mídia: a rota só chama `tasks.trigger("extract-audio")` (`lib/processing/dispatch.ts`). Se o disparo falhar, a tarefa agendada `sweep-processing-queue` (a cada minuto) pega os jobs prontos. Sem `TRIGGER_SECRET_KEY`, nada é disparado e o worker local cuida da fila.

### Para ligar o Trigger.dev (falta conta)

1. Criar conta em trigger.dev e um projeto "grava-eu" (região mais próxima disponível).
2. Copiar o *project ref* (`proj_...`) para `TRIGGER_PROJECT_REF` e a *secret key* do ambiente para `TRIGGER_SECRET_KEY` (Vercel).
3. No painel do Trigger.dev, definir `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` do ambiente.
4. `npm run trigger:deploy`.

## Importação (spec 6)

Formatos nesta etapa: MP3, WAV, M4A, AAC, OGG, OPUS (WhatsApp), FLAC, AMR, 3GP, MP4, M4V, WEBM, MOV, AVI, MKV. Transcrições prontas, PDF, DOCX e planilhas entram com a transcrição (etapa 3).

- Lote de até 50 arquivos (limite do plano), 2 envios ao mesmo tempo, progresso por arquivo, cancelar e tentar de novo.
- Origem detectada pelo nome (WhatsApp, ligação gravada, gravador de voz, Telegram, reunião online) e editável; data original lida do nome do arquivo quando existe (ex.: `PTT-20241210-WA0001.opus`), separada da data de importação.
- Duplicado: mostra a conversa existente e oferece "Importar mesmo assim".
- Envio interrompido: aparece em "Envios interrompidos"; ao selecionar o mesmo arquivo, o envio continua de onde parou.

## Limites conhecidos

- **Supabase Gratuito aceita no máximo 50 MB por arquivo.** Para o limite de 1 GB do produto é preciso o plano Pro do Supabase e ajustar o limite global em Storage → Settings.
- iPhone (PWA): a gravação para se a tela bloquear ou outro app assumir o microfone; o que já foi gravado fica salvo e pode ser recuperado. Gravação em segundo plano depende do app nativo (Fase 2).
- Importação por link, Google Drive, OneDrive, Dropbox e compartilhamento direto do celular (Web Share Target) ficam para etapas seguintes.

## Etapa 3 — transcrição e documentos

Fila completa: `extract_audio` → `transcribe` → `summarize` (resumo, ata e plano de ação numa chamada estruturada).

- **transcribe** (`worker/transcribe.ts`): URL temporária (6 h) do `audio.m4a` → provedor de `lib/transcription` (Deepgram ou AssemblyAI) → `save_transcript` grava transcrição, vozes ("Participante 1…") e trechos de uma vez. Soma os segundos em `usage_metrics.transcription_seconds`. Vocabulário personalizado: nomes e empresas dos participantes cadastrados.
- **summarize** (`worker/summarize.ts`): monta a transcrição com ids curtos (`s12`, `v2`), chama `lib/ai` (OpenAI, JSON Schema estrito, `store:false`), passa pela validação anti-invenção, gera a ata em Markdown (`{{NUMERO}}` é preenchido no banco), e `save_analysis` cria resumo, nova versão da ata (rascunho) e tarefas "aguardando confirmação" com evidência.
- **Sem chave**, a etapa correspondente fica na fila ("aguardando — falta a chave") e roda sozinha quando a chave for configurada (`supportedKinds()` em `worker/run-job.ts`).
- "Gerar de novo" (outro modelo de ata ou depois de corrigir participantes): `request_analysis`.
- Variáveis no worker (local e Trigger.dev): `DEEPGRAM_API_KEY` e/ou `ASSEMBLYAI_API_KEY`, `OPENAI_API_KEY` (+ opcionais `TRANSCRIPTION_PROVIDER`, `OPENAI_MODEL`). Na Vercel também, para a tela saber se o serviço está ligado.
- Testes/demonstração: `ALLOW_TEST_PROVIDERS=1 TRANSCRIPTION_PROVIDER=fixture AI_PROVIDER=fixture` (resultado marcado como TESTE em toda a interface e nos documentos).
