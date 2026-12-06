-- Parcerias, etapa B (06/12/2026): leads, quadro da closer, ofertas, venda,
-- perdido e pedido de condição.
--
-- Leads e histórico não têm gravação direta: tudo passa pelas funções abaixo,
-- que conferem quem pode fazer o quê (a closer não troca SDR, closer, horário
-- nem origem; a SDR não move o lead no quadro da closer).
--
-- Números de negócio repetidos aqui e em lib/vendas.ts (mudar nos dois):
-- antecedência mínima de 120 minutos, 30 agendamentos por hora por pessoa,
-- call ocupando 60 minutos (45 + 15 de intervalo), venda cheia a partir de R$ 28.000.

-- 1. Decisão do Ricardo (06/12): acessos só de admin, SDR e closer (sem gerente
-- e financeiro). Nenhum perfil tinha esses papéis.
alter table public.perfis drop constraint perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check
  check (papel in ('admin', 'estrategista', 'sdr', 'closer'));

drop policy perfis_ver_equipe on public.perfis;

-- Sem gerente, quem acompanha a venda é o admin.
create or replace function public.eh_gestao_vendas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.eh_admin();
$$;

-- Nomes da equipe de vendas para SDR e closer (sem e-mail).
create function public.equipe_vendas()
returns table (id uuid, nome text, papel text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nome, p.papel
  from public.perfis p
  where p.papel in ('sdr', 'closer') and p.ativo
    and public.meu_papel() in ('admin', 'sdr', 'closer')
  order by p.nome;
$$;
revoke execute on function public.equipe_vendas() from public, anon;
grant execute on function public.equipe_vendas() to authenticated;

-- Perfil de quem chama, exigindo um dos papéis. Uso interno das funções.
create function public._eu(p_papeis text[])
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid;
begin
  select id into v from public.perfis
  where user_id = (select auth.uid()) and ativo and papel = any (p_papeis);
  if v is null then raise exception 'SEM_PERMISSAO'; end if;
  return v;
end $$;
revoke execute on function public._eu(text[]) from public, anon, authenticated;

-- 2. Ofertas e condições (o admin edita; a closer escolhe ao registrar a venda).
create table public.ofertas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 120),
  tag text not null default '' check (char_length(tag) <= 40),
  entregaveis text[] not null default '{}',
  ativa boolean not null default true,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);

create table public.oferta_condicoes (
  id uuid primary key default gen_random_uuid(),
  oferta_id uuid not null references public.ofertas (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  entrada numeric(12, 2) not null default 0 check (entrada >= 0),
  parcelas int not null default 0 check (parcelas between 0 and 60),
  valor_parcela numeric(12, 2) not null default 0 check (valor_parcela >= 0),
  -- Meses sem parcela depois da entrada.
  carencia_meses int not null default 0 check (carencia_meses between 0 and 12),
  meio text not null default 'PIX/boleto' check (char_length(meio) <= 40),
  padrao boolean not null default false,
  mais_fecha boolean not null default false,
  entrada_no_cartao boolean not null default false,
  observacao text not null default '' check (char_length(observacao) <= 200),
  pedida_por_closer boolean not null default false,
  ativa boolean not null default true,
  ordem int not null default 0,
  check (entrada > 0 or (parcelas > 0 and valor_parcela > 0))
);
create index oferta_condicoes_oferta_idx on public.oferta_condicoes (oferta_id);

create table public.motivos_perda (
  id uuid primary key default gen_random_uuid(),
  texto text not null check (char_length(texto) between 1 and 120),
  -- Perda antes da call: não conta como call realizada.
  sem_call boolean not null default false,
  ordem int not null default 0,
  ativo boolean not null default true
);

-- 3. Leads. "Aguardando confirmação" não é gravado: é a call agendada cujo
-- horário já passou (lib/vendas.ts).
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(nome) between 1 and 120),
  whatsapp text not null check (char_length(whatsapp) between 1 and 30),
  instagram text not null default '' check (char_length(instagram) <= 60),
  email text not null default '' check (char_length(email) <= 120),
  origem text not null check (origem in ('seguidor', 'lista_fria', 'grupo_whatsapp', 'indicacao', 'formulario')),
  perfil text check (perfil in ('eusouomac', 'arthur')),
  observacao text not null default '' check (char_length(observacao) <= 2000),
  -- SDR dona hoje (transferência muda) e quem trouxe o lead.
  sdr_id uuid not null references public.perfis (id) on delete restrict,
  sdr_origem_id uuid not null references public.perfis (id) on delete restrict,
  closer_id uuid references public.perfis (id) on delete restrict,
  inicio timestamptz,
  status text not null check (status in (
    'aceitou', 'agendado', 'realizada', 'contrato', 'venda', 'noshow', 'remarcar', 'perdido', 'desistiu')),
  retomar_em timestamptz,
  agendado_em timestamptz,
  proposta numeric(12, 2),
  obs_closer text not null default '' check (char_length(obs_closer) <= 2000),
  -- Cópia da oferta e da condição no dia da venda (editar a oferta depois não muda a venda).
  venda jsonb,
  vendido_em timestamptz,
  perda_motivo_id uuid references public.motivos_perda (id),
  perda_obs text not null default '' check (char_length(perda_obs) <= 2000),
  perda_followup text check (perda_followup in ('1 semana', '2 semanas', '1 mês', '2 meses', 'não reaquecer')),
  perda_retomar_em date,
  perda_zoom boolean not null default false,
  perdido_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (status = 'aceitou' or status = 'desistiu' or (closer_id is not null and inicio is not null)),
  check ((status = 'venda') = (venda is not null)),
  check (status <> 'perdido' or perda_motivo_id is not null)
);
create index leads_sdr_idx on public.leads (sdr_id);
create index leads_closer_idx on public.leads (closer_id, inicio);
create index leads_status_idx on public.leads (status);

