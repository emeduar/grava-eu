# Fechamento de QA e devolutiva — 29/12/2026

Este registro aponta o que foi corrigido e a prova disponível. Ele não marca como concluído o que exige teste humano, dado do controlador ou decisão formal.

## Correções técnicas e um defeito em validação

| Apontamento | Situação | Evidência |
| --- | --- | --- |
| Controles de concluir tarefa sem funcionar | Corrigido; botão chama a atualização de estado e oferece feedback. | PR #37 e CI `52532873602`. |
| Transcrição importada continuava em “Aguardando transcrição” | Corrigido o estado exibido após importação. | Testes unitários em `tests/unit/formats.test.ts`; CI `52532873602`. |
| Segmento de áudio de 5 s incluído incorretamente | Corrigido o limite por duração real. | Testes do fixture e E2E no CI `52532873602`. |
| Erros de autorização/RLS, autoassociação e eventos falsos | Endurecidos controles de banco e caminhos de API cobertos pela suíte. | Testes SQL em `tests/db/`; CI `52532873602`. |
| Open redirect | Validação de destino após autenticação corrigida. | Testes unitários de rota/autenticação; CI `52532873602`. |
| Troca de senha fraca | Regras e exigência de senha atual implementadas; limite de autenticação configurado. | Código em `app/(app)/profile` e validação da configuração de Auth; falta evidência de proteção externa contra senhas vazadas. |
| Backup sem cifra | O fluxo atual gerou backup cifrado e artefato `grava-eu-backup-9`. | [Execução 52529448434](https://github.com/emeduar/grava-eu/actions/runs/52529448434), 18.260.913 bytes. |
| Contato de segurança | `security.txt` publicado e acessível em produção. | GET em `https://grava-eu.vercel.app/.well-known/security.txt`: HTTP 200. |
| API/MCP e documentação | OpenAPI e `/api/docs` respondem em produção; CI inclui chamada REST e MCP autenticada em ambiente local. | GET `/api/docs` e `/api/v1/openapi.json`: HTTP 200; CI `52532873602`. |
| Exportação por link público | Causa identificada: módulo PDF externo falha ao carregar `fontkit` ESM antes da validação. Correção de empacotamento e E2E para PDF/DOCX/Markdown e links inválidos incluídos neste PR; falta CI e confirmação na prévia/produção. | Logs da Vercel de 29/12; `next.config.ts`, `lib/export/pdf.ts`, `tests/e2e/documents.spec.ts`. |
| Produção e pipeline | Produção saudável e checks verdes. | `/api/health`: HTTP 200; CI `52532873602`. |
| `main` sem proteção | Corrigido em 29/12. | API GitHub confirma checks obrigatórios, conversas resolvidas e bloqueio de force push/exclusão. |

## Itens sem prova de encerramento

1. **Teste da dupla (Matheus):** o resultado não foi inventado. Executar com Matheus usando duas contas, registrar data/dispositivo, consentimento, ações de cada conta, tentativa de acesso cruzado, resultado e capturas estritamente necessárias. O CI não substitui esse teste.
2. **Seis justificativas de produto/infraestrutura:** a especificação oferece padrões recomendados, mas marca decisões como “a confirmar”. Para cada uma, o responsável precisa confirmar a razão real e a alternativa rejeitada. Não apresentar recomendação como decisão já aprovada.
3. **Restauração integral:** falta restaurar banco e objetos do Storage num ambiente isolado e medir RTO/RPO; Docker Desktop indisponível impediu o ensaio local.
4. **Retenção:** falta observar execução bem-sucedida na versão Trigger.dev `20261229.1` e conferir resultado da limpeza.
5. **Incidente do backup antigo:** o artefato bruto não aparece mais na API, mas esteve publicado no repositório público. Falta verificar registros de download disponíveis e documentar avaliação de impacto/decisão de privacidade.
6. **Responsável legal e política:** faltam nome/contato corretos do controlador/encarregado e revisão jurídica dos termos/política.
7. **CSP:** a política atual é Report-Only; falta analisar violações e fazer enforcement validado.
8. **Conta e UX real:** exportação/exclusão existem no código, mas falta anexar evidência do fluxo real de cada uma. Falta também validar microfone/consentimento em aparelho e navegador suportados.
9. **Homologação:** não há projeto Supabase de homologação confirmado; descrever esse limite na devolutiva.

## Testes automatizados

A execução de CI `52532873602` terminou com sucesso. Os logs resumidos registram 257 testes unitários aprovados e 2 ignorados; E2E com 20 aprovados e 2 ignorados por serem específicos de projetos desktop/mobile. Os testes de banco/RLS e build também passaram. Isso demonstra a revisão publicada, não a ausência universal de defeitos em todos os dispositivos e dados de produção.

## Evidências de produção

- Aplicação: [https://grava-eu.vercel.app](https://grava-eu.vercel.app)
- Saúde: [https://grava-eu.vercel.app/api/health](https://grava-eu.vercel.app/api/health)
- Docs da API: [https://grava-eu.vercel.app/api/docs](https://grava-eu.vercel.app/api/docs)
- OpenAPI: [https://grava-eu.vercel.app/api/v1/openapi.json](https://grava-eu.vercel.app/api/v1/openapi.json)
- CI: [execução 52532873602](https://github.com/emeduar/grava-eu/actions/runs/52532873602)
- Backup cifrado: [execução 52529448434](https://github.com/emeduar/grava-eu/actions/runs/52529448434)

