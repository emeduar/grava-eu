-- Número sequencial das conversas de cada pessoa (1, 2, 3...), pedido do Emerson em 13/12/2026.
-- Gravações feitas no app recebem o título "13/12/2026 19h02 - #1".

alter table public.meetings add column if not exists sequence_number integer;

-- Numera as conversas que já existem, por pessoa, na ordem em que foram criadas.
with numbered as (
  select id, row_number() over (partition by owner_id order by created_at, id) as n
  from public.meetings
)
update public.meetings m set sequence_number = numbered.n
from numbered where numbered.id = m.id and m.sequence_number is null;

create unique index if not exists meetings_owner_sequence_idx on public.meetings (owner_id, sequence_number);

create or replace function private.assign_meeting_sequence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sequence_number is null then
    -- Uma numeração por vez para cada pessoa (evita números repetidos em gravações simultâneas).
    perform pg_advisory_xact_lock(hashtext('meeting_seq:' || new.owner_id::text));
    select coalesce(max(m.sequence_number), 0) + 1 into new.sequence_number
    from public.meetings m where m.owner_id = new.owner_id;
  end if;
  -- Título automático das gravações do app: "13/12/2026 19h02" vira "13/12/2026 19h02 - #1".
  if new.title ~ '^\d{2}/\d{2}/\d{4} \d{2}h\d{2}$' then
    new.title := new.title || ' - #' || new.sequence_number;
  end if;
  return new;
end;
$$;

drop trigger if exists meetings_assign_sequence on public.meetings;
create trigger meetings_assign_sequence
  before insert on public.meetings
  for each row execute function private.assign_meeting_sequence();

-- Títulos automáticos antigos ("Gravação de 13/12 às 19h15") ganham o novo formato.
update public.meetings
set title = to_char(created_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || ' '
  || substring(title from '(\d{2}h\d{2})$') || ' - #' || sequence_number
where title ~ '^Gravação de \d{2}/\d{2} às \d{2}h\d{2}$';