create table public.lead_eventos (
  id bigint generated always as identity primary key,
  lead_id uuid not null references public.leads (id) on delete cascade,
  quem uuid references public.perfis (id) on delete set null,
  tipo text not null,
  de_status text,
  para_status text,
  detalhe jsonb not null default '{}',
  criado_em timestamptz not null default now()
);
create index lead_eventos_lead_idx on public.lead_eventos (lead_id, criado_em);
create index lead_eventos_quem_idx on public.lead_eventos (quem, tipo, criado_em);

-- 4. Pedido de condição especial (closer pede, admin decide).
create table public.pedidos_condicao (
  id uuid primary key default gen_random_uuid(),
  oferta_id uuid not null references public.ofertas (id) on delete cascade,
  closer_id uuid not null references public.perfis (id) on delete restrict,
  entrada numeric(12, 2) not null default 0 check (entrada >= 0),
  parcelas int not null default 0 check (parcelas between 0 and 60),
  valor_parcela numeric(12, 2) not null default 0 check (valor_parcela >= 0),
  meio text not null default 'PIX/boleto' check (char_length(meio) <= 40),
  motivo text not null check (char_length(motivo) between 1 and 1000),
  status text not null default 'pendente'
    check (status in ('pendente', 'recusado', 'aprovado_unico', 'aprovado_fixo', 'usado')),
  decidido_por uuid references public.perfis (id) on delete set null,
  decidido_em timestamptz,
  lead_id uuid references public.leads (id) on delete set null,
  criado_em timestamptz not null default now(),
  check (entrada > 0 or (parcelas > 0 and valor_parcela > 0))
);

-- 5. Regras de leitura. Gravação de leads, eventos e pedidos só pelas funções.
alter table public.ofertas enable row level security;
alter table public.oferta_condicoes enable row level security;
alter table public.motivos_perda enable row level security;
alter table public.leads enable row level security;
alter table public.lead_eventos enable row level security;
alter table public.pedidos_condicao enable row level security;
revoke all on public.ofertas, public.oferta_condicoes, public.motivos_perda,
  public.leads, public.lead_eventos, public.pedidos_condicao from anon;

create policy ofertas_ver on public.ofertas for select to authenticated
  using (public.meu_papel() in ('admin', 'closer'));
create policy ofertas_admin on public.ofertas for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy condicoes_ver on public.oferta_condicoes for select to authenticated
  using (public.meu_papel() in ('admin', 'closer'));
create policy condicoes_admin on public.oferta_condicoes for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy motivos_ver on public.motivos_perda for select to authenticated
  using (public.meu_papel() in ('admin', 'sdr', 'closer'));
