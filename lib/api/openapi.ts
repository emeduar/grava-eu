/**
 * Documento OpenAPI 3.1 da API REST (spec 18). Servido em /api/v1/openapi.json
 * e mostrado de forma interativa em /api/docs.
 */
type Op = {
  summary: string;
  description?: string;
  scope: "read" | "write";
  params?: { name: string; in: "query" | "path"; description: string; schema?: Record<string, unknown>; required?: boolean }[];
  body?: Record<string, unknown>;
  idempotent?: boolean;
  tag: string;
  responses?: Record<string, unknown>;
};

const idParam = { name: "id", in: "path" as const, description: "ID (uuid)", required: true, schema: { type: "string", format: "uuid" } };
const page = [
  { name: "limit", in: "query" as const, description: "Itens por página (1 a 100, padrão 20)", schema: { type: "integer", minimum: 1, maximum: 100 } },
  { name: "offset", in: "query" as const, description: "Quantos itens pular", schema: { type: "integer", minimum: 0 } },
];

const uploadBody = {
  type: "object",
  required: ["filename", "mime_type", "size_bytes"],
  properties: {
    filename: { type: "string", example: "reuniao.m4a" },
    mime_type: { type: "string", example: "audio/mp4" },
    size_bytes: { type: "integer", example: 1048576 },
    title: { type: "string" },
    sha256: { type: "string", description: "Hash SHA-256 (hex) para detectar duplicados e conferir integridade" },
    source: { type: "string", enum: ["device", "whatsapp", "phone_call", "voice_recorder", "telegram", "video_call", "other"] },
    recorded_at: { type: "string", format: "date-time", description: "Data original da gravação" },
    duration_seconds: { type: "integer" },
    allow_duplicate: { type: "boolean", default: false },
  },
};

