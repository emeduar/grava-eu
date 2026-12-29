# Segurança e privacidade — estado verificado

Este documento separa controles implementados de provas ainda necessárias. Atualizado em 29/12/2026 após a publicação do merge `1dcbc711df00c66b054cbeba54b881694704d9a7`.

## Controles implementados

- RLS nas tabelas e testes automatizados de isolamento entre usuários e organizações.
- Sessões Supabase SSR com cookies `httpOnly`, validação de JWT e redirecionamento de login validado.
- Segredos de servidor fora do navegador e arquivos `.env*` fora do Git.
- Storage privado, URLs temporárias para áudio e validação de cota/tamanho no servidor.
- Consentimento antes da gravação, com texto/versão e registro associados.
- Política de senha reforçada para mínimo de 12 caracteres e exigência da senha atual para troca; limites de tentativas de autenticação configurados.
- Exportação e solicitação de exclusão de conta disponíveis no código.
- `/.well-known/security.txt` publicado, apontando para o canal de avisos de segurança do GitHub.
- Proteção de `main` exige CI aprovado e bloqueia force push e exclusão.
- Em produção, `/api/health` respondeu HTTP 200 na verificação de 29/12/2026.

## Limitações e verificações abertas

- A CSP passa de **Report-Only** para enforcement nesta revisão, com `object-src 'none'` e bloqueio de framing. O PR inclui CI de build e E2E; confirmar o cabeçalho e os fluxos na prévia antes de publicar.
- O teste do CI comprova o código na revisão, não o fluxo completo com duas contas reais, consentimento em dispositivo real, microfone, recuperação de conta ou restauração de backup.
- A rotina de retenção da versão Trigger.dev `20261229.1` foi executada com sucesso após corrigir a chave Supabase no ambiente de produção; o job informou zero itens vencidos a purgar.
- O teste de restauração integral de banco e Storage está pendente.
- Não foi comprovado se a proteção contra senhas comprometidas está habilitada no plano/configuração Supabase atual. A validação local de formato/senhas comuns não substitui essa proteção.
- Não há ambiente Supabase de homologação isolado confirmado.
- O nome/contato do controlador e encarregado (DPO), os termos/política com revisão jurídica e os valores finais de custo/limite precisam ser definidos pelo responsável. Não preencher com dados fictícios.
- O antigo backup bruto teve janela de exposição num repositório público. O artefato não aparece mais na listagem atual, mas não há prova de que ninguém o baixou. A avaliação do incidente e eventual resposta de privacidade não estão encerradas.

## Tratamento de dados e terceiros

A produção usa Supabase em São Paulo (`sa-east-1`). O processamento de transcrição/IA pode transferir conteúdo a provedores fora do Brasil; a política de privacidade deve identificar os fornecedores efetivamente habilitados, finalidade, retenção e bases aplicáveis. Verifique essas configurações antes de declarar conformidade.

## Incidente de backup exposto

1. Preservar os registros do workflow antigo e restringir acesso aos logs conforme necessário.
2. Verificar junto ao GitHub os registros de download disponíveis, sem inferir ausência de download pela ausência atual do artefato.
3. Avaliar conteúdo/dados pessoais e impacto com o responsável por privacidade/jurídico.
4. Registrar decisão, fundamento, responsável e data sobre comunicação a titulares/autoridade, se aplicável.
5. Manter apenas backups cifrados e ensaiar restauração completa.
