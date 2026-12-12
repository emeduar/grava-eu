# Inteligência artificial (resumos, atas e plano de ação)

A IA recebe a transcrição já com as vozes identificadas e devolve **um único JSON** com resumos, assuntos, decisões, tarefas, riscos, valores, ata e plano 5W2H (spec 11 e 11.2). Depois, o código confere a resposta (veja "Regras garantidas em código") e monta a ata e o resumo em Markdown, que viram PDF/DOCX em `lib/export`.

**Situação atual (12/12/2026):** o provedor padrão passou a ser a **DeepSeek** (`deepseek-flash`), a pedido do Emerson; **falta `DEEPSEEK_API_KEY`**. A OpenAI continua disponível como alternativa (`AI_PROVIDER=openai` + `OPENAI_API_KEY`).

## DeepSeek (padrão)

- Arquivo: `lib/ai/deepseek.ts`. Chat Completions em `https://api.deepseek.com/chat/completions`, formato compatível com a OpenAI.
- A DeepSeek não tem schema estrito: usamos `response_format: {"type":"json_object"}`, mandamos o JSON Schema no prompt e validamos com zod. Resposta vazia ou fora do formato vira falha temporária (o worker tenta de novo).
- Modelo padrão `deepseek-flash` (troque com `DEEPSEEK_MODEL`, ex.: `deepseek-v4-pro`). Janela de 1M tokens.
- Preço (verificado em 12/12/2026 em <https://api-docs.deepseek.com/quick_start/pricing>), por 1M tokens, horário de pico: entrada US$ 0,30 (US$ 0,006 em cache), saída US$ 1,20; fora do pico, metade.
- HTTP 402 = conta sem saldo (não tenta de novo).

## OpenAI (alternativa)


## Provedor e modelo

| Item            | Escolha                                                                                                                             |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Provedor        | OpenAI, pela **Responses API** (`POST /v1/responses`), com `fetch` puro (sem SDK)                                                   |
| Modelo padrão   | **`gpt-6.1-terra`** (troque com `OPENAI_MODEL`)                                                                                     |
| Formato         | Structured Outputs: `text.format = json_schema`, `strict: true`, schema gerado de `meetingAnalysisSchema` (Zod 4, `z.toJSONSchema`) |
| Raciocínio      | `reasoning.effort = "low"` por padrão (`OPENAI_REASONING_EFFORT` muda)                                                              |
| Limite de saída | 32.000 tokens; tempo máximo de 5 minutos por pedido                                                                                 |

**Por que `gpt-6.1-terra`:** é o modelo atual ("Latest") da linha intermediária da OpenAI, com Structured Outputs e Responses API, janela de 1.050.000 tokens (uma reunião de várias horas cabe com folga), boa escrita em linguagem natural e preço baixo. Para extrair e resumir uma reunião não precisamos dos modelos mais caros (`gpt-6.2-sol`, `gpt-6.3-astra`). Se a qualidade em português não for suficiente nos testes reais, o próximo passo é `OPENAI_MODEL=gpt-6.2-sol` (2× o preço).

### Preços verificados (por 1 milhão de tokens, padrão, até 272 mil tokens de entrada)

Verificado em **12/12/2026** em <https://developers.openai.com/api/docs/pricing> e <https://developers.openai.com/api/docs/models/gpt-6.1-terra>.

| Modelo                     | Entrada  | Entrada em cache | Saída     |
| -------------------------- | -------- | ---------------- | --------- |
| **gpt-6.1-terra** (padrão) | US$ 1,00 | US$ 0,05         | US$ 5,00  |
| gpt-6.2-sol                | US$ 2,00 | US$ 0,10         | US$ 10,00 |
| gpt-6-luna                 | US$ 0,10 | US$ 0,01         | US$ 0,50  |
| gpt-6.3-astra              | US$ 8,00 | US$ 0,40         | US$ 40,00 |

Observações da página do modelo: entrada acima de 272 mil tokens custa 2× (entrada) e 1,5× (saída); Batch/Flex custam 50% menos; processamento regional custa 10% a mais.

### Custo estimado de uma reunião de 1 hora

Premissas: ~10 mil palavras faladas em português ≈ 15 mil tokens; mais ~7 mil tokens dos marcadores de cada fala (`[s12 00:12:35 v2 Mariana]`), ~3 mil de regras/esquema → **~25 mil tokens de entrada**. Saída: JSON completo + raciocínio "low" → **~8 mil tokens**.

| Cenário                    | Cálculo                               | Custo          |
| -------------------------- | ------------------------------------- | -------------- |
| Típico                     | 25k × US$ 1 + 8k × US$ 5 (por milhão) | **≈ US$ 0,07** |
| Resposta longa             | 25k × US$ 1 + 20k × US$ 5             | ≈ US$ 0,13     |
| Teto (saída máxima de 32k) | 25k × US$ 1 + 32k × US$ 5             | ≈ US$ 0,19     |

Cada execução registra `usage` (tokens de entrada e saída) para conferir o custo real.

## Privacidade

- `store: false` em todo pedido: a OpenAI não guarda a resposta para consulta posterior na conta. Pela política da OpenAI, dados enviados pela API não são usados para treinar modelos (salvo opt-in).
- O processamento acontece **fora do Brasil** (servidores da OpenAI). Isso precisa constar na política de privacidade e no aviso de consentimento (ver `docs/SECURITY.md`).
- Só vai para a IA o necessário: título, data/fuso, nomes das vozes, falas com ids, notas do usuário e instruções do modelo personalizado. Nenhum e-mail, telefone ou id interno.
- A chave fica só no servidor/worker (nunca em `NEXT_PUBLIC_*`) e não aparece em mensagens de status.

## Regras garantidas em código (`lib/ai/sanitize.ts`)

O prompt (`lib/ai/prompt.ts`) pede para não inventar nada, mas **o código confere de novo** depois da resposta, sem chamar a IA:

1. **Evidências:** ids que não existem na transcrição são descartados. Decisões, deliberações, tarefas, compromissos e valores **sem nenhuma evidência válida são removidos**.
2. **Responsável / pessoa / "quem" (5W2H):** só fica se for participante (nome ou parte dele) ou se o nome aparecer nas falas citadas; senão vira `null` ("Não definido"). `responsavel_speaker` só fica se a voz existe e fala nas evidências.
3. **Prazos:** `prazo_texto` precisa aparecer nas falas citadas; senão, prazo e data são apagados. `prazo_data` **sem** `prazo_texto` é apagado. A data é **recalculada** pelo código (`lib/dates/relative.ts`) a partir da **data e do fuso da reunião** — "sexta-feira" numa reunião de quarta 09/12/2026 é 11/12/2026. Prazo vago ("semana que vem") fica só como texto.
4. **Valores financeiros:** precisam ter os mesmos dígitos nas falas citadas ("R$ 15 mil" quando foi dito "R$ 12 mil" é removido).
5. **Decisão × sugestão:** a ata só lista `tipo = "decisao"` em Deliberações; sugestões aparecem à parte como "Sugestões (não deliberadas)".
6. **Rótulos provisórios** ("Participante 2") nunca viram nome real.
7. Textos vazios viram `null` e aparecem como **"Não definido"**; listas sem repetição.

Cada correção gera um aviso (`warnings`) para log e revisão.

## Ata e resumo (`lib/ai/minutes.ts`)

- `renderMinutesMarkdown(analysis, ctx)`: layout da spec 12.3 ("ATA DE REUNIÃO Nº 001/2026", informações gerais, participantes, objetivo, pauta, assuntos, deliberações, plano de ação em tabela, pendências, próxima reunião, encerramento, assinaturas). Variações: `simplificada`, `executiva`, `assembleia`/`condominio` (quórum e votações), `projetos` (status dos projetos). Datas e horas no fuso da reunião. Com o provedor de teste, a ata leva o aviso "Documento de TESTE".
- `renderSummaryMarkdown(analysis, ctx)`: resumo rápido, executivo e detalhado, assuntos, decisões, riscos, oportunidades, perguntas sem resposta, próximos passos, valores, compromissos e palavras-chave.
- `nextMinutesNumber("001/2026", 2026)` → `"002/2026"`; ano novo recomeça em `001`.

## Variáveis de ambiente

| Variável                  | Para quê                                                  | Exemplo                     |
| ------------------------- | --------------------------------------------------------- | --------------------------- |
| `OPENAI_API_KEY`          | **Obrigatória** para a IA real                            | `sk-...`                    |
| `OPENAI_MODEL`            | Opcional. Troca o modelo                                  | `gpt-6.1-terra` (padrão)    |
| `OPENAI_REASONING_EFFORT` | Opcional. `none`, `low`, `medium`, `high`, `xhigh`, `max` | `low` (padrão)              |
| `OPENAI_BASE_URL`         | Opcional. Outro endpoint compatível                       | `https://api.openai.com/v1` |
| `AI_PROVIDER`             | Opcional. `openai` (padrão) ou `fixture`                  | `openai`                    |
| `ALLOW_TEST_PROVIDERS`    | Só para testes. `1` libera `AI_PROVIDER=fixture`          | `1`                         |

### Provedor de teste ("fixture")

`AI_PROVIDER=fixture` + `ALLOW_TEST_PROVIDERS=1` liga um provedor que **não usa IA**: monta a análise com regras simples de palavras-chave sobre as próprias falas (nada inventado) e marca tudo como **teste** (`isTest: true`). Serve para testes automáticos e demonstrações sem custo. Sem `ALLOW_TEST_PROVIDERS=1`, pedir o fixture deixa a IA desligada (não cai na OpenAI). **Nunca ligue isso em produção.**

## Erros

Erros da OpenAI viram `ProviderError` (`lib/providers/errors.ts`) com mensagem em português:

| Situação                                 | Código                                            | Tenta de novo? |
| ---------------------------------------- | ------------------------------------------------- | -------------- |
| HTTP 401/403                             | `provider_auth`                                   | Não            |
| HTTP 404                                 | `provider_model`                                  | Não            |
| HTTP 429                                 | `provider_rate_limit`                             | Sim            |
| HTTP 5xx, 408, 409                       | `provider_unavailable`                            | Sim            |
| Outros 4xx                               | `provider_bad_request`                            | Não            |
| Rede / tempo esgotado                    | `provider_network` / `provider_timeout`           | Sim            |
| Recusa do modelo                         | `provider_refusal`                                | Não            |
| Filtro de conteúdo / resposta incompleta | `provider_content_filter` / `provider_incomplete` | Não            |
| JSON vazio, inválido ou fora do formato  | `provider_invalid_response`                       | Sim            |

## Arquivos

- `lib/ai/schema.ts`: formato da resposta (Zod) e tipos de entrada — contrato compartilhado.
- `lib/ai/provider.ts`: interface `LlmProvider`, `getLlmProvider(env)`, `aiConfigStatus(env)`.
- `lib/ai/openai.ts`: provedor OpenAI.
- `lib/ai/fixture.ts`: provedor de teste.
- `lib/ai/prompt.ts`: regras e montagem do prompt.
- `lib/ai/sanitize.ts`: conferência "não inventar".
- `lib/ai/minutes.ts`: ata e resumo em Markdown.
- `lib/ai/index.ts`: `analyzeMeeting(provider, input)` = gerar + conferir.
- `lib/dates/`: datas no fuso da reunião e prazos relativos.
- Testes: `tests/unit/ai-*.test.ts`, `tests/unit/dates-*.test.ts`.
