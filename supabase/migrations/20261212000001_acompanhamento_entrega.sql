-- Acompanhamento da entrega (06/12/2026). Pedido do Ricardo: acompanhar, por
-- mês, as três metas da bonificação dele (teste de dez/2026 a fev/2027, revisto
-- em março): implementação concluída em até 90 dias, média de 2 indicações
-- qualificadas por cliente e 90% de NPS com nota 8 ou mais. Só as métricas, sem
-- valores de bônus na tela. Decisões dele:
--   * a turma de cada mês = clientes cujos 90 dias (contados da compra) vencem no mês;
--   * o admin marca "concluído" depois do pente fino com o estrategista;
--   * indicação qualificada = profissional liberal, com nome e WhatsApp, e call agendada;
--   * quem não responde o NPS conta contra;
--   * o bônus é do todo (todos os estrategistas), com a quebra por estrategista.
-- Contas em lib/acompanhamento.ts (testadas).

-- 1. Conclusão (admin) e NPS (o cliente responde por um link próprio).
alter table public.parcerias
  add column concluida_em timestamptz,
  add column concluida_por uuid references public.perfis (id) on delete set null,
  add column nps_token uuid not null unique default gen_random_uuid(),
  add column nps_nota int check (nps_nota between 0 and 10),
  add column nps_comentario text not null default '' check (char_length(nps_comentario) <= 2000),
  add column nps_respondido_em timestamptz;

-- 2. Clientes antigos (vendidos antes da Central): parceria sem lead no CRM,
-- com nome e WhatsApp próprios. Assim não entram nos relatórios de venda.
alter table public.parcerias
  alter column lead_id drop not null,
  add column antigo boolean not null default false,
  add column cliente_nome text check (char_length(cliente_nome) <= 120),
  add column cliente_whatsapp text check (char_length(cliente_whatsapp) <= 30),
  add constraint parcerias_tem_cliente check (lead_id is not null or (antigo and cliente_nome is not null));

-- 3. Indicações: viram leads da SDR (origem Indicação) ligados ao cliente que indicou.
alter table public.leads
  add column parceria_indicou_id uuid references public.parcerias (id) on delete set null,
  add column profissional_liberal boolean,
  add column profissao text not null default '' check (char_length(profissao) <= 80),
  add column indicacao_invalida boolean not null default false;
create index leads_parceria_indicou_idx on public.leads (parceria_indicou_id) where parceria_indicou_id is not null;

-- O estrategista lê as indicações dos próprios clientes.
create policy leads_ver_indicacao on public.leads for select to authenticated
  using (parceria_indicou_id is not null and exists (
    select 1 from public.parcerias pa
    where pa.id = leads.parceria_indicou_id and pa.estrategista_id is not null
      and pa.estrategista_id = public.meu_perfil_id()));

