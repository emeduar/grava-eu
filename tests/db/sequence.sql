-- Número sequencial das gravações por pessoa. Executa numa transação e desfaz no final.

begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('cccccccc-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'seq1@teste.local', '{"full_name":"Seq Um"}', now(), now()),
  ('dddddddd-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'seq2@teste.local', '{"full_name":"Seq Dois"}', now(), now());

do $$
declare
  o1 uuid; o2 uuid; t1 text; t2 text; t3 text; n3 int;
begin
  select default_organization_id into o1 from public.profiles where id = 'cccccccc-0000-0000-0000-00000000000c';
  select default_organization_id into o2 from public.profiles where id = 'dddddddd-0000-0000-0000-00000000000d';
  insert into public.meetings (organization_id, owner_id, title, source)
    values (o1, 'cccccccc-0000-0000-0000-00000000000c', '13/12/2026 19h02', 'recording') returning title into t1;
  insert into public.meetings (organization_id, owner_id, title, source)
    values (o1, 'cccccccc-0000-0000-0000-00000000000c', '13/12/2026 19h10', 'recording') returning title into t2;
  insert into public.meetings (organization_id, owner_id, title, source)
    values (o2, 'dddddddd-0000-0000-0000-00000000000d', 'Reunião com cliente', 'recording') returning title, sequence_number into t3, n3;
  if t1 <> '13/12/2026 19h02 - #1' or t2 <> '13/12/2026 19h10 - #2' then
    raise exception 'numeração errada: % / %', t1, t2;
  end if;
  if t3 <> 'Reunião com cliente' or n3 <> 1 then
    raise exception 'título escolhido foi alterado ou numeração não é por pessoa: % %', t3, n3;
  end if;
  raise notice 'OK: gravações numeradas por pessoa';
end $$;

rollback;
