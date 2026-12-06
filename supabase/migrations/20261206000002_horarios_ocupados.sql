-- Parcerias, etapa B (06/12/2026): horários já ocupados das closers num dia,
-- para a SDR escolher um horário livre antes de agendar. Devolve só closer e
-- horário (sem nome do lead nem SDR), porque a SDR não lê leads das outras.
-- Até a agenda da etapa C chegar, a SDR digita o horário e o banco confere.
create function public.horarios_ocupados(p_dia date)
returns table (closer_id uuid, inicio timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.closer_id, l.inicio
  from public.leads l
  where l.status = 'agendado'
    and (l.inicio at time zone 'America/Sao_Paulo')::date = p_dia
    and public.meu_papel() in ('admin', 'sdr', 'closer')
    and exists (select 1 from public.perfis p
                where p.user_id = (select auth.uid()) and p.ativo)
  order by l.inicio;
$$;
revoke execute on function public.horarios_ocupados(date) from public, anon;
grant execute on function public.horarios_ocupados(date) to authenticated;
