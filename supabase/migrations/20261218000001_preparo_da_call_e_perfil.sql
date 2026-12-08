-- Pedidos do Ricardo em 07/12/2026:
-- 1. A SDR marca no lead a preparação da call: grupo de WhatsApp criado, link
--    da call enviado, call confirmada no dia; e guarda o link do grupo. O
--    closer e o admin veem isso no CRM. Gravação só pela SDR dona do lead (ou
--    admin), por função. Não mexe em leads.atualizado_em, que a sincronia com o
--    Google usa para saber qual mudança é mais nova.
-- 2. Toques por perfil do Instagram (Eusouomac, Arthur), para medir por perfil
--    na Rotina das SDRs e nos Relatórios. Toques antigos ficam sem perfil.

alter table public.leads
  add column grupo_link text not null default '' check (char_length(grupo_link) <= 300),
  add column grupo_criado_em timestamptz,
  add column link_enviado_em timestamptz,
  add column confirmada_em timestamptz;

create function public.marcar_preparo(p_lead uuid, p_item text, p_feito boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr', 'admin']);
  v_quando timestamptz := case when p_feito then now() end;
begin
  if p_item not in ('grupo', 'link', 'confirmada') then raise exception 'ITEM_INVALIDO'; end if;
  update public.leads set
    grupo_criado_em = case when p_item = 'grupo' then v_quando else grupo_criado_em end,
    link_enviado_em = case when p_item = 'link' then v_quando else link_enviado_em end,
    confirmada_em = case when p_item = 'confirmada' then v_quando else confirmada_em end
  where id = p_lead
    and (sdr_id = v_eu or public.eh_admin())
    and status not in ('venda', 'perdido', 'desistiu');
  if not found then raise exception 'LEAD_INVALIDO'; end if;
end $$;

create function public.salvar_grupo_link(p_lead uuid, p_link text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr', 'admin']);
  v_link text := btrim(coalesce(p_link, ''));
begin
  if v_link <> '' and v_link !~ '^https?://' then raise exception 'LINK_INVALIDO'; end if;
  update public.leads set grupo_link = left(v_link, 300),
    grupo_criado_em = case when v_link <> '' then coalesce(grupo_criado_em, now()) else grupo_criado_em end
  where id = p_lead
    and (sdr_id = v_eu or public.eh_admin())
    and status not in ('venda', 'perdido', 'desistiu');
  if not found then raise exception 'LEAD_INVALIDO'; end if;
end $$;

revoke execute on function public.marcar_preparo(uuid, text, boolean) from public, anon;
grant execute on function public.marcar_preparo(uuid, text, boolean) to authenticated;
revoke execute on function public.salvar_grupo_link(uuid, text) from public, anon;
grant execute on function public.salvar_grupo_link(uuid, text) to authenticated;

alter table public.toques
  add column perfil text check (perfil is null or perfil in ('eusouomac', 'arthur'));

drop function public.resumo_toques(date);
create function public.resumo_toques(p_desde date)
returns table (sdr_id uuid, dia date, tipo text, perfil text, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.sdr_id, t.dia, t.tipo, t.perfil, count(*)
  from public.toques t
  where t.dia >= p_desde
  group by t.sdr_id, t.dia, t.tipo, t.perfil;
$$;
revoke execute on function public.resumo_toques(date) from public, anon;
grant execute on function public.resumo_toques(date) to authenticated;
