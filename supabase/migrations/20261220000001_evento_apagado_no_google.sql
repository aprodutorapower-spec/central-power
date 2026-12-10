-- Evento da call apagado na agenda Google do closer (Ricardo, 10/12/2026:
-- "as calls marcadas na central não constam na agenda do google").
-- Nova ação 'apagado' em aplicar_google: call marcada e ainda por acontecer
-- volta para a SDR como "remarcar" (aparece em Calls para marcar) e perde o
-- vínculo com o evento. Não conta como "remarcada a pedido do lead".
-- O resto da função é igual ao da migration 20261208000001.

create or replace function public.aplicar_google(p_lead uuid, p_acao text, p_inicio timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.leads;
begin
  select * into v from public.leads where id = p_lead for update;
  if v.id is null then return false; end if;

  if p_acao = 'nao_compareceu' and v.status = 'agendado' then
    update public.leads set status = 'noshow', atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', 'agendado', 'noshow', '{"origem": "google"}');
  elsif p_acao = 'voltou' and v.status = 'noshow' then
    update public.leads set status = 'agendado', atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', 'noshow', 'agendado', '{"origem": "google"}');
  elsif p_acao = 'remarcou' and v.status = 'agendado' and p_inicio is not null
        and p_inicio is distinct from v.inicio then
    update public.leads set inicio = p_inicio, atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'remarcou', 'agendado', 'agendado', jsonb_build_object(
      'de_closer_id', v.closer_id, 'de_inicio', v.inicio,
      'closer_id', v.closer_id, 'inicio', p_inicio, 'origem', 'google'));
  elsif p_acao = 'realizada' and v.status = 'agendado' then
    update public.leads set status = 'realizada', atualizado_em = now() where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', 'agendado', 'realizada', '{"origem": "automatico"}');
  elsif p_acao = 'apagado' and v.status = 'agendado' and v.inicio > now() then
    update public.leads
       set status = 'remarcar', google_evento_id = null, google_closer_id = null, meet_link = '',
           atualizado_em = now()
     where id = p_lead;
    insert into public.lead_eventos (lead_id, tipo, de_status, para_status, detalhe)
    values (p_lead, 'status', 'agendado', 'remarcar', jsonb_build_object(
      'origem', 'google_apagado', 'closer_id', v.closer_id, 'de_inicio', v.inicio));
  else
    return false;
  end if;
  return true;
end $$;

revoke execute on function public.aplicar_google(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.aplicar_google(uuid, text, timestamptz) to service_role;