-- 4. Registrar indicação: estrategista dono ou admin. Vai para a SDR ativa com
-- menos leads esperando agenda, como "aceitou sem horário".
create function public.registrar_indicacao(
  p_parceria uuid, p_nome text, p_whatsapp text, p_profissao text, p_liberal boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
  v_par public.parcerias := public._parceria_minha(p_parceria, v_eu);
  v_sdr uuid;
  v_cliente text;
  v_id uuid;
begin
  if coalesce(btrim(p_nome), '') = '' or coalesce(btrim(p_whatsapp), '') = '' then raise exception 'NOME_WHATSAPP'; end if;
  if p_liberal is null then raise exception 'LIBERAL'; end if;
  select p.id into v_sdr from public.perfis p
  where p.papel = 'sdr' and p.ativo
  order by (select count(*) from public.leads l where l.sdr_id = p.id and l.status = 'aceitou'), p.nome
  limit 1;
  if v_sdr is null then raise exception 'SEM_SDR'; end if;
  select coalesce(l.nome, v_par.cliente_nome) into v_cliente
  from public.parcerias pa left join public.leads l on l.id = pa.lead_id where pa.id = p_parceria;
  insert into public.leads (nome, whatsapp, origem, observacao, sdr_id, sdr_origem_id, status,
    retomar_em, parceria_indicou_id, profissional_liberal, profissao)
  values (left(btrim(p_nome), 120), left(btrim(p_whatsapp), 30), 'indicacao',
    'Indicação de ' || coalesce(v_cliente, 'cliente de parceria') || '.', v_sdr, v_sdr, 'aceitou',
    now(), p_parceria, p_liberal, left(coalesce(btrim(p_profissao), ''), 80))
  returning id into v_id;
  insert into public.lead_eventos (lead_id, quem, tipo, para_status, detalhe)
  values (v_id, v_eu, 'indicacao', 'aceitou', jsonb_build_object('parceria_id', p_parceria));
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (p_parceria, v_eu, 'indicacao', jsonb_build_object('nome', left(btrim(p_nome), 120)));
  return v_id;
end $$;

-- Admin tira (ou devolve) uma indicação da conta.
create function public.invalidar_indicacao(p_lead uuid, p_invalida boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
begin
  update public.leads set indicacao_invalida = coalesce(p_invalida, false), atualizado_em = now()
  where id = p_lead and parceria_indicou_id is not null;
  if not found then raise exception 'LEAD_INVALIDO'; end if;
end $$;

-- 5. Admin marca (ou desfaz) a implementação concluída.
create function public.marcar_parceria_concluida(p_parceria uuid, p_concluida boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
begin
  update public.parcerias set
    concluida_em = case when p_concluida then coalesce(concluida_em, now()) end,
    concluida_por = case when p_concluida then coalesce(concluida_por, v_eu) end,
    atualizado_em = now()
  where id = p_parceria;
  if not found then raise exception 'PARCERIA_INVALIDA'; end if;
  insert into public.parceria_eventos (parceria_id, quem, tipo)
  values (p_parceria, v_eu, case when p_concluida then 'concluida' else 'conclusao_desfeita' end);
end $$;

-- 6. Cliente antigo (admin). As entregas já feitas entram marcadas.
create function public.adicionar_cliente_antigo(
  p_nome text, p_whatsapp text, p_inicio date, p_estrategista uuid, p_feitas uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_id uuid;
begin
  if coalesce(btrim(p_nome), '') = '' then raise exception 'NOME_WHATSAPP'; end if;
  if p_inicio is null or p_inicio > public.hoje_sp() then raise exception 'DIA'; end if;
  if not exists (select 1 from public.perfis where id = p_estrategista and papel = 'estrategista' and ativo) then
    raise exception 'ESTRATEGISTA';
  end if;
  insert into public.parcerias (lead_id, estrategista_id, inicio, antigo, cliente_nome, cliente_whatsapp)
  values (null, p_estrategista, p_inicio, true, left(btrim(p_nome), 120), left(coalesce(btrim(p_whatsapp), ''), 30))
  returning id into v_id;
  insert into public.parceria_entregas (parceria_id, modelo_id, titulo, descricao, ordem, prazo, status, feito_em, atualizado_em, atualizado_por)
  select v_id, m.id, m.titulo, m.descricao, m.ordem,
         case when m.prazo_dias is null then null else p_inicio + m.prazo_dias end,
         case when m.id = any (coalesce(p_feitas, '{}')) then 'feito' else 'a_fazer' end,
         case when m.id = any (coalesce(p_feitas, '{}')) then now() end,
         case when m.id = any (coalesce(p_feitas, '{}')) then now() end,
         case when m.id = any (coalesce(p_feitas, '{}')) then v_eu end
  from public.entrega_modelos m where m.ativo order by m.ordem;
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (v_id, v_eu, 'antigo', jsonb_build_object('estrategista_id', p_estrategista));
  perform public._avisar(p_estrategista, v_id,
    'Cliente antigo adicionado à sua lista: ' || left(btrim(p_nome), 120) || '. Confira as entregas.');
  return v_id;
end $$;

-- 7. NPS: o cliente responde pelo link, sem login. Quem chama é o servidor
-- (chave de serviço), depois de achar a parceria pelo token. Uma resposta só.
create function public.responder_nps(p_token uuid, p_nota int, p_comentario text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_nota is null or p_nota not between 0 and 10 then raise exception 'NOTA'; end if;
  update public.parcerias set nps_nota = p_nota,
    nps_comentario = left(coalesce(btrim(p_comentario), ''), 2000), nps_respondido_em = now()
  where nps_token = p_token and nps_respondido_em is null;
  return found;
end $$;
revoke execute on function public.responder_nps(uuid, int, text) from public, anon, authenticated;
grant execute on function public.responder_nps(uuid, int, text) to service_role;

do $$
declare
  f text;
begin
  foreach f in array array[
    'registrar_indicacao(uuid, text, text, text, boolean)', 'invalidar_indicacao(uuid, boolean)',
    'marcar_parceria_concluida(uuid, boolean)', 'adicionar_cliente_antigo(text, text, date, uuid, uuid[])'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 8. pessoas_da_parceria passa a aceitar cliente antigo (sem lead).
create or replace function public.pessoas_da_parceria(p_parceria uuid)
returns table (id uuid, nome text, papel text, ativo boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nome, p.papel, p.ativo from public.perfis p
  where public._pode_ver_parceria(p_parceria) and (
    (p.papel = 'estrategista' and p.ativo)
    or p.id in (
      select unnest(array[l.sdr_id, l.sdr_origem_id, l.closer_id])
      from public.parcerias pa join public.leads l on l.id = pa.lead_id where pa.id = p_parceria
      union select estrategista_id from public.parcerias where id = p_parceria
      union select concluida_por from public.parcerias where id = p_parceria
      union select quem from public.lead_eventos le join public.parcerias pa on pa.lead_id = le.lead_id where pa.id = p_parceria
      union select quem from public.parceria_eventos where parceria_id = p_parceria
      union select atualizado_por from public.parceria_entregas where parceria_id = p_parceria
      union select estrategista_id from public.parceria_calls where parceria_id = p_parceria))
  order by p.nome;
$$;
