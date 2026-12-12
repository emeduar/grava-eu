# API REST (`/api/v1`)

API para integrar o Grava Eu a outros sistemas (spec 18). Documentação interativa em **`/api/docs`** e contrato OpenAPI 3.1 em **`/api/v1/openapi.json`**.

## Autenticação

1. No app: **Perfil → Chaves de API → Nova chave**. Escolha "Só leitura" ou "Ler e alterar" e a validade (30, 90, 365 dias ou sem validade).
2. A chave (`ge_...`) aparece **uma única vez**. O banco guarda só o hash SHA-256.
3. Envie em todo pedido: `Authorization: Bearer ge_...` (ou `X-API-Key: ge_...`).

A chave age **como o próprio usuário**: o servidor abre uma sessão do usuário e todas as consultas passam pelo RLS do banco. A API nunca vê mais do que a pessoa vê no app.

- Escopos: `read` (consultar) e `write` (alterar; inclui `read`).
- Limite: `API_RATE_LIMIT_PER_MINUTE` por chave (padrão 120). Cabeçalhos `X-RateLimit-Limit`, `X-RateLimit-Remaining` e, ao passar do limite, `429` com `Retry-After`.
- `Idempotency-Key` nos `POST`: repetir o mesmo pedido devolve a mesma resposta (guardada por 24 h).
- Toda chamada fica na auditoria (`audit_logs`, ação `api.*`).
- Revogar a chave no Perfil corta o acesso na hora.

Requer `SUPABASE_SERVICE_ROLE_KEY` no servidor (Vercel). Sem ela, a API responde `503`.

## Erros

```json
{ "error": { "code": "validation_error", "message": "texto em português", "details": [...] } }
```

`401` chave ausente/inválida/vencida/revogada · `403` falta escopo · `404` não encontrado · `409` conflito (ex.: arquivo duplicado) · `422` dados inválidos · `429` limite · `501` recurso da Fase 2.

## Endpoints

| Método | Caminho | Escopo | O que faz |
| --- | --- | --- | --- |
| GET | `/meetings` | read | Lista com busca (`q`), `view` (active, favorites, archived, trash), `folder_id`, `tag_id`, `source`, `status`, `participant`, `from`, `to`, `sort`, `limit`, `offset` |
| POST | `/meetings` | write | Importa uma transcrição pronta (`segments` ou `content` + `format` txt/srt/vtt/json) |
| GET/PATCH/DELETE | `/meetings/{id}` | read/write | Detalhes; alterar título, favorito, arquivada, pasta, etiquetas, `in_trash:false` (restaurar); apagar (lixeira, ou `?permanent=true` se já estiver nela) |
| GET | `/meetings/{id}/transcript` | read | `format=json` (padrão), `txt`, `srt`, `vtt`, `md`, `csv` |
| GET | `/meetings/{id}/summary` | read | Resumo estruturado |
| GET | `/meetings/{id}/minutes` | read | Ata (`format=json`, `md`, `pdf`, `docx`; `version=N`) |
| GET | `/meetings/{id}/actions` | read | Plano de ação da conversa |
| GET | `/meetings/{id}/participants` | read | Participantes e tempo de fala |
| POST | `/meetings/{id}/process` | write | Reprocessar (tenta de novo o que falhou ou gera o resumo) |
| POST | `/uploads` → PUT na URL → POST `/uploads/{id}/complete` | write | Enviar áudio/vídeo em 3 passos; GET `/uploads/{id}` mostra o andamento |
| POST | `/recordings` · GET `/recordings/{id}` | write/read | Mesmo fluxo, para gravações |
| PATCH | `/participants/{id}` | write | Renomear participante |
| PATCH | `/segments/{id}` | write | Trocar quem falou ou corrigir o texto de uma fala |
| GET/POST | `/tasks` · GET/PATCH `/tasks/{id}` | read/write | Tarefas |
| GET | `/calls` · `/calls/{id}` · POST `/calls/import` | read/write | Ligações (conversas de origem ligação) |
| GET | `/search?q=` | read | Busca no título e no que foi dito, com trecho e segundo |
| GET/POST | `/folders` · `/tags` | read/write | Pastas e etiquetas |
| GET | `/usage` | read | Consumo do mês e limites do plano |
| GET | `/audit-logs` | read | Auditoria do próprio usuário |
| POST | `/chat` | read | Fase 2 (responde `501`) |

## Exemplo

```bash
curl -H "Authorization: Bearer $GRAVA_EU_KEY" "https://SEU-DOMINIO/api/v1/meetings?q=contrato&limit=5"
curl -H "Authorization: Bearer $GRAVA_EU_KEY" "https://SEU-DOMINIO/api/v1/meetings/ID/transcript?format=srt" -o reuniao.srt
```

## Fica para depois

OAuth 2.1 para aplicativos de terceiros (hoje: chaves por usuário), webhooks e chaves por organização com papéis próprios.
