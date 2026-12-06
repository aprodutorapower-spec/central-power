-- Parcerias, etapa C (06/12/2026): agenda das closers sem Google.
-- "Meus horários" (faixas por dia da semana), duração e intervalo por closer,
-- bloqueio pontual, ausência, reserva de horário pela SDR, remanejar e admin
-- que também atende calls (o Haron como closer coringa).
--
-- Um ponto de verdade para "esse horário pode ser marcado": _slots (a grade
-- que sai das faixas) + _situacao (passou, ausente, ocupado, reservado).
-- A tela, o servidor e as funções de gravação usam os dois.
--
-- Números de negócio repetidos em lib/agenda.ts (mudar nos dois): call de 45
-- minutos + 15 de intervalo por padrão, até 12 faixas por dia, de 5 em 5
-- minutos, sem faixas vale seg a sex das 9h às 19h, reservas de 15/30/60/120
-- minutos e no máximo 3 ativas por SDR.

-- 1. Admin que atende calls (só o admin liga, porque só o admin altera perfis).
alter table public.perfis add column atende_calls boolean not null default false;

create function public._eh_closer(p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.perfis
    where id = p_id and ativo and (papel = 'closer' or (papel = 'admin' and atende_calls)));
$$;
revoke execute on function public._eh_closer(uuid) from public, anon, authenticated;

