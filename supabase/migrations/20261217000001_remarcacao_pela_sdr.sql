-- Remarcação a pedido do lead, pela SDR (Ricardo, 07/12/2026: "as vezes os
-- leads pedem e preciso que nossas SDRs consigam fazer isso diretamente pelo
-- sistema, já refletindo na agenda do Google").
-- 1. remarcar_call passa a aceitar a call cujo horário já passou, enquanto a
--    closer não registrou nada (o lead avisa em cima da hora que não vai dar).
-- 2. pedir_remarcacao: o lead pediu para mudar, mas ainda não escolheu outro
--    horário. A call sai da agenda da closer (o site apaga o evento do Google)
--    e volta para "Calls para marcar" da SDR.

create or replace function public.remarcar_call(p_lead uuid, p_closer uuid, p_inicio timestamptz, p_motivo text)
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
  if v_lead.id is null or v_lead.status <> 'agendado' then
    raise exception 'LEAD_INVALIDO';
  end if;
  perform public._conferir_horario(v_eu, p_closer, p_inicio, p_lead);
  update public.leads set closer_id = p_closer, inicio = p_inicio, atualizado_em = now() where id = p_lead;
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (p_lead, v_eu, 'remarcou', 'agendado', 'agendado', jsonb_build_object(
    'de_closer_id', v_lead.closer_id, 'de_inicio', v_lead.inicio,
    'closer_id', p_closer, 'inicio', p_inicio, 'motivo', left(coalesce(p_motivo, ''), 300)));
end $$;

create function public.pedir_remarcacao(p_lead uuid, p_motivo text)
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
  if v_lead.id is null or v_lead.status <> 'agendado' then
    raise exception 'LEAD_INVALIDO';
  end if;
  update public.leads set status = 'remarcar', atualizado_em = now() where id = p_lead;
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (p_lead, v_eu, 'pediu_remarcar', 'agendado', 'remarcar', jsonb_build_object(
    'closer_id', v_lead.closer_id, 'de_inicio', v_lead.inicio, 'motivo', left(coalesce(p_motivo, ''), 300)));
end $$;

revoke execute on function public.pedir_remarcacao(uuid, text) from public, anon;
grant execute on function public.pedir_remarcacao(uuid, text) to authenticated;
