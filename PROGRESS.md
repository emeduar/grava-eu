# PROGRESS — Grava Eu

Atualizado em: 12/12/2026 · Etapa atual: **1 — Fundação** (concluída, aguardando GitHub/Supabase/Vercel reais)

Percentuais medem o que foi implementado **e verificado** em relação ao escopo do MVP (Fase 1).

| Módulo | Status | Progresso |
| --- | --- | --- |
| Arquitetura | Base pronta | 30% |
| Design system | Pronto (claro/escuro, tokens, componentes base) | 60% |
| Autenticação | E-mail/senha, magic link, recuperação prontos; Google/Microsoft prontos no código, faltam credenciais | 50% |
| Banco de dados | Núcleo multiempresa + RLS testado; demais tabelas nas próximas etapas | 20% |
| Gravação | Captura no navegador com consentimento registrado, sem envio à nuvem | 15% |
| Importação | Pendente | 0% |
| Transcrição | Pendente | 0% |
| Participantes | Pendente | 0% |
| Inteligência artificial | Pendente | 0% |
| Atas | Pendente | 0% |
| Plano de ação | Tabela e listagem básica | 5% |
| Ligações | Pendente | 0% |
| API REST | Pendente | 0% |
| MCP | Pendente | 0% |
| Segurança | RLS, cabeçalhos HTTP, proteção de redirecionamento, segredos fora do código | 25% |
| Testes | Unidade, RLS e ponta a ponta rodando | 25% |
| GitHub | Bloqueado: GitHub não conectado ao projeto | 0% |
| Vercel | Bloqueado: conta/projeto não criados | 0% |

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
| Repositório GitHub `grava-eu` | Conectar o GitHub ao projeto no Claude | Responsável |
| Supabase (dev/homolog/prod, sa-east-1) | Criar conta/projetos e informar URL + anon key + service role | Responsável |
| Login com Google | Client ID/Secret no Google Cloud + ativar no Supabase | Responsável |
| Login com Microsoft | App no Microsoft Entra (client ID/secret/tenant) + ativar no Supabase | Responsável |
| E-mails transacionais | Conta Resend + domínio próprio (decisão 11) | Responsável |
| Vercel | Conta/projeto ligado ao GitHub | Responsável |

## Decisões da seção 31 (todas aceitas com o padrão recomendado em 12/12/2026)

1. Público inicial: profissional individual com organização pessoal automática — **implementado**.
2. Fase 1 dividida em 1A e 1B — adotado no plano.
3. Capacitor fora do MVP.
4. Fila e workers: Trigger.dev com FFmpeg (etapa de processamento).
5. Limites: 1 GB e 4 h por arquivo — **gravados na tabela `plans`**.
6. Planos e cotas da seção 30.5 — **gravados na tabela `plans`**.
7. Fim da cota: salvar áudio e enfileirar (status `awaiting_quota` já existe).
8. Encarregado (DPO): nome e contato ainda a definir.
9. Retenção: áudio 365 dias, documentos até exclusão, lixeira 30 dias, logs 6–12 meses.
10. Backup: MVP RPO 24 h / RTO 4 h.
11. Domínio e e-mail remetente: a definir.
12. Logo e textos da landing: marca provisória em uso, a definir.

## Próxima etapa (2)

Onboarding (3 telas), gravação com salvamento local (IndexedDB) e envio retomável ao Storage, central de importação e fila de processamento.
