# Transcrição

**Status: comparação ainda não rodada — faltam as chaves** (`DEEPGRAM_API_KEY` e `ASSEMBLYAI_API_KEY`). O código dos dois serviços está pronto e testado com respostas de exemplo, mas ainda não ouviu nenhuma reunião de verdade.

## O que esta parte faz

O Grava Eu não transcreve o áudio sozinho: ele envia a gravação para um serviço especializado (hoje, **Deepgram** ou **AssemblyAI**) e recebe o texto de volta.

Cada serviço responde num formato diferente. A pasta `lib/transcription/` funciona como um **tradutor**: converte a resposta de qualquer serviço para um formato único do Grava Eu (trechos com horário, quem falou, texto e confiança). O resto do app só conhece esse formato. Por isso dá para **trocar de serviço mudando uma variável de ambiente**, sem mexer em telas, resumos ou exportações.

Nessa tradução o código também:

- junta falas seguidas da mesma pessoa em um trecho só;
- marca trechos problemáticos, **sem nunca inventar palavras**:
  - `inaudible`: trecho que não deu para entender;
  - `overlap`: duas pessoas falando ao mesmo tempo;
  - `review`: o serviço teve pouca confiança (abaixo de 60%) — vale conferir;
- envia o **dicionário personalizado** (nomes de empresas, termos técnicos) para o serviço reconhecer melhor essas palavras.

## Os serviços

Preços conferidos em 12/12/2026 nas páginas oficiais (plano pago por uso, áudio já gravado, em dólares).

| | Deepgram | AssemblyAI |
|---|---|---|
| Modelo padrão | `nova-3` | `assemblyai-stt-3-7` (AssemblyAI-STT-3.7), com `universal-2` de reserva |
| Português do Brasil | Sim (`pt-BR`) | Sim (`pt`, reconhece o português brasileiro) |
| Preço base | US$ 0,0043/min = **US$ 0,258/hora** | **US$ 0,21/hora** |
| Separar quem falou (diarização) | Incluída no preço | + US$ 0,02/hora |
| **Total usado pelo app** | **US$ 0,258/hora** | **US$ 0,23/hora** |
| Dicionário personalizado (se usado) | + US$ 0,0013/min (US$ 0,078/hora) | + US$ 0,05/hora |
| Outros modelos que o app conhece | `nova-3-multilingual` (US$ 0,0052/min) | `universal-2` (US$ 0,15/hora), `universal-3-5-pro` (sendo aposentado, US$ 0,21/hora) |

Exemplo: uma reunião de 1 hora custa cerca de **R$ 1,40** no Deepgram e **R$ 1,25** na AssemblyAI (com dólar a R$ 5,50), sem o dicionário.

Fontes:

- Deepgram, preços: <https://deepgram.com/pricing>
- Deepgram, idiomas do Nova-3 (`pt`, `pt-BR`, `pt-PT`): <https://developers.deepgram.com/docs/models-overview>
- AssemblyAI, preços (página atualizada em 10/11/2026): <https://www.assemblyai.com/pricing>
- AssemblyAI, idiomas (português no STT-3.7 e no Universal-2): <https://www.assemblyai.com/docs/pre-recorded-audio/supported-languages>

> Os preços mudam. Antes de decidir, confira de novo nessas páginas. Os valores usados pelo app ficam em `lib/transcription/deepgram.ts` e `lib/transcription/assemblyai.ts`.

### Provedor de teste ("fixture")

Existe um terceiro provedor, o **fixture**, que **não transcreve nada**: devolve sempre a mesma conversa inventada (uma reunião sobre proposta comercial, com três vozes, um trecho inaudível e um trecho para revisão). Ele serve para testes automáticos e demonstrações sem gastar dinheiro. A transcrição vem marcada como **dados de teste**, e ele só funciona com `ALLOW_TEST_PROVIDERS=1`. **Nunca ligue isso em produção.**

## Configuração (variáveis de ambiente)

Coloque no arquivo `.env.local` (no computador) ou nas variáveis do servidor:

| Variável | Para que serve | Exemplo |
|---|---|---|
| `DEEPGRAM_API_KEY` | Chave do Deepgram (painel do Deepgram → API Keys) | `dg_...` |
| `ASSEMBLYAI_API_KEY` | Chave da AssemblyAI (painel da AssemblyAI → API Keys) | `...` |
| `TRANSCRIPTION_PROVIDER` | Opcional. Força o serviço: `deepgram`, `assemblyai` ou `fixture` | `assemblyai` |
| `DEEPGRAM_MODEL` | Opcional. Modelo do Deepgram (padrão `nova-3`) | `nova-3` |
| `ASSEMBLYAI_MODEL` | Opcional. Modelo da AssemblyAI (padrão `assemblyai-stt-3-7`) | `universal-2` |
| `ALLOW_TEST_PROVIDERS` | Só para testes. `1` libera o provedor `fixture` | `1` |

