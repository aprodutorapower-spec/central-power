-- Marcar como lidos só os avisos de uma tela (Ricardo, 22/12/2026: aviso de
-- entrega aparecendo no Rodízio de calls). A tela do rodízio mostra e limpa
-- só os avisos com link '/rodizio'.
create function public.marcar_notificacoes_lidas_do_link(p_link text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notificacoes set lida_em = now()
  where perfil_id = public.meu_perfil_id() and lida_em is null and link = p_link;
$$;

revoke all on function public.marcar_notificacoes_lidas_do_link(text) from public, anon;
grant execute on function public.marcar_notificacoes_lidas_do_link(text) to authenticated;
