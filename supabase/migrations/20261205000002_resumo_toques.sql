-- Contagem de toques por SDR, dia e tipo, para o histórico da Rotina das SDRs
-- (somar no banco evita o limite de mil linhas por consulta). Roda com as
-- regras de quem chama: cada um só conta o que já pode ver.
create function public.resumo_toques(p_desde date)
returns table (sdr_id uuid, dia date, tipo text, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.sdr_id, t.dia, t.tipo, count(*)
  from public.toques t
  where t.dia >= p_desde
  group by t.sdr_id, t.dia, t.tipo;
$$;

revoke execute on function public.resumo_toques(date) from public, anon;
grant execute on function public.resumo_toques(date) to authenticated;
