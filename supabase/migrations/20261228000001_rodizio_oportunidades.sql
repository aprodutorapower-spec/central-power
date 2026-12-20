-- Avisos de oportunidade do rodízio (Ricardo, 20/12/2026): quando o mês de um
-- cliente começa (ou falta até 7 dias) e ninguém assumiu a call, cada pessoa
-- que pode assumir pelas regras recebe um aviso, uma vez só. Roda na rotina da
-- manhã (/api/cron/entrega). Mesmo critério de `oportunidades` em lib/rodizio.ts.

create table public.rodizio_avisos (
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  mes smallint not null,
  perfil_id uuid not null references public.perfis (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (parceria_id, mes, perfil_id)
);
alter table public.rodizio_avisos enable row level security;
revoke all on public.rodizio_avisos from anon, authenticated;

-- A pessoa pode entrar no mês? (mesmas regras de assumir_call_rodizio, sem a do mês passado)
create function public._rodizio_pode(p_parceria uuid, p_titular uuid, p_mes int, p_pessoa uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_antes int := 0;
  v_depois int := 0;
  v_m int;
begin
  if p_mes not between 4 and 12 then return false; end if;
  if exists (select 1 from public.rodizio_calls where parceria_id = p_parceria and mes = p_mes and estrategista_id = p_pessoa) then
    return false;
  end if;
  if (select count(*) from public.rodizio_calls where parceria_id = p_parceria and mes = p_mes) >= 2 then return false; end if;
  v_m := p_mes - 1;
  while v_m >= 1 and public._rodizio_ocupa(p_parceria, p_titular, v_m, p_pessoa) loop
    v_antes := v_antes + 1; v_m := v_m - 1;
  end loop;
  v_m := p_mes + 1;
  while v_m <= 12 and public._rodizio_ocupa(p_parceria, p_titular, v_m, p_pessoa) loop
    v_depois := v_depois + 1; v_m := v_m + 1;
  end loop;
  return v_antes + 1 + v_depois <= 2;
end;
$$;

create function public.avisos_do_rodizio()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje date := public.hoje_sp();
  v_n int := 0;
  r record;
  v_janela daterange;
begin
  for r in
    select pa.id, pa.estrategista_id, pa.inicio, coalesce(l.nome, pa.cliente_nome, 'Cliente') as nome, m.mes, pe.id as pessoa
    from public.parcerias pa
    left join public.leads l on l.id = pa.lead_id
    cross join generate_series(4, 12) as m(mes)
    cross join public.perfis pe
    where pa.status = 'ativa'
      and pe.ativo and pe.faz_rodizio and pe.papel in ('admin', 'estrategista')
      and lower(public._rodizio_janela(pa.inicio, m.mes)) - 7 <= v_hoje
      and upper(public._rodizio_janela(pa.inicio, m.mes)) > v_hoje
      and not exists (select 1 from public.rodizio_calls c where c.parceria_id = pa.id and c.mes = m.mes)
      and not exists (select 1 from public.rodizio_avisos a where a.parceria_id = pa.id and a.mes = m.mes and a.perfil_id = pe.id)
  loop
    if public._rodizio_pode(r.id, r.estrategista_id, r.mes, r.pessoa) then
      v_janela := public._rodizio_janela(r.inicio, r.mes);
      insert into public.notificacoes (perfil_id, parceria_id, texto, link)
      values (r.pessoa, r.id,
              left(format('Call do rodízio em aberto: %s, mês %s (de %s a %s). Você pode assumir em Rodízio de calls.',
                          r.nome, r.mes, to_char(lower(v_janela), 'DD/MM'), to_char(upper(v_janela) - 1, 'DD/MM')), 300),
              '/rodizio');
      insert into public.rodizio_avisos (parceria_id, mes, perfil_id) values (r.id, r.mes, r.pessoa);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public._rodizio_pode(uuid, uuid, int, uuid) from public, anon, authenticated;
revoke execute on function public.avisos_do_rodizio() from public, anon, authenticated;
grant execute on function public.avisos_do_rodizio() to service_role;
