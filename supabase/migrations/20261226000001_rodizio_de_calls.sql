-- Rodízio de calls dos clientes de parceria (Ricardo, 20/12/2026).
-- Do 4º ao 12º mês depois da venda, o cliente faz call com estrategistas
-- variados. Regras (iguais às de lib/rodizio.ts; mudar nos dois):
-- - no máximo 2 calls no mês (o contrato prevê 1; a 2ª só se o expert pedir);
-- - nunca 2 calls no mesmo mês com o mesmo estrategista;
-- - a mesma pessoa não faz 3 meses seguidos (2 seguidos pode);
-- - os meses 1 a 3 contam como do titular (implementação).
-- Quem faz as calls: perfis marcados com faz_rodizio (o admin escolhe).

alter table public.perfis add column faz_rodizio boolean not null default false;
-- Os três que o Ricardo indicou em 20/12/2026: Haron, Alexandre e Marco.
update public.perfis set faz_rodizio = true
where id in ('bb374652-e182-4b4e-a965-9e983878d94b', '583c7d60-73fe-4360-9e9f-adcddf056569', '27ff5cd8-ce7a-42d2-ac0f-f0ea23d2eaee');

create table public.rodizio_calls (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  mes smallint not null check (mes between 4 and 12),
  estrategista_id uuid references public.perfis (id) on delete set null,
  status text not null default 'assumida' check (status in ('assumida', 'feita')),
  dia date,
  indicacoes boolean not null default false,
  assunto text not null default '' check (char_length(assunto) <= 500),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  feito_por uuid references public.perfis (id) on delete set null,
  feito_em timestamptz,
  unique (parceria_id, mes, estrategista_id),
  check (status = 'assumida' or dia is not null)
);
create index rodizio_calls_parceria_idx on public.rodizio_calls (parceria_id, mes);
create index rodizio_calls_estrategista_idx on public.rodizio_calls (estrategista_id, dia);

alter table public.rodizio_calls enable row level security;
revoke all on public.rodizio_calls from anon, authenticated;
grant select on public.rodizio_calls to authenticated;
-- Estrategistas e admins veem o rodízio de todos os clientes (precisam ver onde
-- podem entrar). Gravação só pelas funções abaixo.
create policy rodizio_calls_ver on public.rodizio_calls for select to authenticated
  using (public.meu_papel() in ('admin', 'estrategista'));

create function public._rodizio_janela(p_inicio date, p_mes int)
returns daterange
language sql
immutable
set search_path = ''
as $$
  select daterange((p_inicio + make_interval(months => p_mes - 1))::date,
                   (p_inicio + make_interval(months => p_mes))::date, '[)');
$$;

