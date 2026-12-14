-- Pedidos da call de 14/12/2026 com o time de vendas.
-- 1. Liberar horário só num dia (Meus horários): antes, liberar era só pela
--    faixa da semana, que vale para sempre.
-- 2. "#" no título vira Não compareceu também quando a call já tinha virado
--    Realizada sozinha (2 horas depois do fim): o closer marcava depois disso e
--    a Central ignorava.
-- 3. Novo lead com call ainda por acontecer (marcada antes da Central): entra
--    como agendada; por padrão sem criar outro evento no Google, porque a call
--    já está na agenda do closer (leads.sem_google).

create table public.liberacoes (
  id uuid primary key default gen_random_uuid(),
  closer_id uuid not null references public.perfis (id) on delete cascade,
  inicio timestamptz not null,
  fim timestamptz not null,
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  check (fim > inicio)
);
create index liberacoes_closer_idx on public.liberacoes (closer_id, inicio);
alter table public.liberacoes enable row level security;
revoke all on public.liberacoes from anon;
create policy liberacoes_ver on public.liberacoes for select to authenticated
  using (public.eh_admin() or closer_id = public.meu_perfil_id());

create function public.liberar_horario(p_closer uuid, p_inicio timestamptz, p_fim timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin', 'closer']);
  v_id uuid;
begin
  if p_closer <> v_eu and not public.eh_admin() then raise exception 'SEM_PERMISSAO'; end if;
  if p_fim <= p_inicio or p_fim <= now() or p_fim - p_inicio > interval '16 hours' then raise exception 'PERIODO'; end if;
  insert into public.liberacoes (closer_id, inicio, fim, criado_por)
  values (p_closer, p_inicio, p_fim, v_eu)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.liberar_horario(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.liberar_horario(uuid, timestamptz, timestamptz) to authenticated;

create function public.apagar_liberacao(p_liberacao uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin', 'closer']);
begin
  delete from public.liberacoes where id = p_liberacao and (closer_id = v_eu or public.eh_admin());
  if not found then raise exception 'LIBERACAO'; end if;
end $$;
revoke execute on function public.apagar_liberacao(uuid) from public, anon;
grant execute on function public.apagar_liberacao(uuid) to authenticated;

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
    union all
    -- Liberação pontual feita em Meus horários (vale só naquele dia).
    select li.closer_id, li.inicio, li.fim
    from public.liberacoes li
    join closers c on c.id = li.closer_id
    where li.fim > (p_de::timestamp at time zone 'America/Sao_Paulo')
      and li.inicio < ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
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

create or replace function public.aplicar_google(p_lead uuid, p_acao text, p_inicio timestamptz)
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

  -- "#" escrito depois de a call ter virado Realizada sozinha também vale.
  if p_acao = 'nao_compareceu' and v.status in ('agendado', 'realizada') then
    update public.leads set status = 'noshow', atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', v.status, 'noshow', '{"origem": "google"}');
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
  elsif p_acao = 'apagado' and v.status = 'agendado' and v.inicio > now() then
    update public.leads
       set status = 'remarcar', google_evento_id = null, google_closer_id = null, meet_link = '',
           atualizado_em = now()
     where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', 'agendado', 'remarcar', jsonb_build_object(
      'origem', 'google_apagado', 'closer_id', v.closer_id, 'de_inicio', v.inicio));
  else
    return false;
  end if;
  return true;
end $$;

alter table public.leads add column sem_google boolean not null default false;

drop function public.lancar_lead(text, text, text, text, text, text, text, uuid, uuid, timestamptz,
  text, text, numeric, uuid, uuid, numeric, int, numeric, text, text, date, boolean, date, text, text);

create function public.lancar_lead(
  p_nome text, p_whatsapp text, p_instagram text, p_email text, p_origem text, p_perfil text,
  p_observacao text, p_sdr uuid, p_closer uuid, p_inicio timestamptz, p_status text,
  p_obs_closer text, p_proposta numeric,
  p_oferta uuid, p_condicao uuid, p_entrada numeric, p_parcelas int, p_valor_parcela numeric, p_meio text,
  p_entrada_como text, p_primeira_parcela date, p_referido boolean, p_dia_venda date,
  p_objetivo text, p_contexto text, p_criar_evento boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr', 'closer', 'admin']);
  v_papel text := public.meu_papel();
  v_sdr uuid := p_sdr;
  v_closer uuid := p_closer;
  v_id uuid;
  v_venda jsonb;
  v_vendido timestamptz;
  v_oferta_nome text; v_nome text;
  v_entrada numeric; v_parcelas int; v_valor numeric; v_carencia int; v_meio text; v_total numeric;
begin
  if v_papel = 'sdr' then v_sdr := v_eu; end if;
  if v_papel = 'closer' then v_closer := v_eu; end if;

  if coalesce(btrim(p_nome), '') = '' or coalesce(btrim(p_whatsapp), '') = '' then
    raise exception 'NOME_WHATSAPP';
  end if;
  if p_status not in ('agendado', 'realizada', 'contrato', 'venda') then raise exception 'STATUS'; end if;
  if not exists (select 1 from public.perfis where id = v_sdr and ativo and papel = 'sdr') then
    raise exception 'SDR_INVALIDA';
  end if;
  if v_closer is null or not public._eh_closer(v_closer) then raise exception 'CLOSER_INVALIDO'; end if;
  -- Call marcada antes da Central (já está na agenda do closer): entra como
  -- agendada, sem as travas da grade. Call feita, contrato e venda: já passou.
  if p_inicio is null then raise exception 'DIA'; end if;
  if p_status = 'agendado' and p_inicio <= now() then raise exception 'CALL_PASSADA'; end if;
  if p_status <> 'agendado' and p_inicio > now() then raise exception 'CALL_FUTURA'; end if;

  if p_status = 'venda' then
    if p_dia_venda is null or p_dia_venda > (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'VENDA_DATA';
    end if;
    if exists (select 1 from public.comissao_meses m
               where m.status = 'fechado' and m.mes = date_trunc('month', p_dia_venda)::date) then
      raise exception 'MES_FECHADO';
    end if;
    if p_condicao is not null then
      select c.entrada, c.parcelas, c.valor_parcela, c.carencia_meses, c.meio, c.nome, o.nome
        into v_entrada, v_parcelas, v_valor, v_carencia, v_meio, v_nome, v_oferta_nome
      from public.oferta_condicoes c join public.ofertas o on o.id = c.oferta_id
      where c.id = p_condicao and c.oferta_id = p_oferta and c.ativa and o.ativa;
      if v_oferta_nome is null then raise exception 'CONDICAO_INVALIDA'; end if;
    else
      -- Condição combinada fora da tabela: valores digitados.
      select nome into v_oferta_nome from public.ofertas where id = p_oferta and ativa;
      if v_oferta_nome is null
         or coalesce(p_entrada, -1) < 0 or coalesce(p_parcelas, -1) not between 0 and 60
         or coalesce(p_valor_parcela, -1) < 0
         or p_entrada + p_parcelas * p_valor_parcela <= 0 then
        raise exception 'CONDICAO_INVALIDA';
      end if;
      v_entrada := p_entrada; v_parcelas := p_parcelas; v_valor := p_valor_parcela; v_carencia := 0;
      v_meio := coalesce(nullif(btrim(p_meio), ''), 'PIX/boleto');
      v_nome := 'Condição combinada na venda';
    end if;
    v_total := v_entrada + v_parcelas * v_valor;
    -- Venda de hoje fica com a hora de agora; venda de outro dia, ao meio-dia de Brasília.
    v_vendido := case when p_dia_venda = (now() at time zone 'America/Sao_Paulo')::date then now()
                      else (p_dia_venda + time '12:00') at time zone 'America/Sao_Paulo' end;
    v_venda := jsonb_build_object(
      'oferta_id', p_oferta, 'oferta', v_oferta_nome, 'condicao', v_nome,
      'entrada', v_entrada, 'parcelas', v_parcelas, 'valor_parcela', v_valor,
      'carencia_meses', v_carencia, 'meio', v_meio, 'total', v_total,
      'cheia', v_total >= 28000, 'entrada_como', left(coalesce(p_entrada_como, ''), 60),
      'primeira_parcela', p_primeira_parcela, 'referido', coalesce(p_referido, false),
      'pedido_id', null, 'dia', p_dia_venda, 'lancada', true);
  end if;

  insert into public.leads (nome, whatsapp, instagram, email, origem, perfil, observacao,
    sdr_id, sdr_origem_id, closer_id, inicio, status, agendado_em, proposta, obs_closer, venda, vendido_em, sem_google)
  values (btrim(p_nome), btrim(p_whatsapp), btrim(coalesce(p_instagram, '')),
    lower(btrim(coalesce(p_email, ''))), p_origem, nullif(p_perfil, ''), btrim(coalesce(p_observacao, '')),
    v_sdr, v_sdr, v_closer, p_inicio, p_status, p_inicio, p_proposta, btrim(coalesce(p_obs_closer, '')),
    v_venda, v_vendido, p_status = 'agendado' and not coalesce(p_criar_evento, false))
  returning id into v_id;

  insert into public.lead_eventos (lead_id, quem, tipo, para_status, detalhe)
  values (v_id, v_eu, 'lancou', p_status, jsonb_build_object('closer_id', v_closer, 'inicio', p_inicio));
  if p_status = 'venda' then
    insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
    values (v_id, v_eu, 'venda', 'realizada', 'venda', jsonb_build_object('total', v_total));
    -- O gatilho já criou a parceria; o que a venda contou vai para a ficha.
    update public.parcerias set
      objetivo = left(coalesce(btrim(p_objetivo), ''), 2000),
      observacao = left(coalesce(btrim(p_contexto), ''), 4000)
    where lead_id = v_id;
  end if;
  return v_id;
end $$;
revoke execute on function public.lancar_lead(text, text, text, text, text, text, text, uuid, uuid, timestamptz,
  text, text, numeric, uuid, uuid, numeric, int, numeric, text, text, date, boolean, date, text, text, boolean) from public, anon;
grant execute on function public.lancar_lead(text, text, text, text, text, text, text, uuid, uuid, timestamptz,
  text, text, numeric, uuid, uuid, numeric, int, numeric, text, text, date, boolean, date, text, text, boolean) to authenticated;
