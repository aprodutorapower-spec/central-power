-- Dossiê do cliente de parceria (Ricardo, 15/12/2026, a partir da "Página de
-- insumos" do Marco). Todo mundo da equipe lê (admin, estrategistas, closers e
-- SDRs), para ninguém precisar pedir informação a outro; quem escreve é o
-- titular, o apoio e o admin. Os acessos (logins do cliente) só o titular, o
-- apoio e o admin enxergam.
--
-- As perguntas padrão (P01 a P23) e os campos da síntese ficam em lib/dossie.ts;
-- aqui só ficam as respostas. Pergunta extra criada pelo estrategista guarda o
-- próprio texto em `pergunta`.

create function public._eh_equipe()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.meu_papel() is not null;
$$;
revoke execute on function public._eh_equipe() from public, anon;
grant execute on function public._eh_equipe() to authenticated;

-- 1. Ficha e síntese (uma linha por cliente).
create table public.dossies (
  parceria_id uuid primary key references public.parcerias (id) on delete cascade,
  arroba text not null default '' check (char_length(arroba) <= 200),
  nicho text not null default '' check (char_length(nicho) <= 500),
  modelo_parceria text not null default '' check (char_length(modelo_parceria) <= 500),
  posicionamento text not null default '' check (char_length(posicionamento) <= 20000),
  publico text not null default '' check (char_length(publico) <= 20000),
  diferenciais text not null default '' check (char_length(diferenciais) <= 20000),
  historia text not null default '' check (char_length(historia) <= 20000),
  produto text not null default '' check (char_length(produto) <= 20000),
  pilares text not null default '' check (char_length(pilares) <= 20000),
  ganchos text not null default '' check (char_length(ganchos) <= 20000),
  atencao text not null default '' check (char_length(atencao) <= 20000),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null default public.meu_perfil_id()
);

