-- Entregas extras (overdelivery), pedido do Ricardo em 07/12/2026: o
-- estrategista registra o que fez a mais por cliente de parceria, para medir o
-- overdelivery de cada parceria. Quem vê o cliente vê os extras; quem pode
-- mexer no cliente (titular, apoio ou admin) registra e apaga. Gravação só por
-- função; sem acesso anônimo.

create table public.parceria_extras (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  dia date not null,
  descricao text not null check (char_length(descricao) between 1 and 500),
  minutos int check (minutos is null or minutos between 1 and 6000),
  feito_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now()
);
create index parceria_extras_idx on public.parceria_extras (parceria_id, dia);

alter table public.parceria_extras enable row level security;
revoke all on public.parceria_extras from anon, authenticated;
grant select on public.parceria_extras to authenticated;
create policy parceria_extras_ver on public.parceria_extras for select to authenticated
  using (public._pode_ver_parceria(parceria_id));

create function public.registrar_extra(p_parceria uuid, p_dia date, p_descricao text, p_minutos int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
  v_par public.parcerias := public._parceria_minha(p_parceria, v_eu);
begin
  if p_dia is null or p_dia > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'DIA'; end if;
  if coalesce(btrim(p_descricao), '') = '' then raise exception 'ASSUNTO'; end if;
  if p_minutos is not null and (p_minutos < 1 or p_minutos > 6000) then raise exception 'MINUTOS'; end if;
  insert into public.parceria_extras (parceria_id, dia, descricao, minutos, feito_por)
  values (v_par.id, p_dia, left(btrim(p_descricao), 500), p_minutos, v_eu);
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (v_par.id, v_eu, 'extra', jsonb_build_object('descricao', left(btrim(p_descricao), 120)));
end $$;

create function public.apagar_extra(p_extra uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
  v_par uuid;
begin
  select parceria_id into v_par from public.parceria_extras where id = p_extra;
  if v_par is null then raise exception 'EXTRA_INVALIDO'; end if;
  perform public._parceria_minha(v_par, v_eu);
  delete from public.parceria_extras where id = p_extra;
end $$;

revoke execute on function public.registrar_extra(uuid, date, text, int) from public, anon;
grant execute on function public.registrar_extra(uuid, date, text, int) to authenticated;
revoke execute on function public.apagar_extra(uuid) from public, anon;
grant execute on function public.apagar_extra(uuid) to authenticated;
