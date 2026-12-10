-- Conferência automática das agendas (Ricardo, 10/12/2026, opção "B"): todo
-- dia a página de agendamento do Google de cada closer é aberta e comparada
-- com os horários que a Central oferece. Diferença vira tarefa no Asana e
-- aparece em Agendas. Quem abre as páginas é uma tarefa agendada do GitHub
-- (.github/workflows/conferir-agendas.yml), que fala com /api/cron/paginas.

-- 1. Link da página de agendamento de cada closer.
alter table public.agenda_closer add column pagina_agendamento text
  check (pagina_agendamento is null
    or pagina_agendamento ~ '^https://(calendar\.google\.com/calendar/(u/[0-9]+/)?appointments/schedules/[A-Za-z0-9_-]+|calendar\.app\.google/[A-Za-z0-9_-]+)/?$');

-- O closer cadastra o da própria agenda; o admin, o de qualquer closer.
create function public.salvar_pagina_agendamento(p_closer uuid, p_link text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin', 'closer']);
  v_link text := nullif(trim(coalesce(p_link, '')), '');
begin
  if p_closer <> v_eu and not public.eh_admin() then raise exception 'SEM_PERMISSAO'; end if;
  if not public._eh_closer(p_closer) then raise exception 'CLOSER_INVALIDA'; end if;
  insert into public.agenda_closer (perfil_id, pagina_agendamento)
  values (p_closer, v_link)
  on conflict (perfil_id) do update set pagina_agendamento = excluded.pagina_agendamento, atualizado_em = now();
  -- Link novo: a conferência anterior não vale mais.
  delete from public.conferencias_agenda where closer_id = p_closer;
end $$;

-- 2. Resultado da última conferência de cada closer.
create table public.conferencias_agenda (
  closer_id uuid primary key references public.perfis (id) on delete cascade,
  conferido_em timestamptz not null default now(),
  de date not null,
  ate date not null,
  horarios_pagina int not null default 0,
  duracao_pagina int,
  diferencas jsonb not null default '[]',
  erro text
);
alter table public.conferencias_agenda enable row level security;
revoke all on public.conferencias_agenda from anon, authenticated;
grant select on public.conferencias_agenda to authenticated;
create policy conferencias_agenda_ver on public.conferencias_agenda for select to authenticated
  using (public.eh_admin() or closer_id = public.meu_perfil_id());

revoke execute on function public.salvar_pagina_agendamento(uuid, text) from public, anon;
grant execute on function public.salvar_pagina_agendamento(uuid, text) to authenticated;

-- 3. A grade da Central para comparar: os mesmos horários e situações que a
-- SDR vê em horarios(), sem as reservas (reserva é coisa só da Central).
-- Só o servidor (chave de serviço) chama.
create function public.grade_para_conferencia(p_de date, p_ate date)
returns table (closer_id uuid, inicio timestamptz, situacao text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.closer_id, s.inicio,
    case when x.sit = 'reservado' then 'livre' else x.sit end
  from public._slots(p_de, p_ate) s
  cross join lateral (select public._situacao(s.closer_id, s.inicio, s.duracao_min, s.intervalo_min, null, null) as sit) x
  order by s.inicio, s.closer_id;
$$;
revoke execute on function public.grade_para_conferencia(date, date) from public, anon, authenticated;
grant execute on function public.grade_para_conferencia(date, date) to service_role;
