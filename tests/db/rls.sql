-- Testes de isolamento (RLS) entre usuários e organizações.
-- Executa tudo numa transação e desfaz no final. Falha com exceção se algo vazar.
-- Uso: psql "$DB_URL" -v ON_ERROR_STOP=1 -f tests/db/rls.sql

begin;

-- Dois usuários independentes (o gatilho cria perfil + organização pessoal)
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ana@teste.local', '{"full_name":"Ana Souza"}', now(), now()),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bruno@teste.local', '{"full_name":"Bruno Lima"}', now(), now());

do $$
declare n int;
begin
  select count(*) into n from public.organizations where created_by in ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222') and is_personal;
  if n <> 2 then raise exception 'esperava 2 organizações pessoais, achei %', n; end if;
  select count(*) into n from public.subscriptions s join public.organizations o on o.id = s.organization_id
    where o.created_by in ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222') and s.plan_id = 'free';
  if n <> 2 then raise exception 'esperava 2 assinaturas gratuitas, achei %', n; end if;
  raise notice 'OK: cadastro cria perfil, organização pessoal e plano Gratuito';
end $$;

-- Dados do Bruno criados como serviço
insert into public.meetings (organization_id, owner_id, title)
select default_organization_id, id, 'Reunião secreta do Bruno' from public.profiles where id = '22222222-2222-2222-2222-222222222222';
insert into public.action_items (organization_id, created_by, title)
select default_organization_id, id, 'Tarefa do Bruno' from public.profiles where id = '22222222-2222-2222-2222-222222222222';

-- ---------------------------------------------------------------------------
-- Agora agimos como a Ana
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

do $$
declare n int; v_org uuid; v_other uuid;
begin
  select count(*) into n from public.profiles;
  if n <> 1 then raise exception 'Ana deveria ver só o próprio perfil, viu %', n; end if;

  select count(*) into n from public.organizations;
  if n <> 1 then raise exception 'Ana deveria ver só a própria organização, viu %', n; end if;

  select count(*) into n from public.meetings;
  if n <> 0 then raise exception 'Ana viu conversas de outra organização (%)', n; end if;

  select count(*) into n from public.action_items;
  if n <> 0 then raise exception 'Ana viu tarefas de outra organização (%)', n; end if;

  select count(*) into n from public.organization_members;
  if n <> 1 then raise exception 'Ana deveria ver só a própria associação, viu %', n; end if;

  select count(*) into n from public.audit_logs;
  if n <> 1 then raise exception 'Ana deveria ver só o próprio evento de cadastro, viu %', n; end if;

  raise notice 'OK: leitura isolada entre usuários e organizações';

  -- Ana cria conteúdo na própria organização
  select default_organization_id into v_org from public.profiles where id = '11111111-1111-1111-1111-111111111111';
  insert into public.meetings (organization_id, owner_id, title) values (v_org, '11111111-1111-1111-1111-111111111111', 'Reunião da Ana');
  insert into public.action_items (organization_id, created_by, title) values (v_org, '11111111-1111-1111-1111-111111111111', 'Tarefa da Ana');
  begin
    delete from public.meetings where owner_id = '11111111-1111-1111-1111-111111111111';
    raise exception 'FALHA: exclusão física direta de conversa passou';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.meetings;
  if n <> 1 then raise exception 'Ana deveria ver a própria conversa'; end if;

  -- Ana tenta gravar na organização do Bruno
  select o.id into v_other from public.organizations o where o.created_by = '22222222-2222-2222-2222-222222222222';
  if v_other is not null then raise exception 'Ana não deveria nem enxergar a organização do Bruno'; end if;
  begin
    insert into public.meetings (organization_id, owner_id, title)
    select default_organization_id, '11111111-1111-1111-1111-111111111111', 'invasão'
    from (select '00000000-0000-0000-0000-000000000000'::uuid as default_organization_id) x;
    raise exception 'FALHA: inserção em organização alheia passou';
  exception when insufficient_privilege or foreign_key_violation then
    null;
  end;

  -- Ana tenta se passar por outro dono
  begin
    insert into public.meetings (organization_id, owner_id, title) values (v_org, '22222222-2222-2222-2222-222222222222', 'falsificada');
    raise exception 'FALHA: Ana criou conversa em nome do Bruno';
  exception when insufficient_privilege then null;
  end;

  -- Ana tenta se promover a superadministradora
  update public.profiles set is_platform_admin = true where id = '11111111-1111-1111-1111-111111111111';
  if (select is_platform_admin from public.profiles where id = '11111111-1111-1111-1111-111111111111') then
    raise exception 'FALHA: Ana se promoveu a superadministradora';
  end if;

  -- Ana tenta alterar perfil do Bruno (não deve afetar nenhuma linha)
  update public.profiles set full_name = 'hackeado' where id = '22222222-2222-2222-2222-222222222222';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: Ana alterou o perfil do Bruno'; end if;

  -- Ana não pode gravar diretamente em auditoria nem em consumo
  begin
    insert into public.audit_logs (user_id, action) values ('11111111-1111-1111-1111-111111111111', 'fake');
    raise exception 'FALHA: escrita direta em audit_logs passou';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.usage_metrics (organization_id, period_start) values (v_org, current_date);
    raise exception 'FALHA: escrita direta em usage_metrics passou';
  exception when insufficient_privilege then null;
  end;

  -- Registro de evento conhecido funciona; nome inventado é rejeitado
  perform public.log_event('onboarding.completed', v_org);
  begin
    perform public.log_event('test.event', v_org);
    raise exception 'FALHA: ação de auditoria inventada passou';
  exception when invalid_parameter_value then null;
  end;

  raise notice 'OK: escrita isolada, sem escalonamento de privilégio';
end $$;

-- ---------------------------------------------------------------------------
-- Visitante anônimo não lê nada além do catálogo de planos
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.plans;
  if n < 1 then raise exception 'anon deveria ler o catálogo de planos'; end if;
  begin
    perform 1 from public.profiles limit 1;
    raise exception 'FALHA: anon leu perfis';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.meetings limit 1;
    raise exception 'FALHA: anon leu conversas';
  exception when insufficient_privilege then null;
  end;
  raise notice 'OK: anônimo sem acesso a dados';
end $$;

reset role;
rollback;
