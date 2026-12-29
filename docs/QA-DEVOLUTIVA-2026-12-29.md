# Fechamento de QA e devolutiva — 29/12/2026

Este registro aponta o que foi corrigido e a prova disponível. Ele não marca como concluído o que exige teste humano, dado do controlador ou decisão formal.

## Correções técnicas e um defeito em validação

| Apontamento | Situação | Evidência |
| --- | --- | --- |
| Controles de concluir tarefa sem funcionar | Corrigido; botão chama a atualização de estado e oferece feedback. | PR #37 e CI `52532873602`. |
| Transcrição importada continuava em “Aguardando transcrição” | Corrigido o estado exibido após importação. | Testes unitários em `tests/unit/formats.test.ts`; CI `52532873602`. |
| Segmento de áudio de 5 s incluído incorretamente | Corrigido o limite por duração real. | Testes do fixture e E2E no CI `52532873602`. |
| Erros 404 em inglês e texto de etiquetas incorreto | Tela 404 está em português e o texto incorreto não aparece no código atual; revalidar os links públicos após a publicação da correção. | `app/not-found.tsx`; busca no app atual em 29/12. |
| Erros de autorização/RLS, autoassociação e eventos falsos | Endurecidos controles de banco e caminhos de API cobertos pela suíte. | Testes SQL em `tests/db/`; CI `52532873602`. |
| Open redirect | Validação de destino após autenticação corrigida. | Testes unitários de rota/autenticação; CI `52532873602`. |
| Troca de senha fraca | Regras e exigência de senha atual implementadas; limite de autenticação configurado. | Código em `app/(app)/profile` e validação da configuração de Auth; falta evidência de proteção externa contra senhas vazadas. |
| Backup sem cifra | O fluxo atual gerou backup cifrado e artefato `grava-eu-backup-9`. | [Execução 52529448434](https://github.com/emeduar/grava-eu/actions/runs/52529448434), 18.260.913 bytes. |
| Cota e expiração | Banco mantém áudio ao esgotar cota e tem teste SQL para retenção; a rotina diária agora executou. Falta comprovar aviso visível ao usuário antes/depois da expiração. | `tests/db/capture.sql`, `tests/db/retention.sql`; run Trigger `run_06hc6bekap096970rdh901ona2`. |
| Contato de segurança | `security.txt` publicado e acessível em produção. | GET em `https://grava-eu.vercel.app/.well-known/security.txt`: HTTP 200. |
| API/MCP e documentação | OpenAPI e `/api/docs` respondem em produção; CI inclui chamada REST e MCP autenticada em ambiente local. | GET `/api/docs` e `/api/v1/openapi.json`: HTTP 200; CI `52532873602`. |
| Exportação por link público | Causa identificada: módulo PDF externo falha ao carregar `fontkit` ESM antes da validação. Correção de empacotamento e E2E para PDF/DOCX/Markdown e links inválidos incluídos neste PR; CI passou, falta publicar e confirmar na produção. | Logs da Vercel de 29/12; PR #38; CI `52591054612`; `next.config.ts`, `lib/export/pdf.ts`, `tests/e2e/documents.spec.ts`. |
| Retenção na nova versão | Corrigida chave de serviço inválida no Trigger.dev; a execução manual de `housekeeping` da versão `20261229.1` concluiu e informou zero itens vencidos. | Run `run_06hc6bekap096970rdh901ona2`; duração 2,59 s; nenhum item removido. |
| Falha da fila mascarada | `sweep-processing-queue` agora lança erro quando o Supabase rejeita a consulta, evitando execução verde falsa. | `trigger/extract-audio.ts`; CI do PR #38. |
| CSP | O header passa para enforcement no PR; ainda falta confirmar o header e os fluxos na prévia, e depois na produção. | `next.config.ts`; CI do PR #38. |
| Produção e pipeline | Produção saudável e checks verdes. | `/api/health`: HTTP 200; CI `52532873602`. |
| `main` sem proteção | Corrigido em 29/12. | API GitHub confirma checks obrigatórios, conversas resolvidas e bloqueio de force push/exclusão. |

## Itens sem prova de encerramento

1. **Teste da dupla (Matheus):** o resultado não foi inventado. Executar com Matheus usando duas contas, registrar data/dispositivo, consentimento, ações de cada conta, tentativa de acesso cruzado, resultado e capturas estritamente necessárias. O CI não substitui esse teste.
2. **Seis justificativas de produto/infraestrutura:** a especificação oferece padrões recomendados, mas marca decisões como “a confirmar”. Para cada uma, o responsável precisa confirmar a razão real e a alternativa rejeitada. Não apresentar recomendação como decisão já aprovada.
3. **Restauração integral:** falta restaurar banco e objetos do Storage num ambiente isolado e medir RTO/RPO; Docker Desktop indisponível impediu o ensaio local.
4. **Retenção:** execução comprovada na versão Trigger.dev `20261229.1`; informou zero registros/arquivos vencidos. A falha anterior por chave inválida permanece registrada e a varredura agora falha de forma explícita em erro de banco.
5. **Incidente do backup antigo:** o artefato bruto não aparece mais na API, mas esteve publicado no repositório público. Falta verificar registros de download disponíveis e documentar avaliação de impacto/decisão de privacidade.
6. **Responsável legal e política:** faltam nome/contato corretos do controlador/encarregado e revisão jurídica dos termos/política.
7. **CSP:** enforcement foi incluído no PR #38; falta confirmar os fluxos na prévia e na produção.
8. **Conta e UX real:** exportação/exclusão existem no código, mas falta anexar evidência do fluxo real de cada uma. Falta validar microfone/consentimento em aparelho e navegador suportados e comprovar o aviso visível de expiração do áudio.
9. **Homologação:** não há projeto Supabase de homologação confirmado; descrever esse limite na devolutiva.

## Textos-base das seis justificativas

Os textos abaixo são uma proposta técnica apoiada na especificação v2.1 e no estado do app. Eles não provam a motivação pessoal do responsável; revisar/confirmar antes de entregar.

| Tema | Texto-base para a devolutiva | Confirmação necessária |
| --- | --- | --- |
| Ordem das telas e VoIP | “A experiência prioriza gravar ou importar uma conversa e depois revisar transcrição, ata e tarefas, porque esse é o fluxo central do produto. A gravação direta de VoIP ficou para uma fase posterior: no MVP, ligações podem ser importadas; integração direta depende de plataforma/provedor, permissões, aviso aos participantes e validação de custo.” | Confirmar se essa foi a razão adotada. |
| Supabase | “Escolhemos Supabase para reunir PostgreSQL, autenticação e Storage privado com RLS, reduzindo serviços próprios para operar e mantendo isolamento por usuário/organização. A região de produção é São Paulo.” | Confirmar que integração e isolamento foram os motivos decisivos. |
| Versão/frequência de backup | “Para o MVP, foi adotado backup diário cifrado, com referência de RPO de até 24 h e RTO de até 4 h; a restauração de banco e arquivos deve ser ensaiada mensalmente. PITR é uma etapa antes do lançamento comercial.” | Confirmar metas, plano Supabase e se a frequência diária atende ao risco/custo. |
| IA e revisão humana | “A IA prepara transcrição/ata/resumo como apoio; a pessoa responsável confere, corrige e aprova antes de tratar o conteúdo como registro final. Isso limita o impacto de erro de transcrição ou inferência.” | Confirmar que aprovação humana é a regra do produto. |
| Serviços, API e MCP | “Usamos APIs e MCP com autenticação e escopos para permitir integrações sem entregar acesso direto ao banco; cada chamada deve permanecer sob as permissões do usuário e ser auditável.” | Confirmar que interoperabilidade e controle de acesso foram a motivação. |
| Teto de gasto e regras da casa | “Os limites de minutos/armazenamento são cotas de produto, não um teto financeiro. O app não deve perder o áudio quando acabar a cota; deve aguardar autorização/renovação para processar.” | Falta informar teto mensal em R$ e regra de bloqueio/aviso. Não há valor confirmado no material. |

## Roteiro de execução com Matheus

1. Marcar data, hora, aparelho, navegador e versão/build do app.
2. Usar gravação de teste consentida (sem dados de cliente) e registrar que os participantes foram avisados/autorizados antes de iniciar.
3. Completar juntos o fluxo combinado: iniciar/gravar, encerrar, confirmar envio, acompanhar processamento, revisar transcrição/ata e conferir exportação.
4. Repetir o caso de voz/microfone nos dispositivos previstos; registrar permissões aceitas/negadas e o comportamento observado.
5. Anotar cada resultado como passou/falhou, com captura mínima sem dados pessoais e o identificador da execução.
6. Se houver duas contas no ensaio, confirmar que cada uma só enxerga os próprios registros, salvo compartilhamento explícito; revogar o link ao final.

Campos para o registro: `Data/hora: ____ · Matheus: ____ · Dispositivo/navegador: ____ · Build: ____ · Consentimento: ____ · Casos aprovados: ____ · Falhas: ____ · Evidências/links: ____`.

## Testes automatizados

A execução de CI `52532873602` terminou com sucesso. Os logs resumidos registram 257 testes unitários aprovados e 2 ignorados; E2E com 20 aprovados e 2 ignorados por serem específicos de projetos desktop/mobile. Os testes de banco/RLS e build também passaram. Isso demonstra a revisão publicada, não a ausência universal de defeitos em todos os dispositivos e dados de produção.

## Evidências de produção

- Aplicação: [https://grava-eu.vercel.app](https://grava-eu.vercel.app)
- Saúde: [https://grava-eu.vercel.app/api/health](https://grava-eu.vercel.app/api/health)
- Docs da API: [https://grava-eu.vercel.app/api/docs](https://grava-eu.vercel.app/api/docs)
- OpenAPI: [https://grava-eu.vercel.app/api/v1/openapi.json](https://grava-eu.vercel.app/api/v1/openapi.json)
- CI: [execução 52532873602](https://github.com/emeduar/grava-eu/actions/runs/52532873602)
- Backup cifrado: [execução 52529448434](https://github.com/emeduar/grava-eu/actions/runs/52529448434)