const ops: Record<string, Record<string, Op>> = {
  "/meetings": {
    get: {
      tag: "Conversas",
      scope: "read",
      summary: "Listar conversas",
      description: "Busca, filtros avançados, ordenação e paginação.",
      params: [
        ...page,
        { name: "q", in: "query", description: "Busca no título e na transcrição" },
        { name: "view", in: "query", description: "active | favorites | archived | trash" },
        { name: "sort", in: "query", description: "recent | oldest | title | longest | relevance" },
        { name: "folder_id", in: "query", description: "Pasta (inclui subpastas) ou none" },
        { name: "tag_id", in: "query", description: "Etiqueta" },
        { name: "participant", in: "query", description: "Parte do nome de um participante" },
        { name: "source", in: "query", description: "recording | upload | call_import | note | transcript" },
        { name: "status", in: "query", description: "queued | processing | ready | failed ..." },
        { name: "from", in: "query", description: "Criadas a partir de (ISO 8601)" },
        { name: "to", in: "query", description: "Criadas até (ISO 8601)" },
      ],
    },
    post: {
      tag: "Conversas",
      scope: "write",
      idempotent: true,
      summary: "Criar conversa a partir de transcrição pronta",
      description: "TXT, SRT, VTT ou JSON (content) ou lista de falas (segments). Para áudio e vídeo use /uploads.",
      body: {
        type: "object",
        required: ["title", "transcript"],
        properties: {
          title: { type: "string" },
          started_at: { type: "string", format: "date-time" },
          analyze: { type: "boolean", default: true, description: "Gerar resumo, ata e plano de ação" },
          template: { type: "string", description: "Modelo de ata (formal, executiva, comercial...)" },
          transcript: {
            type: "object",
            properties: {
              format: { type: "string", enum: ["txt", "srt", "vtt", "json"] },
              content: { type: "string" },
              language: { type: "string", example: "pt-BR" },
              segments: {
                type: "array",
                items: {
                  type: "object",
                  required: ["start", "end", "text"],
                  properties: { start: { type: "number" }, end: { type: "number" }, speaker: { type: "string" }, text: { type: "string" } },
                },
              },
            },
          },
        },
      },
    },
  },
  "/meetings/{id}": {
    get: { tag: "Conversas", scope: "read", summary: "Detalhes da conversa", params: [idParam] },
    patch: {
      tag: "Conversas",
      scope: "write",
      summary: "Alterar conversa",
      description: "Título, favorito, arquivada, pasta, etiquetas. in_trash: false restaura da lixeira.",
      params: [idParam],
      body: {
        type: "object",
        properties: {
          title: { type: "string" },
          is_favorite: { type: "boolean" },
          archived: { type: "boolean" },
          folder_id: { type: ["string", "null"], format: "uuid" },
          tag_ids: { type: "array", items: { type: "string", format: "uuid" } },
          in_trash: { type: "boolean", enum: [false] },
        },
      },
    },
    delete: {
      tag: "Conversas",
      scope: "write",
      summary: "Mandar para a lixeira (ou excluir de vez)",
      description: "Sem parâmetros: lixeira (restaurável por 30 dias). ?permanent=true exclui de vez o que já está na lixeira, com os arquivos.",
      params: [idParam, { name: "permanent", in: "query", description: "true para excluir de vez" }],
    },
  },
  "/meetings/{id}/process": {
    post: {
      tag: "Conversas",
      scope: "write",
      idempotent: true,
      summary: "Processar de novo",
      description: "Tenta de novo etapas que falharam; senão, gera de novo resumo, ata e plano de ação.",
      params: [idParam],
      body: { type: "object", properties: { template: { type: "string" } } },
    },
  },
  "/meetings/{id}/transcript": {
    get: {
      tag: "Documentos",
      scope: "read",
      summary: "Transcrição",
      params: [idParam, { name: "format", in: "query", description: "json (padrão) | txt | srt | vtt | md | csv" }],
    },
  },
  "/meetings/{id}/summary": { get: { tag: "Documentos", scope: "read", summary: "Resumo e análise da IA (com evidências)", params: [idParam] } },
  "/meetings/{id}/minutes": {
    get: {
      tag: "Documentos",
      scope: "read",
      summary: "Ata",
      params: [idParam, { name: "format", in: "query", description: "json (padrão) | md | pdf | docx" }, { name: "version", in: "query", description: "Versão (padrão: atual)" }],
    },
  },
  "/meetings/{id}/actions": { get: { tag: "Documentos", scope: "read", summary: "Plano de ação da conversa", params: [idParam] } },
  "/meetings/{id}/participants": { get: { tag: "Participantes", scope: "read", summary: "Vozes, nomes e tempo de fala", params: [idParam] } },
  "/participants/{id}": {
    patch: {
      tag: "Participantes",
      scope: "write",
      summary: "Corrigir cadastro do participante",
      params: [idParam],
      body: { type: "object", properties: { name: { type: "string" }, company: { type: "string" }, role: { type: "string" }, email: { type: "string" } } },
    },
  },
  "/segments/{id}": {
    patch: {
      tag: "Participantes",
      scope: "write",
      summary: "Corrigir uma fala (texto ou quem falou)",
      params: [idParam],
      body: { type: "object", properties: { text: { type: "string" }, speaker_id: { type: ["string", "null"], format: "uuid" } } },
    },
  },
  "/uploads": {
    post: {
      tag: "Arquivos",
      scope: "write",
      idempotent: true,
      summary: "Registrar arquivo de áudio/vídeo para envio",
      description: "Devolve upload.url: envie o arquivo com PUT e depois chame /uploads/{id}/complete.",
      body: uploadBody,
    },
  },
  "/uploads/{id}": { get: { tag: "Arquivos", scope: "read", summary: "Situação do envio e do processamento", params: [idParam] } },
  "/uploads/{id}/complete": { post: { tag: "Arquivos", scope: "write", idempotent: true, summary: "Confirmar envio e processar", params: [idParam] } },
  "/recordings": { post: { tag: "Arquivos", scope: "write", idempotent: true, summary: "Registrar gravação para envio", body: uploadBody } },
  "/recordings/{id}": { get: { tag: "Arquivos", scope: "read", summary: "Metadados do arquivo", params: [idParam] } },
  "/calls": { get: { tag: "Ligações", scope: "read", summary: "Ligações importadas", params: [...page, { name: "q", in: "query", description: "Busca" }, { name: "participant", in: "query", description: "Participante" }] } },
  "/calls/{id}": { get: { tag: "Ligações", scope: "read", summary: "Detalhes da ligação", params: [idParam] } },
  "/calls/import": { post: { tag: "Ligações", scope: "write", idempotent: true, summary: "Importar ligação gravada", body: uploadBody } },
  "/tasks": {
    get: {
      tag: "Tarefas",
      scope: "read",
      summary: "Listar tarefas",
      params: [
        ...page,
        { name: "status", in: "query", description: "awaiting_confirmation | todo | in_progress | waiting | blocked | done | canceled" },
        { name: "open", in: "query", description: "true: só em aberto" },
        { name: "overdue", in: "query", description: "true: só atrasadas" },
        { name: "meeting_id", in: "query", description: "Da conversa" },
      ],
    },
    post: {
      tag: "Tarefas",
      scope: "write",
      idempotent: true,
      summary: "Criar tarefa",
      body: {
        type: "object",
        required: ["title"],
        properties: { title: { type: "string" }, meeting_id: { type: "string", format: "uuid" }, assignee: { type: "string" }, due_at: { type: "string", format: "date-time" } },
      },
    },
  },
  "/tasks/{id}": {
    get: { tag: "Tarefas", scope: "read", summary: "Detalhes da tarefa", params: [idParam] },
    patch: {
      tag: "Tarefas",
      scope: "write",
      summary: "Alterar tarefa",
      params: [idParam],
      body: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          assignee: { type: "string" },
          status: { type: "string" },
          priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
          due_at: { type: ["string", "null"], format: "date-time" },
          notes: { type: "string" },
        },
      },
    },
  },
  "/folders": {
    get: { tag: "Organização", scope: "read", summary: "Pastas e subpastas" },
    post: { tag: "Organização", scope: "write", idempotent: true, summary: "Criar pasta", body: { type: "object", required: ["name"], properties: { name: { type: "string" }, parent_id: { type: "string", format: "uuid" } } } },
  },
  "/tags": {
    get: { tag: "Organização", scope: "read", summary: "Etiquetas" },
    post: { tag: "Organização", scope: "write", idempotent: true, summary: "Criar etiqueta", body: { type: "object", required: ["name"], properties: { name: { type: "string" } } } },
  },
  "/search": { get: { tag: "Busca", scope: "read", summary: "Busca global", params: [{ name: "q", in: "query", description: "Texto (mín. 2 letras)", required: true }, ...page] } },
  "/chat": { post: { tag: "Busca", scope: "read", summary: "Chat com as conversas (Fase 2: responde 501)" } },
  "/audit-logs": { get: { tag: "Conta", scope: "read", summary: "Registros de auditoria", params: [...page, { name: "action", in: "query", description: "Prefixo da ação, ex.: api." }, { name: "kind", in: "query", description: "all | changed | deleted (mesmo filtro da tela Histórico; all esconde chamadas automáticas)" }] } },
  "/usage": { get: { tag: "Conta", scope: "read", summary: "Plano e consumo do mês" } },
};

