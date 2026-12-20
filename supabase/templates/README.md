# E-mails de acesso do Grava Eu

Modelos em português, com a marca e o slogan do Grava Eu, para o Supabase Auth.
Localmente o `supabase/config.jsonc` já usa estes arquivos. Em produção, eles são
colados no painel: passo a passo em [docs/EMAILS.md](../../docs/EMAILS.md).

| Arquivo | Quando é enviado | Assunto |
| --- | --- | --- |
| `confirmation.html` | Ao criar conta | Confirme seu e-mail no Grava Eu |
| `recovery.html` | Esqueci a senha / Trocar senha | Redefina sua senha do Grava Eu |
| `magic_link.html` | Entrar com link, sem senha | Seu link de acesso ao Grava Eu |
| `email_change.html` | Troca do e-mail da conta | Confirme seu novo e-mail no Grava Eu |
| `invite.html` | Convite feito pelo painel | Você foi convidado para o Grava Eu |

Observações:
- O HTML usa só tabelas e estilos inline, para aparecer igual no Gmail, Outlook e celular.
- O logo vem de `https://grava-eu.vercel.app/icons/icon-192.png`. Se o endereço do site mudar, troque nos 5 arquivos.
- Projetos Supabase gratuitos criados depois de 3/6/2026 só aceitam modelos próprios com SMTP próprio configurado.
