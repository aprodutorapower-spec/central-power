-- Parcerias, etapa A (05/12/2026): papéis da equipe de vendas, toques das SDRs
-- e checklist do dia. Vem do Power Desk do Haron, refeito do zero na Central.
-- Só acrescenta objetos; a única regra antiga que muda é a de criar expert,
-- que passa a exigir o papel de estrategista (antes bastava estar logado).

-- 1. Papéis novos. Uma pessoa tem um papel só.
alter table public.perfis drop constraint perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check
  check (papel in ('admin', 'estrategista', 'sdr', 'closer', 'gerente', 'financeiro'));

-- Papel de quem está logado (nulo se o acesso foi desativado).
create function public.meu_papel()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select papel from public.perfis
  where user_id = (select auth.uid()) and ativo;
$$;

-- Quem acompanha a operação de vendas: admin e gerente.
create function public.eh_gestao_vendas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.meu_papel() in ('admin', 'gerente'), false);
$$;

-- "Hoje" é sempre o dia em São Paulo.
create function public.hoje_sp()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

revoke execute on function public.meu_papel() from public, anon;
revoke execute on function public.eh_gestao_vendas() from public, anon;
grant execute on function public.meu_papel() to authenticated;
grant execute on function public.eh_gestao_vendas() to authenticated;

-- 2. Experts continuam só de estrategista e admin: SDR, closer e gerente não
-- cadastram expert nem lançamento.
drop policy experts_inserir on public.experts;
create policy experts_inserir on public.experts
  for insert to authenticated
  with check (
    public.eh_admin()
    or (public.meu_papel() = 'estrategista' and estrategista_id = public.meu_perfil_id())
  );

-- O gerente enxerga os nomes da equipe de vendas (não os estrategistas).
create policy perfis_ver_equipe on public.perfis
  for select to authenticated
  using (public.eh_gestao_vendas() and papel in ('sdr', 'closer', 'gerente'));

-- 3. Toques: cada clique da SDR (abordagem fria, quente, follow-up, conversão).
-- "agendamento" fica reservado para o agendamento de call (etapa B), que não
-- nasce deste botão e não pode ser desfeito por ele.
create table public.toques (
  id bigint generated always as identity primary key,
  sdr_id uuid not null references public.perfis (id) on delete restrict,
  tipo text not null
    check (tipo in ('fria', 'quente', 'follow', 'conversao', 'agendamento')),
  criado_em timestamptz not null default now(),
  dia date generated always as ((criado_em at time zone 'America/Sao_Paulo')::date) stored
);
create index toques_sdr_dia_idx on public.toques (sdr_id, dia);
create index toques_dia_idx on public.toques (dia);

alter table public.toques enable row level security;
revoke all on public.toques from anon;

create policy toques_ver on public.toques
  for select to authenticated
  using (sdr_id = public.meu_perfil_id() or public.eh_gestao_vendas());

-- Só a própria SDR registra, só "agora" (sem toque com data passada).
create policy toques_inserir on public.toques
  for insert to authenticated
  with check (
    public.meu_papel() = 'sdr'
    and sdr_id = public.meu_perfil_id()
    and tipo in ('fria', 'quente', 'follow', 'conversao')
    and criado_em between now() - interval '1 minute' and now() + interval '1 minute'
  );

-- "Desfazer o último toque": só os de hoje, só os próprios, nunca agendamento.
create policy toques_desfazer on public.toques
  for delete to authenticated
  using (
    sdr_id = public.meu_perfil_id()
    and tipo <> 'agendamento'
    and dia = public.hoje_sp()
  );

-- 4. Checklist do dia: item marcado = feito. Dia anterior fica travado.
create table public.checklist_marcas (
  sdr_id uuid not null references public.perfis (id) on delete restrict,
  dia date not null,
  item text not null check (char_length(item) between 1 and 40),
  marcado_em timestamptz not null default now(),
  primary key (sdr_id, dia, item)
);

alter table public.checklist_marcas enable row level security;
revoke all on public.checklist_marcas from anon;

create policy checklist_ver on public.checklist_marcas
  for select to authenticated
  using (sdr_id = public.meu_perfil_id() or public.eh_gestao_vendas());

create policy checklist_marcar on public.checklist_marcas
  for insert to authenticated
  with check (
    public.meu_papel() = 'sdr'
    and sdr_id = public.meu_perfil_id()
    and dia = public.hoje_sp()
  );

create policy checklist_desmarcar on public.checklist_marcas
  for delete to authenticated
  using (sdr_id = public.meu_perfil_id() and dia = public.hoje_sp());