create policy motivos_admin on public.motivos_perda for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create policy leads_ver on public.leads for select to authenticated
  using (
    public.eh_admin()
    or sdr_id = public.meu_perfil_id()
    or sdr_origem_id = public.meu_perfil_id()
    or closer_id = public.meu_perfil_id()
  );

create policy lead_eventos_ver on public.lead_eventos for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_id));

create policy pedidos_ver on public.pedidos_condicao for select to authenticated
  using (public.eh_admin() or closer_id = public.meu_perfil_id());

-- 6. Funções de gravação.

-- Closer com outra call marcada em menos de 60 minutos do horário pedido.
create function public._closer_ocupado(p_closer uuid, p_inicio timestamptz, p_ignorar uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.leads
    where closer_id = p_closer and status = 'agendado'
      and id is distinct from p_ignorar
      and inicio > p_inicio - interval '60 minutes'
      and inicio < p_inicio + interval '60 minutes'
  );
$$;
revoke execute on function public._closer_ocupado(uuid, timestamptz, uuid) from public, anon, authenticated;

create function public._conferir_horario(p_eu uuid, p_closer uuid, p_inicio timestamptz, p_lead uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.perfis where id = p_closer and papel = 'closer' and ativo) then
    raise exception 'CLOSER_INVALIDA';
  end if;
  if p_inicio < now() + interval '120 minutes' then raise exception 'ANTECEDENCIA'; end if;
  if (select count(*) from public.lead_eventos
      where quem = p_eu and tipo in ('agendou', 'remarcou') and criado_em > now() - interval '1 hour') >= 30 then
    raise exception 'LIMITE_HORA';
  end if;
  if public._closer_ocupado(p_closer, p_inicio, p_lead) then raise exception 'HORARIO_OCUPADO'; end if;
end $$;
revoke execute on function public._conferir_horario(uuid, uuid, timestamptz, uuid) from public, anon, authenticated;

