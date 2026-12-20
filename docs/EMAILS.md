# E-mails de acesso (criar conta, senha, link) — como publicar

Os modelos ficam em `supabase/templates/`. Este guia coloca esses modelos no
projeto Supabase de produção (São Paulo, `ztrxruvxfxzrggvazycm`).

> Por que tem a Parte 1? Desde 3/6/2026, projetos gratuitos novos do Supabase
> não deixam trocar os modelos enquanto usam o envio padrão do Supabase.
> É preciso ligar um SMTP próprio primeiro. Fonte:
> https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier

## Parte 1 — Ligar um SMTP próprio (uma vez só)

Opção mais simples, sem domínio próprio: uma conta Gmail só do Grava Eu.

1. Crie (ou escolha) uma conta Gmail para o app, por exemplo `gravaeu.app@gmail.com`.
2. Nessa conta, ligue a **Verificação em duas etapas**: https://myaccount.google.com/security
3. Crie uma **Senha de app**: https://myaccount.google.com/apppasswords — nome "Supabase". Copie a senha de 16 letras.
4. Abra o Supabase → projeto Grava Eu → **Authentication** → **Emails** → aba **SMTP Settings**.
5. Ligue **Enable Custom SMTP** e preencha:
   - Sender email: o Gmail do passo 1
   - Sender name: `Grava Eu`
   - Host: `smtp.gmail.com`
   - Port: `465`
   - Username: o Gmail do passo 1
   - Password: a senha de app do passo 3
6. Clique em **Save changes**.

Limite do Gmail: cerca de 500 e-mails por dia. Quando o Grava Eu tiver domínio
próprio, troque por Resend ou Brevo (mesma tela, outros dados).

## Parte 2 — Colar os modelos

Faça para cada linha da tabela:

| Aba no Supabase | Assunto (Subject) | Arquivo |
| --- | --- | --- |
| Confirm sign up | Confirme seu e-mail no Grava Eu | `confirmation.html` |
| Reset password | Redefina sua senha do Grava Eu | `recovery.html` |
| Magic link | Seu link de acesso ao Grava Eu | `magic_link.html` |
| Change email address | Confirme seu novo e-mail no Grava Eu | `email_change.html` |
| Invite user | Você foi convidado para o Grava Eu | `invite.html` |

1. Supabase → **Authentication** → **Emails** → aba **Templates**.
2. Clique na aba do modelo (ex.: **Confirm sign up**).
3. Apague o texto do **Subject** e cole o assunto da tabela.
4. No GitHub, abra o arquivo, clique em **Raw**, selecione tudo (Ctrl+A) e copie (Ctrl+C).
5. No Supabase, clique no campo **Message body (Source)**, apague tudo (Ctrl+A, Delete) e cole (Ctrl+V).
6. Clique em **Save changes**.

## Parte 3 — Testar

1. Abra o Grava Eu numa janela anônima e crie uma conta com outro e-mail seu.
2. O e-mail deve chegar em português, com o logo laranja e o botão "Confirmar meu e-mail".
3. Clique no botão: o app deve abrir já logado.
4. Se cair no spam, marque "Não é spam" uma vez.