-- 2. Banco de perguntas: uma linha por pergunta respondida (ou extra).
create table public.dossie_respostas (
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  codigo text not null check (codigo ~ '^P[0-9]{2,3}$'),
  secao text not null check (secao in ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H')),
  pergunta text check (char_length(pergunta) between 1 and 500),
  status text not null default 'sem_resposta' check (status in ('respondida', 'parcial', 'sem_resposta', 'divergencia')),
  fonte text not null default '' check (char_length(fonte) <= 200),
  usos text[] not null default '{}' check (usos <@ array['estrategia', 'pagina', 'escopo', 'playbook', 'conteudo']),
  resposta text not null default '' check (char_length(resposta) <= 20000),
  trechos text not null default '' check (char_length(trechos) <= 10000),
  observacoes text not null default '' check (char_length(observacoes) <= 10000),
  followup text not null default '' check (char_length(followup) <= 2000),
  followup_status text not null default 'aberta' check (followup_status in ('aberta', 'enviada', 'resolvida')),
  transcricao text not null default '' check (char_length(transcricao) <= 100000),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid references public.perfis (id) on delete set null default public.meu_perfil_id(),
  primary key (parceria_id, codigo)
);

-- 3. Registro de fontes (F1, F2…).
create table public.dossie_fontes (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  codigo text not null check (codigo ~ '^F[0-9]{1,3}$'),
  dia date,
  tipo text not null default '' check (char_length(tipo) <= 100),
  local text not null default '' check (char_length(local) <= 1000),
  perguntas text not null default '' check (char_length(perguntas) <= 500),
  criado_em timestamptz not null default now(),
  unique (parceria_id, codigo)
);

-- 4. Campos livres: anotações, links e o que mais o estrategista descobrir.
create table public.dossie_notas (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  titulo text not null default '' check (char_length(titulo) <= 200),
  texto text not null default '' check (char_length(texto) <= 20000),
  criado_por uuid references public.perfis (id) on delete set null default public.meu_perfil_id(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index dossie_notas_parceria_idx on public.dossie_notas (parceria_id, criado_em);

-- 5. Acessos do cliente: só titular, apoio e admin.
create table public.dossie_acessos (
  parceria_id uuid primary key references public.parcerias (id) on delete cascade,
  texto text not null default '' check (char_length(texto) <= 10000),
  atualizado_em timestamptz not null default now()
);

alter table public.dossies enable row level security;
alter table public.dossie_respostas enable row level security;
alter table public.dossie_fontes enable row level security;
alter table public.dossie_notas enable row level security;
alter table public.dossie_acessos enable row level security;

create policy dossies_ver on public.dossies for select to authenticated using (public._eh_equipe());
create policy dossies_inserir on public.dossies for insert to authenticated with check (public._pode_ver_parceria(parceria_id));
create policy dossies_mudar on public.dossies for update to authenticated
  using (public._pode_ver_parceria(parceria_id)) with check (public._pode_ver_parceria(parceria_id));

create policy dossie_respostas_ver on public.dossie_respostas for select to authenticated using (public._eh_equipe());
create policy dossie_respostas_inserir on public.dossie_respostas for insert to authenticated with check (public._pode_ver_parceria(parceria_id));
create policy dossie_respostas_mudar on public.dossie_respostas for update to authenticated
  using (public._pode_ver_parceria(parceria_id)) with check (public._pode_ver_parceria(parceria_id));
create policy dossie_respostas_apagar on public.dossie_respostas for delete to authenticated using (public._pode_ver_parceria(parceria_id));

create policy dossie_fontes_ver on public.dossie_fontes for select to authenticated using (public._eh_equipe());
create policy dossie_fontes_inserir on public.dossie_fontes for insert to authenticated with check (public._pode_ver_parceria(parceria_id));
create policy dossie_fontes_mudar on public.dossie_fontes for update to authenticated
  using (public._pode_ver_parceria(parceria_id)) with check (public._pode_ver_parceria(parceria_id));
create policy dossie_fontes_apagar on public.dossie_fontes for delete to authenticated using (public._pode_ver_parceria(parceria_id));

create policy dossie_notas_ver on public.dossie_notas for select to authenticated using (public._eh_equipe());
create policy dossie_notas_inserir on public.dossie_notas for insert to authenticated with check (public._pode_ver_parceria(parceria_id));
create policy dossie_notas_mudar on public.dossie_notas for update to authenticated
  using (public._pode_ver_parceria(parceria_id)) with check (public._pode_ver_parceria(parceria_id));
create policy dossie_notas_apagar on public.dossie_notas for delete to authenticated using (public._pode_ver_parceria(parceria_id));

create policy dossie_acessos_ver on public.dossie_acessos for select to authenticated using (public._pode_ver_parceria(parceria_id));
create policy dossie_acessos_inserir on public.dossie_acessos for insert to authenticated with check (public._pode_ver_parceria(parceria_id));
create policy dossie_acessos_mudar on public.dossie_acessos for update to authenticated
  using (public._pode_ver_parceria(parceria_id)) with check (public._pode_ver_parceria(parceria_id));

grant select, insert, update on public.dossies, public.dossie_acessos to authenticated;
grant select, insert, update, delete on public.dossie_respostas, public.dossie_fontes, public.dossie_notas to authenticated;

-- 6. Cabeçalho do dossiê: cliente, responsáveis e a venda, para toda a equipe
-- (closer e SDR não leem parcerias nem leads de outros pela tabela).
create function public.dossie_do_cliente(p_parceria uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public._eh_equipe() then null else (
    select jsonb_build_object(
      'id', pa.id,
      'nome', coalesce(l.nome, pa.cliente_nome),
      'whatsapp', coalesce(l.whatsapp, pa.cliente_whatsapp),
      'instagram', coalesce(l.instagram, ''),
      'email', coalesce(l.email, ''),
      'status', pa.status,
      'inicio', pa.inicio,
      'antigo', pa.antigo,
      'objetivo', pa.objetivo,
      'observacao', pa.observacao,
      'titular', t.nome,
      'apoio', a.nome,
      'origem', l.origem,
      'sdr', s.nome,
      'closer', c.nome,
      'obs_sdr', coalesce(l.observacao, ''),
      'obs_closer', coalesce(l.obs_closer, ''),
      'vendido_em', l.vendido_em,
      'venda', l.venda,
      'lead_id', l.id,
      'pode_editar', public._pode_ver_parceria(pa.id))
    from public.parcerias pa
    left join public.leads l on l.id = pa.lead_id
    left join public.perfis t on t.id = pa.estrategista_id
    left join public.perfis a on a.id = pa.apoio_id
    left join public.perfis s on s.id = l.sdr_origem_id
    left join public.perfis c on c.id = l.closer_id
    where pa.id = p_parceria) end;
$$;
revoke execute on function public.dossie_do_cliente(uuid) from public, anon;
grant execute on function public.dossie_do_cliente(uuid) to authenticated;

-- 7. Lista de todos os clientes com dossiê (toda parceria tem um).
create function public.dossies_da_equipe()
returns table (id uuid, nome text, status text, inicio date, titular text, apoio text, atualizado_em timestamptz, lead_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select pa.id, coalesce(l.nome, pa.cliente_nome), pa.status, pa.inicio, t.nome, a.nome, d.atualizado_em, pa.lead_id
  from public.parcerias pa
  left join public.leads l on l.id = pa.lead_id
  left join public.perfis t on t.id = pa.estrategista_id
  left join public.perfis a on a.id = pa.apoio_id
  left join public.dossies d on d.parceria_id = pa.id
  where public._eh_equipe()
  order by (pa.status = 'ativa') desc, coalesce(l.nome, pa.cliente_nome);
$$;
revoke execute on function public.dossies_da_equipe() from public, anon;
grant execute on function public.dossies_da_equipe() to authenticated;
