-- Minhas tarefas (Ricardo, 15/12/2026, a partir do pedido do Marco): cada
-- estrategista vê numa tela só o que precisa fazer (entregas e linha do tempo
-- das parcerias, checkpoints dos lançamentos) e cria as próprias tarefas.
-- As tarefas que vêm da Central não são gravadas aqui: a tela lê das tabelas
-- de origem. Esta tabela guarda só as tarefas criadas à mão, e cada pessoa
-- enxerga somente as suas (nem o admin vê as dos outros).

create table public.tarefas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public.meu_perfil_id() references public.perfis (id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 200),
  descricao text not null default '' check (char_length(descricao) <= 4000),
  prazo date,
  status text not null default 'a_fazer' check (status in ('a_fazer', 'fazendo', 'feito')),
  -- Projeto opcional: um cliente de parceria ou um lançamento.
  parceria_id uuid references public.parcerias (id) on delete set null,
  lancamento_id uuid references public.lancamentos (id) on delete set null,
  feito_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (parceria_id is null or lancamento_id is null)
);
create index tarefas_dono_idx on public.tarefas (dono_id, status, prazo);

alter table public.tarefas enable row level security;
revoke all on public.tarefas from anon;

create policy tarefas_minhas_ver on public.tarefas for select to authenticated
  using (dono_id = public.meu_perfil_id());
create policy tarefas_minhas_criar on public.tarefas for insert to authenticated
  with check (dono_id = public.meu_perfil_id());
create policy tarefas_minhas_mudar on public.tarefas for update to authenticated
  using (dono_id = public.meu_perfil_id()) with check (dono_id = public.meu_perfil_id());
create policy tarefas_minhas_apagar on public.tarefas for delete to authenticated
  using (dono_id = public.meu_perfil_id());