create function public._rodizio_ocupa(p_parceria uuid, p_titular uuid, p_mes int, p_pessoa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (p_mes between 1 and 3 and p_pessoa = p_titular)
    or exists (select 1 from public.rodizio_calls
               where parceria_id = p_parceria and mes = p_mes and estrategista_id = p_pessoa);
$$;

-- Clientes ativos para a tela (estrategista não lê parcerias dos outros).
create function public.rodizio_clientes()
returns table (id uuid, nome text, titular_id uuid, inicio date)
language sql
stable
security definer
set search_path = ''
as $$
  select pa.id, coalesce(l.nome, pa.cliente_nome, 'Cliente'), pa.estrategista_id, pa.inicio
  from public.parcerias pa
  left join public.leads l on l.id = pa.lead_id
  where pa.status = 'ativa' and public.meu_papel() in ('admin', 'estrategista')
  order by pa.inicio, 2;
$$;

-- Estrategistas e admins ativos, com a marca de quem faz as calls.
create function public.rodizio_pessoas()
returns table (id uuid, nome text, papel text, faz boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nome, p.papel, p.faz_rodizio
  from public.perfis p
  where p.ativo and p.papel in ('admin', 'estrategista') and public.meu_papel() in ('admin', 'estrategista')
  order by p.nome;
$$;

create function public.assumir_call_rodizio(p_parceria uuid, p_mes int, p_estrategista uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public.meu_perfil_id();
  v_admin boolean := coalesce(public.meu_papel() = 'admin', false);
  v_quem uuid := coalesce(p_estrategista, v_eu);
  v_pa public.parcerias;
  v_nome text;
  v_quem_nome text;
  v_antes int := 0;
  v_depois int := 0;
  v_m int;
  v_id uuid;
begin
  if public.meu_papel() not in ('admin', 'estrategista') or (v_quem <> v_eu and not v_admin) then
    raise exception 'RODIZIO_SEM_PERMISSAO';
  end if;
  if not exists (select 1 from public.perfis where id = v_quem and ativo and faz_rodizio
                 and papel in ('admin', 'estrategista')) then
    raise exception 'RODIZIO_NAO_FAZ';
  end if;
  select * into v_pa from public.parcerias where id = p_parceria and status = 'ativa' for update;
  if not found then raise exception 'RODIZIO_CLIENTE'; end if;
  if p_mes not between 4 and 12 then raise exception 'RODIZIO_MES'; end if;
  if not v_admin and upper(public._rodizio_janela(v_pa.inicio, p_mes)) <= public.hoje_sp() then
    raise exception 'RODIZIO_PASSOU';
  end if;
  if exists (select 1 from public.rodizio_calls where parceria_id = p_parceria and mes = p_mes and estrategista_id = v_quem) then
    raise exception 'RODIZIO_REPETIDO';
  end if;
  if (select count(*) from public.rodizio_calls where parceria_id = p_parceria and mes = p_mes) >= 2 then
    raise exception 'RODIZIO_CHEIO';
  end if;
  v_m := p_mes - 1;
  while v_m >= 1 and public._rodizio_ocupa(p_parceria, v_pa.estrategista_id, v_m, v_quem) loop
    v_antes := v_antes + 1; v_m := v_m - 1;
  end loop;
  v_m := p_mes + 1;
  while v_m <= 12 and public._rodizio_ocupa(p_parceria, v_pa.estrategista_id, v_m, v_quem) loop
    v_depois := v_depois + 1; v_m := v_m + 1;
  end loop;
  if v_antes + 1 + v_depois > 2 then raise exception 'RODIZIO_SEGUIDOS'; end if;

  insert into public.rodizio_calls (parceria_id, mes, estrategista_id, criado_por)
  values (p_parceria, p_mes, v_quem, v_eu) returning id into v_id;

  select coalesce(l.nome, v_pa.cliente_nome, 'Cliente') into v_nome from public.leads l where l.id = v_pa.lead_id;
  v_nome := coalesce(v_nome, v_pa.cliente_nome, 'Cliente');
  select nome into v_quem_nome from public.perfis where id = v_quem;
  if v_quem <> v_eu then
    insert into public.notificacoes (perfil_id, parceria_id, texto, link)
    values (v_quem, p_parceria, left(format('Você ficou com a call do mês %s de %s no rodízio.', p_mes, v_nome), 300), '/rodizio');
  end if;
  if v_pa.estrategista_id is not null and v_pa.estrategista_id not in (v_quem, v_eu) then
    insert into public.notificacoes (perfil_id, parceria_id, texto, link)
    values (v_pa.estrategista_id, p_parceria,
            left(format('%s vai fazer a call do mês %s de %s.', v_quem_nome, p_mes, v_nome), 300), '/rodizio');
  end if;
  return v_id;
end;
$$;

-- Tirar a call: quem assumiu (enquanto não foi feita) ou o admin.
create function public.desistir_call_rodizio(p_call uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rodizio_calls;
  v_admin boolean := coalesce(public.meu_papel() = 'admin', false);
begin
  select * into v_c from public.rodizio_calls where id = p_call;
  if not found then return; end if;
  if not v_admin then
    if v_c.estrategista_id is distinct from public.meu_perfil_id() then raise exception 'RODIZIO_SEM_PERMISSAO'; end if;
    if v_c.status = 'feita' then raise exception 'RODIZIO_JA_FEITA'; end if;
  end if;
  delete from public.rodizio_calls where id = p_call;
end;
$$;

-- Marcar como feita (ou corrigir): quem assumiu ou o admin.
create function public.concluir_call_rodizio(p_call uuid, p_dia date, p_indicacoes boolean, p_assunto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rodizio_calls;
  v_inicio date;
  v_admin boolean := coalesce(public.meu_papel() = 'admin', false);
begin
  select * into v_c from public.rodizio_calls where id = p_call;
  if not found then raise exception 'RODIZIO_SEM_PERMISSAO'; end if;
  if not v_admin and v_c.estrategista_id is distinct from public.meu_perfil_id() then
    raise exception 'RODIZIO_SEM_PERMISSAO';
  end if;
  if p_dia is null or p_dia > public.hoje_sp() then raise exception 'RODIZIO_DIA_FUTURO'; end if;
  select inicio into v_inicio from public.parcerias where id = v_c.parceria_id;
  if not v_admin and not (p_dia <@ public._rodizio_janela(v_inicio, v_c.mes)) then
    raise exception 'RODIZIO_FORA_DO_MES';
  end if;
  update public.rodizio_calls
  set status = 'feita', dia = p_dia, indicacoes = coalesce(p_indicacoes, false),
      assunto = left(coalesce(trim(p_assunto), ''), 500), feito_por = public.meu_perfil_id(), feito_em = now()
  where id = p_call;
end;
$$;

-- Quem faz as calls do rodízio: só o admin escolhe.
create function public.definir_faz_rodizio(p_perfil uuid, p_faz boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.eh_admin() then raise exception 'RODIZIO_SEM_PERMISSAO'; end if;
  update public.perfis set faz_rodizio = coalesce(p_faz, false)
  where id = p_perfil and papel in ('admin', 'estrategista');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['_rodizio_janela(date, int)', '_rodizio_ocupa(uuid, uuid, int, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['rodizio_clientes()', 'rodizio_pessoas()', 'assumir_call_rodizio(uuid, int, uuid)',
    'desistir_call_rodizio(uuid)', 'concluir_call_rodizio(uuid, date, boolean, text)', 'definir_faz_rodizio(uuid, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
