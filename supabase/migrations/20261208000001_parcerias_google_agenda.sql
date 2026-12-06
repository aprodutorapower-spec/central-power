-- Parcerias, etapa D (06/12/2026): Google Agenda das closers.
-- Cada closer liga a própria conta Google (só o escopo calendar.events). O
-- servidor lê a agenda dela a cada 15 minutos (e quando alguém abre a agenda),
-- guarda os eventos aqui e cria, move e apaga os eventos das calls.
--
-- Na agenda do Google:
--   evento "LIVRE"                 abre horário extra naquele dia;
--   evento "Bloqueado[: motivo]"   tira horário (vira linha em bloqueios);
--   outro evento ocupado           compromisso: o horário fica ocupado;
--   "# " no começo do título da call = não compareceu; mudar o horário = remarcou;
--   sem código, 2 horas depois do fim a call vira Realizada.
-- Regras de leitura em lib/google-regras.ts (testadas).

-- 1. Conexão. O token fica cifrado (GOOGLE_SEGREDO) e só o servidor lê.
create table public.google_conexoes (
  perfil_id uuid primary key references public.perfis (id) on delete cascade,
  refresh_cifrado text not null,
  conectado_em timestamptz not null default now(),
  lido_em timestamptz,
  erro text,
  reconectar boolean not null default false
);
alter table public.google_conexoes enable row level security;
revoke all on public.google_conexoes from anon, authenticated;

-- Situação da conexão, sem token: a closer vê a dela; SDR e admin, a de todas
-- (a SDR só para saber há quanto tempo a agenda foi lida).
create function public.situacao_google()
returns table (perfil_id uuid, lido_em timestamptz, erro text, reconectar boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.perfil_id, g.lido_em, g.erro, g.reconectar
  from public.google_conexoes g
  where public.meu_papel() in ('admin', 'sdr') or g.perfil_id = public.meu_perfil_id();
$$;
revoke execute on function public.situacao_google() from public, anon;
grant execute on function public.situacao_google() to authenticated;

-- 2. Eventos lidos da agenda de cada closer. O título só a própria closer e o
-- admin leem; a SDR vê o horário como ocupado pela função horarios().
create table public.eventos_google (
  closer_id uuid not null references public.perfis (id) on delete cascade,
  evento_id text not null,
  inicio timestamptz not null,
  fim timestamptz not null,
  titulo text not null default '',
  tipo text not null check (tipo in ('livre', 'compromisso', 'call')),
  lead_id uuid references public.leads (id) on delete set null,
  primary key (closer_id, evento_id),
  check (fim > inicio)
);
create index eventos_google_closer_idx on public.eventos_google (closer_id, inicio);
alter table public.eventos_google enable row level security;
revoke all on public.eventos_google from anon, authenticated;
grant select on public.eventos_google to authenticated;
create policy eventos_google_ver on public.eventos_google for select to authenticated
  using (public.eh_admin() or closer_id = public.meu_perfil_id());

-- 3. A call e o bloqueio guardam o evento do Google que os representa.
alter table public.leads
  add column google_evento_id text,
  add column google_closer_id uuid references public.perfis (id) on delete set null,
  add column meet_link text not null default '' check (char_length(meet_link) <= 300);
alter table public.bloqueios add column google_evento_id text;
create unique index bloqueios_google_idx on public.bloqueios (closer_id, google_evento_id)
  where google_evento_id is not null;

-- 4. A grade passa a incluir os horários abertos por evento LIVRE: começam no
-- início do evento, andam de (duração + intervalo) e só entram se a call cabe.
create or replace function public._slots(p_de date, p_ate date)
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
  ), livres as (
    select e.closer_id as id, e.inicio, e.fim
    from public.eventos_google e
    join closers c on c.id = e.closer_id
    where e.tipo = 'livre'
      and e.fim > (p_de::timestamp at time zone 'America/Sao_Paulo')
      and e.inicio < ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
  )
  select f.id,
    ((f.dia + f.inicio) + make_interval(mins => n * (c.dur + c.intv))) at time zone 'America/Sao_Paulo',
    c.dur, c.intv
  from faixas f
  join closers c on c.id = f.id
  cross join lateral generate_series(0, 300) n
  where extract(epoch from f.inicio) / 60 + n * (c.dur + c.intv) + c.dur <= extract(epoch from f.fim) / 60
  union
  select l.id, l.inicio + make_interval(mins => n * (c.dur + c.intv)), c.dur, c.intv
  from livres l
  join closers c on c.id = l.id
  cross join lateral generate_series(0, 300) n
  where l.inicio + make_interval(mins => n * (c.dur + c.intv) + c.dur) <= l.fim
    and ((l.inicio + make_interval(mins => n * (c.dur + c.intv))) at time zone 'America/Sao_Paulo')::date
        between p_de and p_ate;
$$;