Qual serviço é usado:

1. Se `TRANSCRIPTION_PROVIDER` estiver preenchida, vale ela (e a chave correspondente precisa existir).
2. Senão, o **Deepgram**, se houver `DEEPGRAM_API_KEY`.
3. Senão, a **AssemblyAI**, se houver `ASSEMBLYAI_API_KEY`.
4. Senão, a transcrição fica **desligada**, e o app avisa o que falta.

O `fixture` nunca é escolhido sozinho: precisa de `TRANSCRIPTION_PROVIDER=fixture` **e** `ALLOW_TEST_PROVIDERS=1`.

## Como comparar os dois serviços

A escolha final deve ser feita com **gravações reais**, não só pelo preço.

### 1. Junte pelo menos 10 amostras reais em português do Brasil

Cubra os cinco tipos de situação (pelo menos duas de cada):

- **presencial**: reunião numa sala, celular sobre a mesa;
- **online**: Meet, Zoom ou Teams;
- **ligacao**: ligação telefônica gravada;
- **whatsapp**: áudio do WhatsApp;
- **ruidoso**: ambiente com barulho (café, rua, ar-condicionado alto).

Use gravações que você tem autorização para usar.

### 2. Organize a pasta assim

```
amostras/
  reuniao-sala-01.m4a      ← o áudio (mp3, m4a, wav, ogg, opus ou webm)
  reuniao-sala-01.txt      ← opcional: transcrição feita por uma pessoa (para medir erros)
  reuniao-sala-01.json     ← opcional: tipo e número de pessoas
  ligacao-cliente-02.mp3
  ligacao-cliente-02.txt
  ligacao-cliente-02.json
  ...
```

O `.json` de cada áudio fica assim:

```json
{ "categoria": "presencial", "falantes": 3 }
```

Sem o `.txt` não dá para calcular o WER (taxa de erro de palavras). Sem o `.json` não dá para saber se o serviço acertou o número de pessoas. Vale o trabalho de fazer os dois.

### 3. Rode o comando

Com as duas chaves no `.env.local`, na pasta do projeto:

```bash
node --env-file-if-exists=.env.local --import tsx scripts/compare-transcription.ts amostras
```

Para testar só um serviço (por exemplo, enquanto só tem uma chave):

```bash
node --env-file-if-exists=.env.local --import tsx scripts/compare-transcription.ts amostras --only deepgram
node --env-file-if-exists=.env.local --import tsx scripts/compare-transcription.ts amostras --only assemblyai
```

O script envia os áudios direto do computador. Se os áudios estiverem num endereço público (por exemplo, um bucket), defina `SAMPLES_BASE_URL` e os serviços baixam de lá.

O resultado é salvo em **`docs/TRANSCRIPTION-RESULTADOS.md`**.

### 4. O que é medido

| Critério | O que significa | Melhor quando |
|---|---|---|
| **WER** | Porcentagem de palavras erradas, faltando ou sobrando, comparando com a transcrição humana. Também aparece "sem acentos", para ver se o erro é só de acentuação. | Menor |
| **Diarização** | Se o serviço encontrou o número certo de pessoas. | Menor erro |
| **Pontuação** | Sinais de pontuação a cada 100 palavras: texto legível ou um bloco corrido. | Próximo da transcrição humana |
| **Custo/hora** | Preço por hora de áudio (tabela acima). | Menor |
| **Latência** | Tempo para transcrever ÷ duração do áudio. | Menor |

O relatório dá uma **nota** (menor = melhor):

> 0,5 × WER + 0,2 × erro de diarização + 0,2 × custo + 0,1 × latência

Custo e latência são comparados com o mais caro e o mais lento. Se a diferença entre os dois for pequena (menos de 0,02), ouça os trechos marcados e decida também pela experiência.

### 5. Depois de decidir

Defina `TRANSCRIPTION_PROVIDER` com o serviço escolhido (ou deixe só a chave dele) e atualize o status no topo deste documento.

## Para quem programa

- `lib/transcription/types.ts`: formato único (`NormalizedTranscript`, `TranscriptionProvider`).
- `lib/transcription/index.ts`: `getTranscriptionProvider(env)` e `transcriptionConfigStatus(env)`.
- `lib/transcription/deepgram.ts`, `assemblyai.ts`: adaptadores de cada serviço.
- `lib/transcription/fixture.ts`: provedor de teste.
- `lib/transcription/normalize.ts`: junção de trechos e marcações.
- `lib/transcription/wer.ts`, `compare.ts`: métricas e relatório da comparação.
- `scripts/compare-transcription.ts`: script de comparação.
- Testes: `npx vitest run tests/unit/transcription`.