-- SDR agenda a call: lead novo (p_lead nulo) ou um lead dela que voltou para
-- marcar (aceitou sem agenda, não compareceu, remarcar, perdido para reaquecer).
create function public.agendar_call(
  p_lead uuid, p_nome text, p_whatsapp text, p_instagram text, p_email text,
  p_origem text, p_perfil text, p_observacao text, p_closer uuid, p_inicio timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr']);
  v_id uuid;
  v_status text;
begin
  perform public._conferir_horario(v_eu, p_closer, p_inicio, p_lead);

  if p_lead is null then
    if coalesce(btrim(p_nome), '') = '' or coalesce(btrim(p_whatsapp), '') = '' then
      raise exception 'NOME_WHATSAPP';
    end if;
    insert into public.leads (nome, whatsapp, instagram, email, origem, perfil, observacao,
      sdr_id, sdr_origem_id, closer_id, inicio, status, agendado_em)
    values (btrim(p_nome), btrim(p_whatsapp), btrim(coalesce(p_instagram, '')),
      lower(btrim(coalesce(p_email, ''))), p_origem, nullif(p_perfil, ''), btrim(coalesce(p_observacao, '')),
      v_eu, v_eu, p_closer, p_inicio, 'agendado', now())
    returning id into v_id;
  else
    select status into v_status from public.leads where id = p_lead and sdr_id = v_eu for update;
    if v_status is null or v_status not in ('aceitou', 'noshow', 'remarcar', 'perdido') then
      raise exception 'LEAD_INVALIDO';
    end if;
    update public.leads set
      closer_id = p_closer, inicio = p_inicio, status = 'agendado', agendado_em = now(), retomar_em = null,
      perda_motivo_id = null, perda_obs = '', perda_followup = null, perda_retomar_em = null,
      perda_zoom = false, perdido_em = null,
      observacao = case when coalesce(btrim(p_observacao), '') <> '' then btrim(p_observacao) else observacao end,
      atualizado_em = now()
    where id = p_lead
    returning id into v_id;
  end if;

  -- O agendamento conta para a SDR no dia em que foi marcado.
  insert into public.toques (sdr_id, tipo) values (v_eu, 'agendamento');
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (v_id, v_eu, 'agendou', v_status, 'agendado',
    jsonb_build_object('closer_id', p_closer, 'inicio', p_inicio));
  return v_id;
end $$;

-- Lead aceitou a call mas não escolheu horário: fica com a SDR.
create function public.registrar_aceite(
  p_nome text, p_whatsapp text, p_instagram text, p_email text,
  p_origem text, p_perfil text, p_observacao text, p_retomar_em timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr']);
  v_id uuid;
begin
  if coalesce(btrim(p_nome), '') = '' or coalesce(btrim(p_whatsapp), '') = '' then
    raise exception 'NOME_WHATSAPP';
  end if;
  insert into public.leads (nome, whatsapp, instagram, email, origem, perfil, observacao,
    sdr_id, sdr_origem_id, status, retomar_em)
  values (btrim(p_nome), btrim(p_whatsapp), btrim(coalesce(p_instagram, '')),
    lower(btrim(coalesce(p_email, ''))), p_origem, nullif(p_perfil, ''), btrim(coalesce(p_observacao, '')),
    v_eu, v_eu, 'aceitou', p_retomar_em)
  returning id into v_id;
  insert into public.lead_eventos (lead_id, quem, tipo, para_status)
  values (v_id, v_eu, 'aceitou', 'aceitou');
  return v_id;
end $$;

create function public.mudar_retomar(p_lead uuid, p_quando timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr']);
begin
  update public.leads set retomar_em = p_quando, atualizado_em = now()
  where id = p_lead and sdr_id = v_eu and status = 'aceitou';
  if not found then raise exception 'LEAD_INVALIDO'; end if;
end $$;

create function public.marcar_desistencia(p_lead uuid, p_motivo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr']);
begin
  if not exists (select 1 from public.motivos_perda where id = p_motivo) then raise exception 'MOTIVO'; end if;
  update public.leads set status = 'desistiu', perda_motivo_id = p_motivo, atualizado_em = now()
  where id = p_lead and sdr_id = v_eu and status = 'aceitou';
  if not found then raise exception 'LEAD_INVALIDO'; end if;
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (p_lead, v_eu, 'desistiu', 'aceitou', 'desistiu', jsonb_build_object('motivo_id', p_motivo));
end $$;

-- Remarcar a pedido do lead: só a SDR dona, antes do horário. Continua
-- Agendado e fica no histórico como remarcação.
create function public.remarcar_call(p_lead uuid, p_closer uuid, p_inicio timestamptz, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr']);
  v_lead public.leads;
begin
  select * into v_lead from public.leads where id = p_lead and sdr_id = v_eu for update;
  if v_lead.id is null or v_lead.status <> 'agendado' or v_lead.inicio <= now() then
    raise exception 'LEAD_INVALIDO';
  end if;
  perform public._conferir_horario(v_eu, p_closer, p_inicio, p_lead);
  update public.leads set closer_id = p_closer, inicio = p_inicio, atualizado_em = now() where id = p_lead;
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (p_lead, v_eu, 'remarcou', 'agendado', 'agendado', jsonb_build_object(
    'de_closer_id', v_lead.closer_id, 'de_inicio', v_lead.inicio,
    'closer_id', p_closer, 'inicio', p_inicio, 'motivo', left(coalesce(p_motivo, ''), 300)));
end $$;

create function public.transferir_lead(p_lead uuid, p_para uuid, p_recado text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr']);
begin
  if p_para = v_eu or not exists (select 1 from public.perfis where id = p_para and papel = 'sdr' and ativo) then
    raise exception 'SDR_INVALIDA';
  end if;
  update public.leads set sdr_id = p_para, atualizado_em = now()
  where id = p_lead and sdr_id = v_eu and status not in ('venda', 'desistiu');
  if not found then raise exception 'LEAD_INVALIDO'; end if;
  insert into public.lead_eventos (lead_id, quem, tipo, detalhe)
  values (p_lead, v_eu, 'transferiu', jsonb_build_object('de', v_eu, 'para', p_para,
    'recado', left(coalesce(p_recado, ''), 500)));
end $$;

-- Lead que a closer pode mexer: o dela (ou qualquer um, para o admin), já com call.
create function public._lead_da_closer(p_lead uuid, p_eu uuid)
returns public.leads
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead public.leads;
begin
  select * into v_lead from public.leads where id = p_lead for update;
  if v_lead.id is null or v_lead.status in ('aceitou', 'desistiu')
     or (v_lead.closer_id is distinct from p_eu and not public.eh_admin()) then
    raise exception 'LEAD_INVALIDO';
  end if;
  return v_lead;
end $$;
revoke execute on function public._lead_da_closer(uuid, uuid) from public, anon, authenticated;

-- Closer move o lead no quadro (venda e perdido têm funções próprias, com os dados exigidos).
create function public.mudar_status_lead(p_lead uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['closer', 'admin']);
  v_lead public.leads := public._lead_da_closer(p_lead, v_eu);
begin
  if p_status not in ('agendado', 'realizada', 'contrato', 'noshow', 'remarcar') then
    raise exception 'STATUS_INVALIDO';
  end if;
  if v_lead.status = p_status then return; end if;
  -- Ao sair de Venda fechada, os dados da venda são apagados; ao sair de Perdido, os da perda.
  update public.leads set
    status = p_status, venda = null, vendido_em = null,
    perda_motivo_id = null, perda_obs = '', perda_followup = null, perda_retomar_em = null,
    perda_zoom = false, perdido_em = null, atualizado_em = now()
  where id = p_lead;
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status)
  values (p_lead, v_eu, 'status', v_lead.status, p_status);
end $$;

-- Venda: copia a oferta e a condição do dia (ou a condição aprovada para esta venda).
create function public.registrar_venda(
  p_lead uuid, p_condicao uuid, p_pedido uuid, p_entrada_como text,
  p_primeira_parcela date, p_referido boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['closer', 'admin']);
  v_lead public.leads := public._lead_da_closer(p_lead, v_eu);
  v_oferta_id uuid; v_oferta_nome text;
  v_entrada numeric; v_parcelas int; v_valor numeric; v_carencia int; v_meio text; v_nome text;
  v_total numeric;
begin
  if p_condicao is not null then
    select c.entrada, c.parcelas, c.valor_parcela, c.carencia_meses, c.meio, c.nome, o.id, o.nome
      into v_entrada, v_parcelas, v_valor, v_carencia, v_meio, v_nome, v_oferta_id, v_oferta_nome
    from public.oferta_condicoes c join public.ofertas o on o.id = c.oferta_id
    where c.id = p_condicao and c.ativa and o.ativa;
  elsif p_pedido is not null then
    select p.entrada, p.parcelas, p.valor_parcela, 0, p.meio, 'Condição aprovada para esta venda', o.id, o.nome
      into v_entrada, v_parcelas, v_valor, v_carencia, v_meio, v_nome, v_oferta_id, v_oferta_nome
    from public.pedidos_condicao p join public.ofertas o on o.id = p.oferta_id
    where p.id = p_pedido and p.status = 'aprovado_unico'
      and (p.closer_id = v_lead.closer_id or public.eh_admin());
  end if;
  if v_oferta_id is null then raise exception 'CONDICAO_INVALIDA'; end if;

  v_total := v_entrada + v_parcelas * v_valor;
  update public.leads set
    status = 'venda', vendido_em = now(),
    perda_motivo_id = null, perda_obs = '', perda_followup = null, perda_retomar_em = null,
    perda_zoom = false, perdido_em = null, atualizado_em = now(),
    venda = jsonb_build_object(
      'oferta_id', v_oferta_id, 'oferta', v_oferta_nome, 'condicao', v_nome,
      'entrada', v_entrada, 'parcelas', v_parcelas, 'valor_parcela', v_valor,
      'carencia_meses', v_carencia, 'meio', v_meio, 'total', v_total,
      'cheia', v_total >= 28000, 'entrada_como', left(coalesce(p_entrada_como, ''), 60),
      'primeira_parcela', p_primeira_parcela, 'referido', coalesce(p_referido, false),
      'pedido_id', p_pedido, 'dia', (now() at time zone 'America/Sao_Paulo')::date)
  where id = p_lead;

  if p_pedido is not null then
    update public.pedidos_condicao set status = 'usado', lead_id = p_lead where id = p_pedido;
  end if;
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (p_lead, v_eu, 'venda', v_lead.status, 'venda', jsonb_build_object('total', v_total));
end $$;

create function public.marcar_perdido(
  p_lead uuid, p_motivo uuid, p_obs text, p_followup text, p_zoom boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['closer', 'admin']);
  v_lead public.leads := public._lead_da_closer(p_lead, v_eu);
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not exists (select 1 from public.motivos_perda where id = p_motivo) then raise exception 'MOTIVO'; end if;
  if p_followup not in ('1 semana', '2 semanas', '1 mês', '2 meses', 'não reaquecer') then
    raise exception 'FOLLOWUP';
  end if;
  update public.leads set
    status = 'perdido', venda = null, vendido_em = null,
    perda_motivo_id = p_motivo, perda_obs = left(coalesce(btrim(p_obs), ''), 2000),
    perda_followup = p_followup, perda_zoom = coalesce(p_zoom, false), perdido_em = now(),
    perda_retomar_em = case p_followup
      when '1 semana' then v_hoje + 7
      when '2 semanas' then v_hoje + 14
      when '1 mês' then (v_hoje + interval '1 month')::date
      when '2 meses' then (v_hoje + interval '2 months')::date
    end,
    atualizado_em = now()
  where id = p_lead;
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (p_lead, v_eu, 'perdido', v_lead.status, 'perdido',
    jsonb_build_object('motivo_id', p_motivo, 'followup', p_followup));
end $$;

-- Ficha do lead: contato (SDR dona, closer ou admin); proposta e observação da closer.
create function public.salvar_ficha(
  p_lead uuid, p_nome text, p_whatsapp text, p_instagram text, p_email text,
  p_proposta numeric, p_obs_closer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr', 'closer', 'admin']);
  v_papel text := public.meu_papel();
  v_lead public.leads;
begin
  select * into v_lead from public.leads where id = p_lead for update;
  if v_lead.id is null
     or (v_papel = 'sdr' and v_lead.sdr_id <> v_eu)
     or (v_papel = 'closer' and v_lead.closer_id is distinct from v_eu) then
    raise exception 'LEAD_INVALIDO';
  end if;
  if coalesce(btrim(p_nome), '') = '' or coalesce(btrim(p_whatsapp), '') = '' then
    raise exception 'NOME_WHATSAPP';
  end if;
  update public.leads set
    nome = btrim(p_nome), whatsapp = btrim(p_whatsapp),
    instagram = btrim(coalesce(p_instagram, '')),
    -- O e-mail recebe o convite da call: só a SDR muda.
    email = case when v_papel = 'sdr' then lower(btrim(coalesce(p_email, ''))) else email end,
    proposta = case when v_papel = 'sdr' then proposta else p_proposta end,
    obs_closer = case when v_papel = 'sdr' then obs_closer else left(coalesce(p_obs_closer, ''), 2000) end,
    atualizado_em = now()
  where id = p_lead;
end $$;

create function public.pedir_condicao(
  p_oferta uuid, p_entrada numeric, p_parcelas int, p_valor numeric, p_meio text, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['closer']);
  v_id uuid;
begin
  if not exists (select 1 from public.ofertas where id = p_oferta and ativa) then raise exception 'OFERTA'; end if;
  insert into public.pedidos_condicao (oferta_id, closer_id, entrada, parcelas, valor_parcela, meio, motivo)
  values (p_oferta, v_eu, coalesce(p_entrada, 0), coalesce(p_parcelas, 0), coalesce(p_valor, 0),
    coalesce(nullif(btrim(p_meio), ''), 'PIX/boleto'), btrim(p_motivo))
  returning id into v_id;
  return v_id;
end $$;

-- Admin decide: recusar, aprovar só para uma venda ou aprovar como condição fixa da oferta.
create function public.decidir_pedido(p_pedido uuid, p_decisao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_p public.pedidos_condicao;
begin
  if p_decisao not in ('recusado', 'aprovado_unico', 'aprovado_fixo') then raise exception 'DECISAO'; end if;
  select * into v_p from public.pedidos_condicao where id = p_pedido and status = 'pendente' for update;
  if v_p.id is null then raise exception 'PEDIDO'; end if;
  update public.pedidos_condicao set status = p_decisao, decidido_por = v_eu, decidido_em = now()
  where id = p_pedido;
  if p_decisao = 'aprovado_fixo' then
    insert into public.oferta_condicoes (oferta_id, nome, entrada, parcelas, valor_parcela, meio,
      pedida_por_closer, ordem)
    values (v_p.oferta_id,
      case when v_p.entrada > 0 and v_p.parcelas > 0 then 'Entrada + ' || v_p.parcelas || 'x'
           when v_p.parcelas > 0 then v_p.parcelas || 'x'
           else 'À vista' end,
      v_p.entrada, v_p.parcelas, v_p.valor_parcela, v_p.meio, true, 100);
  end if;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'agendar_call(uuid, text, text, text, text, text, text, text, uuid, timestamptz)',
    'registrar_aceite(text, text, text, text, text, text, text, timestamptz)',
    'mudar_retomar(uuid, timestamptz)',
    'marcar_desistencia(uuid, uuid)',
    'remarcar_call(uuid, uuid, timestamptz, text)',
    'transferir_lead(uuid, uuid, text)',
    'mudar_status_lead(uuid, text)',
    'registrar_venda(uuid, uuid, uuid, text, date, boolean)',
    'marcar_perdido(uuid, uuid, text, text, boolean)',
    'salvar_ficha(uuid, text, text, text, text, numeric, text)',
    'pedir_condicao(uuid, numeric, int, numeric, text, text)',
    'decidir_pedido(uuid, text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 7. Dados iniciais: ofertas (slides da parceria + combinados do Mac em 02/12)
-- e motivos de perda, do documento do Power Desk. O admin edita depois.
with base(itens) as (
  select array[
    '12 meses de entrega',
    'Estratégia de conteúdo para crescimento e qualificação de audiência',
    'Criação de produtos',
    'Criação de estratégias de vendas',
    'Acompanhamento do time de elite da Power durante os 12 meses']
), impl(itens) as (
  select array[
    'Planejamento anual com metas mensais',
    'Sprint Acelerador: reuniões quinzenais nos primeiros 90 dias',
    'Acompanhamento diário do projeto no WhatsApp',
    'Implementação em até 3 meses: site de vendas, copy, links de venda, estratégia e 60 roteiros']
), novas as (
  insert into public.ofertas (nome, tag, entregaveis, ordem)
  select v.nome, v.tag, v.itens, v.ordem
  from base, impl, lateral (values
    ('Parceria Estratégica · Completa', 'com call do Mac',
      base.itens || impl.itens || array['2 reuniões individuais com o Mac', 'Reuniões mensais coletivas com o Mac'], 1),
    ('Parceria Estratégica · Entrada + 12x', 'com call do Mac',
      base.itens || impl.itens || array['2 reuniões individuais com o Mac', 'Reuniões mensais coletivas com o Mac'], 2),
    ('Parceria Estratégica · Sem call individual', 'venda cheia',
      base.itens || impl.itens || array['Reuniões mensais coletivas com o Mac'], 3),
    ('Parceria em Grupo', 'downsell',
      base.itens || array['Reuniões mensais coletivas com o Mac',
        'Reuniões semanais coletivas com estrategistas da Power',
        'Grupo no WhatsApp com experts, Mac e estrategistas'], 4)
  ) as v(nome, tag, itens, ordem)
  returning id, ordem
)
insert into public.oferta_condicoes (oferta_id, nome, entrada, parcelas, valor_parcela, carencia_meses,
  meio, padrao, mais_fecha, entrada_no_cartao, observacao, ordem)
select n.id, c.nome, c.entrada, c.parcelas, c.valor, c.carencia, c.meio, c.padrao, c.fecha, c.cartao, c.obs, c.ordem
from novas n
join (values
  (1, '12x no PIX ou boleto', 0, 12, 3500, 0, 'PIX/boleto', true, false, false, '', 1),
  (1, 'PIX à vista', 36000, 0, 0, 0, 'PIX', false, false, false, 'R$ 2.400 de desconto', 2),
  (2, 'Entrada + 12x', 8000, 12, 2500, 2, 'PIX/boleto', true, true, true, '', 1),
  (3, 'Entrada + 12x', 4000, 12, 2000, 2, 'PIX/boleto', true, true, true, '', 1),
  (4, 'Entrada + 12x', 3000, 12, 1250, 2, 'PIX/boleto', true, false, true, '', 1)
) as c(oferta, nome, entrada, parcelas, valor, carencia, meio, padrao, fecha, cartao, obs, ordem)
  on c.oferta = n.ordem;

insert into public.motivos_perda (texto, sem_call, ordem) values
  ('Parou de responder antes da call', true, 1),
  ('Não compareceu', true, 2),
  ('Sem dinheiro agora', false, 3),
  ('Vai pensar ou conversar com alguém', false, 4),
  ('Não é o momento', false, 5),
  ('Sem perfil para a parceria', false, 6),
  ('Escolheu outra solução', false, 7),
  ('Achou caro ou não aceitou a condição', false, 8);
