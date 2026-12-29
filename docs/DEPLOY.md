# Publicação, ambientes e recuperação

## Estado observado em 29/12/2026

| Item | Estado verificado |
| --- | --- |
| Repositório | `emeduar/grava-eu`, público; branch padrão `main`. |
| Produção web | `https://grava-eu.vercel.app`, Vercel, região `gru1`. A rota `/api/health` respondeu HTTP 200 (`status: ok`) em 29/12/2026. |
| Supabase | Projeto `grava-eu`, região `sa-east-1`, estado `ACTIVE_HEALTHY`. Não foi encontrado projeto de homologação `grava-eu-homolog` na organização acessível; o ambiente de homologação separado não está comprovado. |
| CI de produção | Merge `1dcbc711df00c66b054cbeba54b881694704d9a7`, execução [52532873602](https://github.com/emeduar/grava-eu/actions/runs/52532873602): sucesso nos checks `Lint, tipos, testes e build` e `Banco (RLS) e testes ponta a ponta`. |
| Proteção de `main` | Ativada em 29/12/2026: os dois checks acima são obrigatórios, a branch deve estar atualizada, conversas precisam ser resolvidas, force push e exclusão estão bloqueados. Não exige revisão humana. |
| Migrations | Aplicação em produção registrada como bem-sucedida na execução 52529347689; inventário remoto conferido até `20261229000002`. |
| Worker | Trigger.dev versão `20261229.1` implantada. A rotina de retenção executou nessa versão em 29/12/2026: `purged: 0`, `files: 0`; execução concluída. |

## Backup e recuperação

- A execução [52529448434](https://github.com/emeduar/grava-eu/actions/runs/52529448434) terminou com sucesso em 29/12/2026 e publicou o artefato criptografado `grava-eu-backup-9` (18.260.913 bytes). A integridade do arquivo e a leitura do conteúdo cifrado foram conferidas.
- A primeira execução manual da retenção na versão `20261229.1` falhou com chave Supabase inválida. A chave de serviço canônica do projeto ativo foi atualizada no segredo do Trigger.dev; a repetição concluiu em 2,59 s com `purged: 0`, `files: 0`, `expiredAudio: 0`. A falha anterior foi preservada no histórico.
- A restauração completa de banco e Storage não foi executada neste fechamento. O backup cifrado foi validado sem restaurar dados; falta ensaio isolado autorizado e registrar data, duração, resultado e evidências.
- O artefato bruto de banco da execução antiga 50663408229 foi publicado quando o repositório era público. Hoje a API de artifacts não lista mais esse artefato; os dados disponíveis não permitem saber se houve download durante a janela de exposição. A análise de incidente e a decisão sobre medidas de privacidade/notificação permanecem abertas.
- As metas RPO/RTO e a retenção de arquivos são decisões de produto/infraestrutura e não devem ser tratadas como garantidas só porque o backup diário existe.

## Procedimento de implantação

1. Abrir um PR para `main`; não fazer push direto. A proteção exige os dois checks de CI e conversas resolvidas.
2. Aplicar migrations versionadas por workflow e conferir o resultado no Supabase de produção.
3. Acompanhar o deployment de produção na Vercel e consultar `/api/health`.
4. Para alteração de worker, acompanhar também a implantação e uma execução real do job no Trigger.dev.
5. Para backup, conferir execução, artefato cifrado, custódia da chave e, no ensaio mensal, restauração de banco **e** arquivos.
6. Registrar no documento de fechamento a data, os links das execuções e qualquer limitação observada.

## Homologação

O prompt mestre prevê três projetos Supabase, mas a verificação de contas feita em 29/12/2026 confirmou apenas o projeto ativo `grava-eu` de produção. Até que um projeto e deployment de homologação sejam identificados e testados, não afirmar que existe um ambiente de homologação isolado.
