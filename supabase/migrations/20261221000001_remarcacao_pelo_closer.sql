-- Remarcação pelo closer (Ricardo, 11/12/2026: "mas então ele não remarca
-- direto pela central?"). Na ficha do CRM, o closer escolhe outro horário livre
-- da própria agenda. A call continua com ele e com a mesma SDR; o site muda o
-- evento na Google Agenda (refletirCall). O admin pode remarcar qualquer call,
-- sempre na agenda do closer dela. Mesmas travas da SDR (_conferir_horario):
-- 2 h de antecedência, só horário da grade, livre e sem reserva de SDR.

create function public.remarcar_pelo_closer(p_lead uuid, p_inicio timestamptz, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['closer', 'admin']);
  v_lead public.leads := public._lead_da_closer(p_lead, v_eu);
begin
  if v_lead.status <> 'agendado' or v_lead.closer_id is null then
    raise exception 'LEAD_INVALIDO';
  end if;
  if v_lead.inicio = p_inicio then return; end if;
  perform public._conferir_horario(v_eu, v_lead.closer_id, p_inicio, p_lead);
  update public.leads set inicio = p_inicio, atualizado_em = now() where id = p_lead;
  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (p_lead, v_eu, 'remarcou', 'agendado', 'agendado', jsonb_build_object(
    'de_closer_id', v_lead.closer_id, 'de_inicio', v_lead.inicio,
    'closer_id', v_lead.closer_id, 'inicio', p_inicio,
    'motivo', left(coalesce(p_motivo, ''), 300), 'pelo_closer', true));
end $$;

revoke execute on function public.remarcar_pelo_closer(uuid, timestamptz, text) from public, anon;
grant execute on function public.remarcar_pelo_closer(uuid, timestamptz, text) to authenticated;