-- A lista da equipe passa a trazer o admin que atende calls como closer.
create or replace function public.equipe_vendas()
returns table (id uuid, nome text, papel text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nome, case when p.papel = 'admin' then 'closer' else p.papel end
  from public.perfis p
  where p.ativo
    and (p.papel in ('sdr', 'closer') or (p.papel = 'admin' and p.atende_calls))
    and public.meu_papel() in ('admin', 'sdr', 'closer')
  order by p.nome;
$$;

-- 2. Configuração da closer, faixas, bloqueios, ausências e reservas.
create table public.agenda_closer (
  perfil_id uuid primary key references public.perfis (id) on delete cascade,
  duracao_min int not null default 45 check (duracao_min between 15 and 180 and duracao_min % 5 = 0),
  intervalo_min int not null default 15 check (intervalo_min between 0 and 60 and intervalo_min % 5 = 0),
  atualizado_em timestamptz not null default now()
);

create table public.faixas_horario (
  id uuid primary key default gen_random_uuid(),
  closer_id uuid not null references public.perfis (id) on delete cascade,
  dia_semana smallint not null check (dia_semana between 0 and 6),
  inicio time not null,
  fim time not null,
  check (fim > inicio),
  check (extract(minute from inicio)::int % 5 = 0 and extract(minute from fim)::int % 5 = 0)
);
create index faixas_horario_closer_idx on public.faixas_horario (closer_id, dia_semana);

create table public.bloqueios (
  id uuid primary key default gen_random_uuid(),
  closer_id uuid not null references public.perfis (id) on delete cascade,
  inicio timestamptz not null,
  fim timestamptz not null,
  motivo text not null default '' check (char_length(motivo) <= 200),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  check (fim > inicio)
);
create index bloqueios_closer_idx on public.bloqueios (closer_id, inicio);

create table public.ausencias (
  id uuid primary key default gen_random_uuid(),
  closer_id uuid not null references public.perfis (id) on delete cascade,
  de timestamptz not null,
  ate timestamptz not null,
  motivo text not null default '' check (char_length(motivo) <= 200),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  check (ate > de)
);
create index ausencias_closer_idx on public.ausencias (closer_id, de);

create table public.reservas (
  id uuid primary key default gen_random_uuid(),
  sdr_id uuid not null references public.perfis (id) on delete cascade,
  closer_id uuid not null references public.perfis (id) on delete cascade,
  inicio timestamptz not null,
  expira_em timestamptz not null,
  nome text not null default '' check (char_length(nome) <= 120),
  whatsapp text not null default '' check (char_length(whatsapp) <= 30),
  status text not null default 'ativa' check (status in ('ativa', 'confirmada', 'solta', 'expirada')),
  criado_em timestamptz not null default now()
);
-- Um horário só tem uma reserva ativa.
create unique index reservas_uma_ativa on public.reservas (closer_id, inicio) where status = 'ativa';
create index reservas_sdr_idx on public.reservas (sdr_id, status);

alter table public.agenda_closer enable row level security;
alter table public.faixas_horario enable row level security;
alter table public.bloqueios enable row level security;
alter table public.ausencias enable row level security;
alter table public.reservas enable row level security;
revoke all on public.agenda_closer, public.faixas_horario, public.bloqueios,
  public.ausencias, public.reservas from anon;

-- Leitura: a própria closer e o admin. A SDR vê a agenda pela função horarios(),
-- que mostra só livre/ocupado. Gravação só pelas funções abaixo.
create policy agenda_closer_ver on public.agenda_closer for select to authenticated
  using (public.eh_admin() or perfil_id = public.meu_perfil_id());
create policy faixas_ver on public.faixas_horario for select to authenticated
  using (public.eh_admin() or closer_id = public.meu_perfil_id());
create policy bloqueios_ver on public.bloqueios for select to authenticated
  using (public.eh_admin() or closer_id = public.meu_perfil_id());
create policy ausencias_ver on public.ausencias for select to authenticated
  using (public.eh_admin() or closer_id = public.meu_perfil_id());
-- Reserva: a SDR dona e o admin (closer nunca vê reservas).
create policy reservas_ver on public.reservas for select to authenticated
  using (public.eh_admin() or (sdr_id = public.meu_perfil_id() and public.meu_papel() = 'sdr'));

-- 3. A grade: horários que saem das faixas de cada closer num período.
-- Sem faixa salva, vale seg a sex das 9h às 19h. Os horários começam no
-- início da faixa, andam de (duração + intervalo) e só entram se a call cabe.
create function public._slots(p_de date, p_ate date)
returns table (closer_id uuid, inicio timestamptz, duracao_min int, intervalo_min int)
language sql
stable
security definer
set search_path = ''
as $$
  with closers as (
    select p.id, coalesce(a.duracao_min, 45) as dur, coalesce(a.intervalo_min, 15) as intv
    from public.perfis p
    left join public.agenda_closer a on a.perfil_id = p.id
    where p.ativo and (p.papel = 'closer' or (p.papel = 'admin' and p.atende_calls))
  ), dias as (
    select d::date as dia from generate_series(p_de, p_ate, interval '1 day') d
  ), faixas as (
    select c.id, d.dia, f.inicio, f.fim
    from closers c cross join dias d
    join public.faixas_horario f on f.closer_id = c.id and f.dia_semana = extract(dow from d.dia)
    union all
    select c.id, d.dia, time '09:00', time '19:00'
    from closers c cross join dias d
    where extract(dow from d.dia) between 1 and 5
      and not exists (select 1 from public.faixas_horario f where f.closer_id = c.id)
  )
  select f.id,
    ((f.dia + f.inicio) + make_interval(mins => n * (c.dur + c.intv))) at time zone 'America/Sao_Paulo',
    c.dur, c.intv
  from faixas f
  join closers c on c.id = f.id
  cross join lateral generate_series(0, 300) n
  where extract(epoch from f.inicio) / 60 + n * (c.dur + c.intv) + c.dur <= extract(epoch from f.fim) / 60;
$$;
revoke execute on function public._slots(date, date) from public, anon, authenticated;

-- Situação de um horário da closer. Reserva de p_sdr não conta contra ela;
-- p_ignorar é o lead que está sendo remarcado (não ocupa o próprio horário).
create function public._situacao(
  p_closer uuid, p_inicio timestamptz, p_dur int, p_intv int, p_sdr uuid, p_ignorar uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.ausencias a
                 where a.closer_id = p_closer and a.de < p_inicio + make_interval(mins => p_dur)
                   and a.ate > p_inicio) then 'ausente'
    when p_inicio < now() + interval '120 minutes' then 'passou'
    when exists (select 1 from public.leads l
                 where l.closer_id = p_closer and l.status = 'agendado'
                   and l.id is distinct from p_ignorar
                   and l.inicio > p_inicio - make_interval(mins => p_dur + p_intv)
                   and l.inicio < p_inicio + make_interval(mins => p_dur + p_intv)) then 'ocupado'
    when exists (select 1 from public.bloqueios b
                 where b.closer_id = p_closer and b.inicio < p_inicio + make_interval(mins => p_dur)
                   and b.fim > p_inicio) then 'ocupado'
    when exists (select 1 from public.reservas r
                 where r.closer_id = p_closer and r.inicio = p_inicio and r.status = 'ativa'
                   and r.expira_em > now() and r.sdr_id is distinct from p_sdr) then 'reservado'
    else 'livre'
  end;
$$;
revoke execute on function public._situacao(uuid, timestamptz, int, int, uuid, uuid)
  from public, anon, authenticated;

-- Agenda para a tela: horários de todas as closers num período (até 15 dias).
-- SDR e admin veem reservas (a SDR vê o nome de quem reservou; os dados do lead
-- só da própria). Para a closer, reserva não aparece (o horário fica livre).
create function public.horarios(p_de date, p_ate date)
returns table (closer_id uuid, inicio timestamptz, situacao text,
  reserva_id uuid, reservado_por text, minha boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin', 'sdr', 'closer']);
  v_papel text := public.meu_papel();
begin
  if p_ate < p_de or p_ate - p_de > 14 then raise exception 'PERIODO'; end if;
  return query
  select s.closer_id, s.inicio,
    case when v_papel = 'closer' and sit = 'reservado' then 'livre' else sit end,
    case when r.sdr_id = v_eu or v_papel = 'admin' then r.id end,
    case when v_papel <> 'closer' then rp.nome end,
    coalesce(r.sdr_id = v_eu, false)
  from public._slots(p_de, p_ate) s
  cross join lateral (select public._situacao(s.closer_id, s.inicio, s.duracao_min, s.intervalo_min,
    case when v_papel = 'sdr' then v_eu end, null) as sit) x
  left join public.reservas r on r.closer_id = s.closer_id and r.inicio = s.inicio
    and r.status = 'ativa' and r.expira_em > now()
  left join public.perfis rp on rp.id = r.sdr_id
  where v_papel <> 'closer' or s.closer_id = v_eu or public.eh_admin()
  order by s.inicio, s.closer_id;
end $$;
revoke execute on function public.horarios(date, date) from public, anon;
grant execute on function public.horarios(date, date) to authenticated;

-- 4. Trava do agendamento: agora confere a grade, a ausência, o bloqueio e a reserva.
create or replace function public._conferir_horario(p_eu uuid, p_closer uuid, p_inicio timestamptz, p_lead uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dur int; v_intv int; v_sit text;
  v_dia date := (p_inicio at time zone 'America/Sao_Paulo')::date;
begin
  if not public._eh_closer(p_closer) then raise exception 'CLOSER_INVALIDA'; end if;
  if p_inicio < now() + interval '120 minutes' then raise exception 'ANTECEDENCIA'; end if;
  if (select count(*) from public.lead_eventos
      where quem = p_eu and tipo in ('agendou', 'remarcou') and criado_em > now() - interval '1 hour') >= 30 then
    raise exception 'LIMITE_HORA';
  end if;
  select s.duracao_min, s.intervalo_min into v_dur, v_intv
  from public._slots(v_dia, v_dia) s where s.closer_id = p_closer and s.inicio = p_inicio;
  if v_dur is null then raise exception 'HORARIO_FORA'; end if;
  v_sit := public._situacao(p_closer, p_inicio, v_dur, v_intv, p_eu, p_lead);
  if v_sit = 'ausente' then raise exception 'CLOSER_AUSENTE'; end if;
  if v_sit = 'ocupado' then raise exception 'HORARIO_OCUPADO'; end if;
  if v_sit = 'reservado' then raise exception 'HORARIO_RESERVADO'; end if;
end $$;

-- Quando a dona agenda no horário que reservou, a reserva vira "confirmada".
create function public._confirmar_reserva()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'agendado' and new.closer_id is not null and new.inicio is not null then
    update public.reservas set status = 'confirmada'
    where closer_id = new.closer_id and inicio = new.inicio and status = 'ativa' and sdr_id = new.sdr_id;
  end if;
  return new;
end $$;
revoke execute on function public._confirmar_reserva() from public, anon, authenticated;
create trigger leads_confirmar_reserva after insert or update of closer_id, inicio, status on public.leads
  for each row execute function public._confirmar_reserva();

-- 5. Meus horários: a semana inteira de uma vez. Faixas que se encostam ou se
-- sobrepõem são juntadas; no máximo 12 por dia.
create function public.salvar_horarios(p_closer uuid, p_faixas jsonb, p_duracao int, p_intervalo int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin', 'closer']);
begin
  if p_closer <> v_eu and not public.eh_admin() then raise exception 'SEM_PERMISSAO'; end if;
  if not public._eh_closer(p_closer) then raise exception 'CLOSER_INVALIDA'; end if;

  insert into public.agenda_closer (perfil_id, duracao_min, intervalo_min)
  values (p_closer, p_duracao, p_intervalo)
  on conflict (perfil_id) do update
    set duracao_min = excluded.duracao_min, intervalo_min = excluded.intervalo_min, atualizado_em = now();

  delete from public.faixas_horario where closer_id = p_closer;
  insert into public.faixas_horario (closer_id, dia_semana, inicio, fim)
  select p_closer, j.dia, make_time(lower(m) / 60, lower(m) % 60, 0), make_time(upper(m) / 60, upper(m) % 60, 0)
  from (
    select (f ->> 'dia')::smallint as dia,
      range_agg(int4range(
        extract(epoch from (f ->> 'inicio')::time)::int / 60,
        extract(epoch from (f ->> 'fim')::time)::int / 60)) as faixas
    from jsonb_array_elements(coalesce(p_faixas, '[]')) f
    where (f ->> 'fim')::time > (f ->> 'inicio')::time
    group by 1
  ) j
  cross join lateral unnest(j.faixas) m
  -- 24:00 não existe em "time": a faixa termina no máximo às 23:55.
  where upper(m) < 1440;

  if exists (select 1 from public.faixas_horario where closer_id = p_closer
             group by dia_semana having count(*) > 12) then
    raise exception 'FAIXAS_DEMAIS';
  end if;
end $$;

-- 6. Bloqueio pontual (na etapa D vira evento "Bloqueado" na agenda Google).
create function public.bloquear_horario(p_closer uuid, p_inicio timestamptz, p_fim timestamptz, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin', 'closer']);
  v_id uuid;
  v_dur int := coalesce((select duracao_min from public.agenda_closer where perfil_id = p_closer), 45);
begin
  if p_closer <> v_eu and not public.eh_admin() then raise exception 'SEM_PERMISSAO'; end if;
  if p_fim <= p_inicio then raise exception 'PERIODO'; end if;
  if exists (select 1 from public.leads l where l.closer_id = p_closer and l.status = 'agendado'
             and l.inicio < p_fim and l.inicio + make_interval(mins => v_dur) > p_inicio) then
    raise exception 'TEM_CALL';
  end if;
  insert into public.bloqueios (closer_id, inicio, fim, motivo, criado_por)
  values (p_closer, p_inicio, p_fim, left(coalesce(btrim(p_motivo), ''), 200), v_eu)
  returning id into v_id;
  return v_id;
end $$;

create function public.desbloquear_horario(p_bloqueio uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin', 'closer']);
begin
  delete from public.bloqueios where id = p_bloqueio and (closer_id = v_eu or public.eh_admin());
  if not found then raise exception 'BLOQUEIO'; end if;
end $$;

-- 7. Ausência (só o admin) e remanejar.
create function public.registrar_ausencia(p_closer uuid, p_de timestamptz, p_ate timestamptz, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_id uuid;
begin
  if not public._eh_closer(p_closer) then raise exception 'CLOSER_INVALIDA'; end if;
  if p_ate <= p_de then raise exception 'PERIODO'; end if;
  insert into public.ausencias (closer_id, de, ate, motivo, criado_por)
  values (p_closer, p_de, p_ate, left(coalesce(btrim(p_motivo), ''), 200), v_eu)
  returning id into v_id;
  return v_id;
end $$;

create function public.apagar_ausencia(p_ausencia uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._eu(array['admin']);
  delete from public.ausencias where id = p_ausencia;
  if not found then raise exception 'AUSENCIA'; end if;
end $$;

-- Cada call futura da closer ausente vai para outra closer presente com o mesmo
-- horário liberado e livre (menos calls no dia, depois ordem alfabética). A que
-- não couber volta para a SDR em "Calls para marcar" (status Remarcar).
create function public.remanejar_calls(p_closer uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_lead record;
  v_nova uuid;
  v_dia date;
  v_movidas int := 0;
  v_devolvidas int := 0;
begin
  for v_lead in
    select l.* from public.leads l
    where l.closer_id = p_closer and l.status = 'agendado' and l.inicio > now()
      and exists (select 1 from public.ausencias a where a.closer_id = p_closer
                  and a.de <= l.inicio and a.ate > l.inicio)
    order by l.inicio
    for update
  loop
    v_dia := (v_lead.inicio at time zone 'America/Sao_Paulo')::date;
    select s.closer_id into v_nova
    from public._slots(v_dia, v_dia) s
    join public.perfis p on p.id = s.closer_id
    where s.inicio = v_lead.inicio and s.closer_id <> p_closer
      and public._situacao(s.closer_id, s.inicio, s.duracao_min, s.intervalo_min, null, null) = 'livre'
    order by (select count(*) from public.leads o where o.closer_id = s.closer_id and o.status = 'agendado'
              and (o.inicio at time zone 'America/Sao_Paulo')::date = v_dia), p.nome
    limit 1;

    if v_nova is not null then
      update public.leads set closer_id = v_nova, atualizado_em = now() where id = v_lead.id;
      insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
      values (v_lead.id, v_eu, 'remanejou', 'agendado', 'agendado',
        jsonb_build_object('de_closer_id', p_closer, 'closer_id', v_nova, 'inicio', v_lead.inicio));
      v_movidas := v_movidas + 1;
    else
      update public.leads set status = 'remarcar', atualizado_em = now() where id = v_lead.id;
      insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
      values (v_lead.id, v_eu, 'devolvida', 'agendado', 'remarcar',
        jsonb_build_object('de_closer_id', p_closer, 'inicio', v_lead.inicio));
      v_devolvidas := v_devolvidas + 1;
    end if;
  end loop;
  return jsonb_build_object('movidas', v_movidas, 'devolvidas', v_devolvidas);
end $$;

-- 8. Reserva de horário pela SDR.
create function public.reservar_horario(
  p_closer uuid, p_inicio timestamptz, p_minutos int, p_nome text, p_whatsapp text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr']);
  v_id uuid;
begin
  if p_minutos not in (15, 30, 60, 120) then raise exception 'PERIODO'; end if;
  -- Reservas vencidas liberam o horário.
  update public.reservas set status = 'expirada' where status = 'ativa' and expira_em <= now();
  if (select count(*) from public.reservas where sdr_id = v_eu and status = 'ativa') >= 3 then
    raise exception 'LIMITE_RESERVAS';
  end if;
  perform public._conferir_horario(v_eu, p_closer, p_inicio, null);
  begin
    insert into public.reservas (sdr_id, closer_id, inicio, expira_em, nome, whatsapp)
    values (v_eu, p_closer, p_inicio, now() + make_interval(mins => p_minutos),
      left(coalesce(btrim(p_nome), ''), 120), left(coalesce(btrim(p_whatsapp), ''), 30))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'HORARIO_RESERVADO';
  end;
  return v_id;
end $$;

-- A dona solta a própria; o admin solta qualquer uma.
create function public.soltar_reserva(p_reserva uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin', 'sdr']);
begin
  update public.reservas set status = 'solta'
  where id = p_reserva and status = 'ativa' and (sdr_id = v_eu or public.eh_admin());
  if not found then raise exception 'RESERVA'; end if;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'salvar_horarios(uuid, jsonb, int, int)',
    'bloquear_horario(uuid, timestamptz, timestamptz, text)',
    'desbloquear_horario(uuid)',
    'registrar_ausencia(uuid, timestamptz, timestamptz, text)',
    'apagar_ausencia(uuid)',
    'remanejar_calls(uuid)',
    'reservar_horario(uuid, timestamptz, int, text, text)',
    'soltar_reserva(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- A consulta de horários ocupados da etapa B deu lugar à horarios().
drop function public.horarios_ocupados(date);
