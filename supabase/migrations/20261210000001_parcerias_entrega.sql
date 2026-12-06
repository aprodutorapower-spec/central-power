-- Parcerias, etapa F (06/12/2026): a entrega da parceria.
-- Pedido do Ricardo: toda venda já cai para um estrategista, que é avisado
-- dentro da Central e acompanha numa ficha do cliente (dados da venda +
-- checklist das entregas). Decisões dele (06/12/2026):
--   * o estrategista é escolhido sozinho: quem tem menos parcerias ativas;
--     o admin pode trocar depois;
--   * o cliente da parceria NÃO vira expert (fica separado de lançamentos);
--   * clientes antigos ficam para depois (só vendas novas entram aqui);
--   * as entregas são as do mapa dele; o admin edita o modelo pela tela.
-- Regras puras do site em lib/entregas.ts (testadas).

-- 1. Modelo das entregas (o admin edita). Cada parceria nova copia o modelo.
create table public.entrega_modelos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 1 and 120),
  descricao text not null default '' check (char_length(descricao) <= 500),
  -- Dias depois da venda para o prazo; em branco = sem prazo.
  prazo_dias int check (prazo_dias between 0 and 365),
  ordem int not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

insert into public.entrega_modelos (titulo, descricao, ordem) values
  ('Montar produto', '', 1),
  ('Montar oferta', '', 2),
  ('PDF de vendas', '', 3),
  ('Site de vendas na bio', '', 4),
  ('Criar conta na Berry e links', '', 5),
  ('IA de roteiros + entregar 90 roteiros', '', 6),
  ('Planejamento do ano', 'Essa reunião precisa ter o Mac ou algum superior para pedir indicação.', 7);