-- 5. Compromisso da agenda Google por cima do horário: ocupado.
create or replace function public._situacao(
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
    when exists (select 1 from public.eventos_google e
                 where e.closer_id = p_closer and e.tipo = 'compromisso'
                   and e.inicio < p_inicio + make_interval(mins => p_dur)
                   and e.fim > p_inicio) then 'ocupado'
    when exists (select 1 from public.reservas r
                 where r.closer_id = p_closer and r.inicio = p_inicio and r.status = 'ativa'
                   and r.expira_em > now() and r.sdr_id is distinct from p_sdr) then 'reservado'
    else 'livre'
  end;
$$;

-- 6. Só o servidor (chave de serviço) grava a leitura da agenda e aplica o que
-- a closer mudou no Google.

-- Troca os eventos guardados da closer pelos lidos agora e acerta os bloqueios
-- que vieram do Google (entram, mudam e saem junto com a agenda).
create function public.gravar_leitura_google(
  p_closer uuid, p_de timestamptz, p_ate timestamptz, p_eventos jsonb, p_bloqueios jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.eventos_google where closer_id = p_closer;
  insert into public.eventos_google (closer_id, evento_id, inicio, fim, titulo, tipo, lead_id)
  select p_closer, e ->> 'id', (e ->> 'inicio')::timestamptz, (e ->> 'fim')::timestamptz,
    left(coalesce(e ->> 'titulo', ''), 300), e ->> 'tipo', nullif(e ->> 'lead_id', '')::uuid
  from jsonb_array_elements(coalesce(p_eventos, '[]')) e
  where (e ->> 'fim')::timestamptz > (e ->> 'inicio')::timestamptz
  on conflict do nothing;

  delete from public.bloqueios b
  where b.closer_id = p_closer and b.google_evento_id is not null
    and b.inicio < p_ate and b.fim > p_de
    and not exists (select 1 from jsonb_array_elements(coalesce(p_bloqueios, '[]')) x
                    where x ->> 'id' = b.google_evento_id);
  insert into public.bloqueios (closer_id, inicio, fim, motivo, google_evento_id)
  select p_closer, (x ->> 'inicio')::timestamptz, (x ->> 'fim')::timestamptz,
    left(coalesce(x ->> 'motivo', ''), 200), x ->> 'id'
  from jsonb_array_elements(coalesce(p_bloqueios, '[]')) x
  where (x ->> 'fim')::timestamptz > (x ->> 'inicio')::timestamptz
  on conflict (closer_id, google_evento_id) where google_evento_id is not null
  do update set inicio = excluded.inicio, fim = excluded.fim, motivo = excluded.motivo;

  update public.google_conexoes set lido_em = now(), erro = null, reconectar = false
  where perfil_id = p_closer;
end $$;

-- O que a closer fez na agenda Google vira mudança no CRM, com histórico.
-- Devolve false quando o lead já não está na situação esperada.
create function public.aplicar_google(p_lead uuid, p_acao text, p_inicio timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.leads;
begin
  select * into v from public.leads where id = p_lead for update;
  if v.id is null then return false; end if;

  if p_acao = 'nao_compareceu' and v.status = 'agendado' then
    update public.leads set status = 'noshow', atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', 'agendado', 'noshow', '{"origem": "google"}');
  elsif p_acao = 'voltou' and v.status = 'noshow' then
    update public.leads set status = 'agendado', atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', 'noshow', 'agendado', '{"origem": "google"}');
  elsif p_acao = 'remarcou' and v.status = 'agendado' and p_inicio is not null
        and p_inicio is distinct from v.inicio then
    update public.leads set inicio = p_inicio, atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'remarcou', 'agendado', 'agendado', jsonb_build_object(
      'de_closer_id', v.closer_id, 'de_inicio', v.inicio,
      'closer_id', v.closer_id, 'inicio', p_inicio, 'origem', 'google'));
  elsif p_acao = 'realizada' and v.status = 'agendado' then
    update public.leads set status = 'realizada', atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', 'agendado', 'realizada', '{"origem": "automatico"}');
  else
    return false;
  end if;
  return true;
end $$;

revoke execute on function public.gravar_leitura_google(uuid, timestamptz, timestamptz, jsonb, jsonb)
  from public, anon, authenticated;
revoke execute on function public.aplicar_google(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.gravar_leitura_google(uuid, timestamptz, timestamptz, jsonb, jsonb) to service_role;
grant execute on function public.aplicar_google(uuid, text, timestamptz) to service_role;

-- 7. Leitura automática a cada 15 minutos, chamada pelo próprio banco (mesmo
-- desenho da Berry: o segredo mora no cofre com o nome 'cron_secret').
create function public.chamar_rotina_google()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  segredo text;
begin
  select decrypted_secret into segredo from vault.decrypted_secrets where name = 'cron_secret';
  if segredo is null then
    raise warning 'cron_secret não está no cofre: a rotina do Google não rodou';
    return;
  end if;
  perform net.http_get(
    url := 'https://central-power.vercel.app/api/cron/google',
    headers := jsonb_build_object('Authorization', 'Bearer ' || segredo),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke execute on function public.chamar_rotina_google() from public, anon, authenticated;

select cron.schedule('google-15-min', '*/15 * * * *', 'select public.chamar_rotina_google()');
