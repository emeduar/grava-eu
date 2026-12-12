# MCP (`/api/mcp`)

Servidor MCP (spec 19) para assistentes de IA (Claude, ChatGPT e outros) consultarem e organizarem as conversas. Usa o SDK oficial `@modelcontextprotocol/sdk` com transporte **Streamable HTTP sem sessão** (cada pedido é independente, ideal para a Vercel).

## Como conectar

1. Crie uma chave em **Perfil → Chaves de API** ("Só leitura" se o assistente não precisar alterar nada).
2. No assistente, adicione um servidor MCP remoto:
   - URL: `https://SEU-DOMINIO/api/mcp`
   - Cabeçalho: `Authorization: Bearer ge_...`

O assistente enxerga só o que o dono da chave enxerga (mesmo RLS do app). Cada chamada de ferramenta fica na auditoria (`mcp.tool`) e conta no limite por minuto da chave.

## Ferramentas (25)

**Consulta (read):** `list_meetings`, `get_meeting`, `search_meetings`, `get_transcript` (trecho opcional por segundos), `get_summary`, `get_meeting_minutes`, `get_action_plan`, `list_participants`, `list_pending_tasks`, `list_calls`, `get_call`, `get_recording_metadata`.

**Alteração (write):** `import_file` (transcrição em texto), `identify_participant`, `create_task`, `update_task`, `update_meeting` (mandar para a lixeira exige `confirm: true`).

**Inteligência:** `search_knowledge_base`, `generate_report`, `compare_meetings`, `generate_summary`, `generate_meeting_minutes`, `generate_action_plan` (as três últimas colocam o pedido na fila de IA).

Ferramentas de consulta são marcadas `readOnlyHint`; as que apagam, `destructiveHint`.

## Fica para depois

OAuth 2.1 com registro dinâmico de cliente (para conectar sem colar chave), tabela `mcp_clients` e envio de e-mails/mensagens com confirmação (Fase 2).
