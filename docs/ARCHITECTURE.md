# Arquitetura

## Visão geral (etapas 1 e 2)

```
Navegador / PWA ──► Vercel (Next.js 16)
                     ├─ proxy.ts ............ renova sessão Supabase e protege rotas
                     ├─ app/(auth) .......... telas públicas de acesso
                     ├─ app/(app) ........... área logada (shell estático + conteúdo em streaming)
                     ├─ app/auth/* .......... callback OAuth/PKCE, confirmação por token, logout
                     └─ lib/data/* .......... acesso a dados no servidor (DAL)
                               │
                               ▼
                     Supabase (sa-east-1): Auth · Postgres + RLS · Storage privado (TUS)
                               ▲
                               │ service_role
                     Worker: Trigger.dev + FFmpeg (produção) ou `npm run worker` (local)
```

Etapa 2: gravação com blocos no IndexedDB, envio retomável (TUS) ao Storage privado, central de importação, fila `processing_jobs` e extração de áudio com FFmpeg fora da Vercel. Detalhes em [PROCESSING.md](PROCESSING.md). Próximas etapas: transcrição, LLM, API REST `/api/v1` e MCP `/api/mcp`.

## Decisões

| Decisão | Motivo |
| --- | --- |
| Next.js 16 com **Cache Components** e **Partial Prefetching** | Padrão atual do framework. O "casco" de cada tela (menu, títulos) é estático e abre na hora; os dados do usuário chegam em streaming dentro de `<Suspense>` com skeletons. |
| `proxy.ts` (antigo middleware) | Renova a sessão do Supabase a cada requisição e redireciona quem não está logado. A checagem definitiva é feita de novo no servidor (`getCurrentUser`) e no banco (RLS). |
| `getClaims()` em vez de `getSession()` | Valida o JWT no servidor; `getSession()` confia no cookie. |
| DAL em `lib/data` e `lib/auth/session.ts` | Todo acesso a dados no servidor passa por funções `server-only`; o cliente recebe só o necessário. |
| RLS como camada principal de autorização | Mesmo que uma rota esqueça uma checagem, o banco não devolve dados de outra pessoa ou organização. |
| Componentes no padrão shadcn/ui escritos no repositório | Controle total do visual; sem dependência de registro externo. |
| Navegação em `lib/navigation.ts` com `phase` e `enabled` | Fonte única. Telas de fases futuras ficam ocultas até existirem (spec 26). |
| Limites e planos no banco (`plans`) | Mudam sem deploy (spec 30.4). |
| Tipos do banco gerados (`types/database.ts`) | O CI falha se as migrations mudarem sem regenerar os tipos. |

## Futuro nativo

A UI é responsiva e isolada de APIs do navegador em `lib/audio`, para que a gravação em segundo plano possa ser trocada por um plugin Capacitor na Fase 2 sem reescrever telas.