export function openApiDocument(baseUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [path, methods] of Object.entries(ops)) {
    paths[path] = {};
    for (const [method, op] of Object.entries(methods)) {
      const params = [
        ...(op.params ?? []).map((p) => ({ ...p, schema: p.schema ?? { type: "string" }, required: p.in === "path" ? true : (p.required ?? false) })),
        ...(op.idempotent
          ? [{ name: "Idempotency-Key", in: "header", required: false, description: "Repetir a mesma chave devolve a mesma resposta (24 h)", schema: { type: "string" } }]
          : []),
      ];
      paths[path][method] = {
        tags: [op.tag],
        summary: op.summary,
        ...(op.description ? { description: op.description } : {}),
        security: [{ apiKey: [] }],
        "x-scope": op.scope,
        ...(params.length ? { parameters: params } : {}),
        ...(op.body ? { requestBody: { required: true, content: { "application/json": { schema: op.body } } } } : {}),
        responses: {
          [method === "post" ? "201" : "200"]: { description: "Sucesso" },
          "401": { $ref: "#/components/responses/Unauthorized" },
          "403": { description: "Sem o escopo necessário ou sem permissão", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "404": { description: "Não encontrado", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "422": { description: "Dados inválidos", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "429": { $ref: "#/components/responses/RateLimited" },
        },
      };
    }
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Grava Eu — API",
      version: "1.0.0",
      description:
        "API REST do Grava Eu. Autentique com uma chave de API (Perfil → Chaves de API) no cabeçalho `Authorization: Bearer ge_...`. " +
        "Escopos: `read` (consultar) e `write` (alterar; inclui read). Limite: 120 requisições por minuto por chave. " +
        "Listas são paginadas com `limit` e `offset`. POSTs aceitam o cabeçalho `Idempotency-Key`. " +
        "A API respeita as mesmas permissões do aplicativo. Servidor MCP: `/api/mcp` (Streamable HTTP, mesma chave).",
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    components: {
      securitySchemes: { apiKey: { type: "http", scheme: "bearer", bearerFormat: "ge_..." } },
      schemas: {
        Error: {
          type: "object",
          properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, details: {} } } },
        },
      },
      responses: {
        Unauthorized: { description: "Chave ausente, inválida, revogada ou expirada", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        RateLimited: { description: "Limite de requisições atingido (veja Retry-After)", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
      },
    },
    paths,
  };
}

export const API_PATHS = Object.keys(ops);