-- 2. A parceria: uma por venda (lead com status venda).
create table public.parcerias (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null unique references public.leads (id) on delete cascade,
  estrategista_id uuid references public.perfis (id) on delete set null,
  status text not null default 'ativa' check (status in ('ativa', 'encerrada', 'cancelada')),
  inicio date not null,
  observacao text not null default '' check (char_length(observacao) <= 4000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index parcerias_estrategista_idx on public.parcerias (estrategista_id, status);

create table public.parceria_entregas (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  modelo_id uuid references public.entrega_modelos (id) on delete set null,
  titulo text not null,
  descricao text not null default '',
  ordem int not null default 0,
  prazo date,
  status text not null default 'a_fazer' check (status in ('a_fazer', 'fazendo', 'feito')),
  observacao text not null default '' check (char_length(observacao) <= 2000),
  feito_em timestamptz,
  atualizado_em timestamptz,
  atualizado_por uuid references public.perfis (id) on delete set null
);
create index parceria_entregas_idx on public.parceria_entregas (parceria_id, ordem);

-- Calls mensais que o expert pede (com qualquer estrategista).
create table public.parceria_calls (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  dia date not null,
  estrategista_id uuid references public.perfis (id) on delete set null,
  assunto text not null check (char_length(assunto) between 1 and 500),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now()
);
create index parceria_calls_idx on public.parceria_calls (parceria_id, dia);

create table public.parceria_eventos (
  id bigint generated always as identity primary key,
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  quem uuid references public.perfis (id) on delete set null,
  tipo text not null,
  detalhe jsonb not null default '{}',
  criado_em timestamptz not null default now()
);
create index parceria_eventos_idx on public.parceria_eventos (parceria_id, criado_em);

-- 3. Avisos dentro da Central (o sino de cada pessoa). Começa pelas parcerias;
-- outras partes podem usar a mesma tabela depois.
create table public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfis (id) on delete cascade,
  parceria_id uuid references public.parcerias (id) on delete cascade,
  texto text not null check (char_length(texto) between 1 and 300),
  link text not null default '' check (char_length(link) <= 200),
  lida_em timestamptz,
  criado_em timestamptz not null default now()
);
create index notificacoes_perfil_idx on public.notificacoes (perfil_id, lida_em);

-- 4. Acesso. Admin vê tudo; estrategista, só as próprias parcerias.
create function public._pode_ver_parceria(p_parceria uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.eh_admin() or exists (
    select 1 from public.parcerias
    where id = p_parceria and estrategista_id is not null and estrategista_id = public.meu_perfil_id());
$$;
revoke execute on function public._pode_ver_parceria(uuid) from public, anon;
grant execute on function public._pode_ver_parceria(uuid) to authenticated;

alter table public.entrega_modelos enable row level security;
alter table public.parcerias enable row level security;
alter table public.parceria_entregas enable row level security;
alter table public.parceria_calls enable row level security;
alter table public.parceria_eventos enable row level security;
alter table public.notificacoes enable row level security;
revoke all on public.entrega_modelos, public.parcerias, public.parceria_entregas,
  public.parceria_calls, public.parceria_eventos, public.notificacoes from anon, authenticated;
grant select on public.entrega_modelos, public.parcerias, public.parceria_entregas,
  public.parceria_calls, public.parceria_eventos, public.notificacoes to authenticated;
grant insert, update, delete on public.entrega_modelos to authenticated;

create policy entrega_modelos_ver on public.entrega_modelos for select to authenticated
  using (coalesce(public.meu_papel() in ('admin', 'estrategista'), false));
create policy entrega_modelos_inserir on public.entrega_modelos for insert to authenticated
  with check (public.eh_admin());
create policy entrega_modelos_alterar on public.entrega_modelos for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
create policy entrega_modelos_apagar on public.entrega_modelos for delete to authenticated
  using (public.eh_admin());

create policy parcerias_ver on public.parcerias for select to authenticated
  using (public.eh_admin() or (estrategista_id is not null and estrategista_id = public.meu_perfil_id()));
create policy parceria_entregas_ver on public.parceria_entregas for select to authenticated
  using (public._pode_ver_parceria(parceria_id));
create policy parceria_calls_ver on public.parceria_calls for select to authenticated
  using (public._pode_ver_parceria(parceria_id));
create policy parceria_eventos_ver on public.parceria_eventos for select to authenticated
  using (public._pode_ver_parceria(parceria_id));
create policy notificacoes_ver on public.notificacoes for select to authenticated
  using (perfil_id = public.meu_perfil_id());

-- O estrategista lê o lead (e o histórico dele) dos próprios clientes.
create policy leads_ver_parceria on public.leads for select to authenticated
  using (exists (
    select 1 from public.parcerias pa
    where pa.lead_id = leads.id and pa.estrategista_id is not null
      and pa.estrategista_id = public.meu_perfil_id()));

-- 5. Quem recebe: o estrategista ativo (com login) com menos parcerias ativas;
-- empate, ordem alfabética.
create function public._escolher_estrategista()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.perfis p
  where p.papel = 'estrategista' and p.ativo and p.user_id is not null
  order by (select count(*) from public.parcerias pa
            where pa.estrategista_id = p.id and pa.status = 'ativa'), p.nome, p.id
  limit 1;
$$;
revoke execute on function public._escolher_estrategista() from public, anon, authenticated;

create function public._avisar(p_perfil uuid, p_parceria uuid, p_texto text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notificacoes (perfil_id, parceria_id, texto, link)
  select p_perfil, p_parceria, left(p_texto, 300), '/clientes/' || p_parceria
  where p_perfil is not null;
$$;
revoke execute on function public._avisar(uuid, uuid, text) from public, anon, authenticated;

create function public._avisar_admins(p_parceria uuid, p_texto text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notificacoes (perfil_id, parceria_id, texto, link)
  select id, p_parceria, left(p_texto, 300), '/clientes/' || p_parceria
  from public.perfis where papel = 'admin' and ativo;
$$;
revoke execute on function public._avisar_admins(uuid, text) from public, anon, authenticated;

-- 6. A venda vira parceria sozinha. Se a venda for desfeita, a parceria fica
-- "cancelada" (com o que já foi feito); se voltar a ser venda, reabre.
create function public._lead_vira_parceria()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parceria public.parcerias;
  v_est uuid;
  v_inicio date;
begin
  if new.status = 'venda' and (tg_op = 'INSERT' or old.status is distinct from 'venda') then
    select * into v_parceria from public.parcerias where lead_id = new.id;
    if found then
      if v_parceria.status = 'cancelada' then
        update public.parcerias set status = 'ativa', atualizado_em = now() where id = v_parceria.id;
        insert into public.parceria_eventos (parceria_id, tipo) values (v_parceria.id, 'reaberta');
        perform public._avisar(v_parceria.estrategista_id, v_parceria.id,
          'A venda de ' || new.nome || ' voltou a valer: a parceria foi reaberta.');
      end if;
      return new;
    end if;

    -- Uma escolha de cada vez, para duas vendas juntas não caírem na mesma pessoa.
    perform pg_advisory_xact_lock(hashtext('parcerias_atribuir'));
    v_est := public._escolher_estrategista();
    v_inicio := (coalesce(new.vendido_em, now()) at time zone 'America/Sao_Paulo')::date;
    insert into public.parcerias (lead_id, estrategista_id, inicio)
    values (new.id, v_est, v_inicio)
    returning * into v_parceria;
    insert into public.parceria_entregas (parceria_id, modelo_id, titulo, descricao, ordem, prazo)
    select v_parceria.id, m.id, m.titulo, m.descricao, m.ordem,
           case when m.prazo_dias is null then null else v_inicio + m.prazo_dias end
    from public.entrega_modelos m where m.ativo order by m.ordem;
    insert into public.parceria_eventos (parceria_id, tipo, detalhe)
    values (v_parceria.id, 'criada', jsonb_build_object('estrategista_id', v_est));
    if v_est is null then
      perform public._avisar_admins(v_parceria.id,
        'Venda de ' || new.nome || ' sem estrategista ativo para receber. Escolha quem cuida.');
    else
      perform public._avisar(v_est, v_parceria.id,
        'Novo cliente de parceria: ' || new.nome || '. Abra a ficha para começar as entregas.');
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'venda' and new.status <> 'venda' then
    update public.parcerias set status = 'cancelada', atualizado_em = now()
    where lead_id = new.id and status = 'ativa'
    returning * into v_parceria;
    if found then
      insert into public.parceria_eventos (parceria_id, tipo, detalhe)
      values (v_parceria.id, 'cancelada', jsonb_build_object('para_status', new.status));
      perform public._avisar(v_parceria.estrategista_id, v_parceria.id,
        'A venda de ' || new.nome || ' foi desfeita no CRM: a parceria ficou cancelada.');
    end if;
  end if;
  return new;
end $$;
revoke execute on function public._lead_vira_parceria() from public, anon, authenticated;

create trigger leads_vira_parceria
  after insert or update of status on public.leads
  for each row execute function public._lead_vira_parceria();

-- 7. Gravações (estrategista dono ou admin).
create function public._parceria_minha(p_parceria uuid, p_eu uuid)
returns public.parcerias
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.parcerias;
begin
  select * into v from public.parcerias where id = p_parceria;
  if not found then raise exception 'PARCERIA_INVALIDA'; end if;
  if not public.eh_admin() and v.estrategista_id is distinct from p_eu then raise exception 'SEM_PERMISSAO'; end if;
  return v;
end $$;
revoke execute on function public._parceria_minha(uuid, uuid) from public, anon, authenticated;

create function public.mudar_entrega(p_entrega uuid, p_status text, p_obs text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
  v_ent public.parceria_entregas;
  v_par public.parcerias;
begin
  select * into v_ent from public.parceria_entregas where id = p_entrega;
  if not found then raise exception 'ENTREGA_INVALIDA'; end if;
  v_par := public._parceria_minha(v_ent.parceria_id, v_eu);
  if v_par.status <> 'ativa' then raise exception 'PARCERIA_FECHADA'; end if;
  if p_status not in ('a_fazer', 'fazendo', 'feito') then raise exception 'STATUS'; end if;
  update public.parceria_entregas set
    status = p_status,
    observacao = left(coalesce(btrim(p_obs), observacao), 2000),
    feito_em = case when p_status = 'feito' then coalesce(feito_em, now()) end,
    atualizado_em = now(), atualizado_por = v_eu
  where id = p_entrega;
  if p_status is distinct from v_ent.status then
    insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
    values (v_ent.parceria_id, v_eu, 'entrega',
      jsonb_build_object('titulo', v_ent.titulo, 'de', v_ent.status, 'para', p_status));
  end if;
  update public.parcerias set atualizado_em = now() where id = v_ent.parceria_id;
end $$;

create function public.salvar_obs_parceria(p_parceria uuid, p_obs text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
  v_par public.parcerias := public._parceria_minha(p_parceria, v_eu);
begin
  update public.parcerias set observacao = left(coalesce(btrim(p_obs), ''), 4000), atualizado_em = now()
  where id = v_par.id;
end $$;

create function public.registrar_call_parceria(p_parceria uuid, p_dia date, p_estrategista uuid, p_assunto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
  v_par public.parcerias := public._parceria_minha(p_parceria, v_eu);
begin
  if p_dia is null then raise exception 'DIA'; end if;
  if coalesce(btrim(p_assunto), '') = '' then raise exception 'ASSUNTO'; end if;
  if p_estrategista is not null and not exists (
    select 1 from public.perfis where id = p_estrategista and papel in ('estrategista', 'admin')) then
    raise exception 'ESTRATEGISTA';
  end if;
  insert into public.parceria_calls (parceria_id, dia, estrategista_id, assunto, criado_por)
  values (v_par.id, p_dia, coalesce(p_estrategista, v_eu), left(btrim(p_assunto), 500), v_eu);
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (v_par.id, v_eu, 'call', jsonb_build_object('dia', p_dia));
end $$;

create function public.apagar_call_parceria(p_call uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
  v_par uuid;
begin
  select parceria_id into v_par from public.parceria_calls where id = p_call;
  if v_par is null then raise exception 'CALL_INVALIDA'; end if;
  perform public._parceria_minha(v_par, v_eu);
  delete from public.parceria_calls where id = p_call;
end $$;

-- Só o admin troca o estrategista e encerra ou reabre a parceria.
create function public.trocar_estrategista_parceria(p_parceria uuid, p_estrategista uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_par public.parcerias;
  v_nome text;
begin
  select * into v_par from public.parcerias where id = p_parceria;
  if not found then raise exception 'PARCERIA_INVALIDA'; end if;
  if not exists (select 1 from public.perfis where id = p_estrategista and papel = 'estrategista' and ativo) then
    raise exception 'ESTRATEGISTA';
  end if;
  if v_par.estrategista_id = p_estrategista then return; end if;
  update public.parcerias set estrategista_id = p_estrategista, atualizado_em = now() where id = p_parceria;
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (p_parceria, v_eu, 'troca',
    jsonb_build_object('de', v_par.estrategista_id, 'para', p_estrategista));
  select l.nome into v_nome from public.leads l where l.id = v_par.lead_id;
  perform public._avisar(p_estrategista, p_parceria,
    'Você passou a cuidar da parceria de ' || coalesce(v_nome, 'um cliente') || '.');
end $$;

create function public.mudar_status_parceria(p_parceria uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_antes text;
begin
  if p_status not in ('ativa', 'encerrada') then raise exception 'STATUS'; end if;
  select status into v_antes from public.parcerias where id = p_parceria;
  if v_antes is null then raise exception 'PARCERIA_INVALIDA'; end if;
  if v_antes = 'cancelada' then raise exception 'PARCERIA_CANCELADA'; end if;
  update public.parcerias set status = p_status, atualizado_em = now() where id = p_parceria;
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (p_parceria, v_eu, p_status, jsonb_build_object('de', v_antes));
end $$;

-- Avisos: cada um marca os próprios como lidos (todos, ou os de uma parceria).
create function public.marcar_notificacoes_lidas(p_parceria uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notificacoes set lida_em = now()
  where perfil_id = public.meu_perfil_id() and lida_em is null
    and (p_parceria is null or parceria_id = p_parceria);
$$;

-- Nomes para a ficha: quem aparece na parceria (SDR, closer, estrategistas,
-- quem mexeu) e os estrategistas ativos (para registrar uma call).
create function public.pessoas_da_parceria(p_parceria uuid)
returns table (id uuid, nome text, papel text, ativo boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nome, p.papel, p.ativo from public.perfis p
  where public._pode_ver_parceria(p_parceria) and (
    (p.papel = 'estrategista' and p.ativo)
    or p.id in (
      select unnest(array[l.sdr_id, l.sdr_origem_id, l.closer_id, pa.estrategista_id])
      from public.parcerias pa join public.leads l on l.id = pa.lead_id where pa.id = p_parceria
      union select quem from public.lead_eventos le join public.parcerias pa on pa.lead_id = le.lead_id where pa.id = p_parceria
      union select quem from public.parceria_eventos where parceria_id = p_parceria
      union select atualizado_por from public.parceria_entregas where parceria_id = p_parceria
      union select estrategista_id from public.parceria_calls where parceria_id = p_parceria))
  order by p.nome;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'mudar_entrega(uuid, text, text)', 'salvar_obs_parceria(uuid, text)',
    'registrar_call_parceria(uuid, date, uuid, text)', 'apagar_call_parceria(uuid)',
    'trocar_estrategista_parceria(uuid, uuid)', 'mudar_status_parceria(uuid, text)',
    'marcar_notificacoes_lidas(uuid)', 'pessoas_da_parceria(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
