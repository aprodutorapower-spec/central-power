-- Playbook de entrega padrão, versão 1 (Ricardo, 06/12/2026: "esse será o
-- playbook das entregas... manda bala e já deixa isso prontinho").
-- Meta interna: última entrega aprovada até o D75; contrato: D90; folga: 15 dias.
-- D0 = dia em que a closer registra a venda; dias corridos.

-- 1. Entregas padrão com os prazos e o "pronto quando" do playbook.
update public.entrega_modelos m set prazo_dias = v.dias, descricao = v.descr
from (values
  (1, 14, 'Call 2. Pronto quando cada campo da página do produto está preenchido, o preço foi validado e o expert diz em uma frase para quem é e que resultado entrega. Aprovado por escrito no grupo.'),
  (2, 21, 'No grupo. Pronto quando preço, condições e bônus estão fechados num único lugar, com o roteiro da reunião de vendas, e o expert explica a oferta em até dois minutos. Aprovada por escrito.'),
  (3, 28, 'Call 3. Pronto quando preços, nomes, links e datas foram conferidos, o arquivo abre bem no celular e o expert enviou o PDF a pelo menos um lead de teste.'),
  (4, 40, 'No grupo. Pronto quando o apoio fez a revisão em dupla (texto inteiro lido, preço igual ao da oferta, links clicados, celular ok) e o expert aprovou a página publicada.'),
  (5, 42, 'Call 4, com o apoio. Pronto quando o teste de ponta a ponta funcionou com o expert: bio, página e reunião de teste agendada.'),
  (6, 56, 'Call 5. Pronto quando a IA está configurada, os 90 roteiros entregues (atrair, aquecer, vender), o Loom padrão enviado e o expert gerou um roteiro ao vivo.'),
  (7, 72, 'Reunião (call 6) no D70 com o Mac ou superior, que pede indicação ao final. Pronto quando o documento final do planejamento foi aprovado pelo expert, até o D72.')
) as v(ordem, dias, descr)
where m.ordem = v.ordem and m.ativo;

-- 2. Estrategista de apoio e objetivo do expert.
alter table public.parcerias
  add column apoio_id uuid references public.perfis (id) on delete set null,
  add column objetivo text not null default '' check (char_length(objetivo) <= 2000),
  add column avisado_d75 timestamptz;

-- Titular e apoio veem e mexem no cliente.
create or replace function public._pode_ver_parceria(p_parceria uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.eh_admin() or exists (
    select 1 from public.parcerias
    where id = p_parceria
      and public.meu_perfil_id() is not null
      and public.meu_perfil_id() in (estrategista_id, apoio_id));
$$;

create or replace function public._parceria_minha(p_parceria uuid, p_eu uuid)
returns public.parcerias
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.parcerias;
begin
  select * into v from public.parcerias where id = p_parceria;
  if not found then raise exception 'PARCERIA_INVALIDA'; end if;
  if not public.eh_admin() and p_eu is distinct from v.estrategista_id and p_eu is distinct from v.apoio_id then
    raise exception 'SEM_PERMISSAO';
  end if;
  return v;
end $$;

drop policy parcerias_ver on public.parcerias;
create policy parcerias_ver on public.parcerias for select to authenticated
  using (public.eh_admin() or (public.meu_perfil_id() is not null and public.meu_perfil_id() in (estrategista_id, apoio_id)));

drop policy leads_ver_parceria on public.leads;
create policy leads_ver_parceria on public.leads for select to authenticated
  using (exists (
    select 1 from public.parcerias pa
    where pa.lead_id = leads.id and public.meu_perfil_id() in (pa.estrategista_id, pa.apoio_id)));

drop policy leads_ver_indicacao on public.leads;
create policy leads_ver_indicacao on public.leads for select to authenticated
  using (parceria_indicou_id is not null and exists (
    select 1 from public.parcerias pa
    where pa.id = leads.parceria_indicou_id and public.meu_perfil_id() in (pa.estrategista_id, pa.apoio_id)));

-- 3. Passos do playbook (linha do tempo): calls, gates e passos de rotina.
create table public.passo_modelos (
  id uuid primary key default gen_random_uuid(),
  dia int not null check (dia between 0 and 365),
  titulo text not null check (char_length(titulo) between 1 and 160),
  quem text not null default '' check (char_length(quem) <= 60),
  tipo text not null default 'passo' check (tipo in ('passo', 'call', 'gate')),
  ordem int not null default 0,
  ativo boolean not null default true
);

insert into public.passo_modelos (dia, titulo, quem, tipo, ordem) values
  (1, 'Confirmar o estrategista titular e o de apoio', 'Ricardo', 'passo', 10),
  (1, 'Criar o grupo "Power | [expert] | Parceria" e enviar a mensagem de boas-vindas', 'Titular', 'passo', 20),
  (1, 'Enviar as 3 aulas, o formulário e o link de agenda da 1ª call', 'Titular', 'passo', 30),
  (3, 'Cobrar formulário e aulas no grupo, se pendentes; confirmar a 1ª call', 'Titular', 'passo', 40),
  (5, 'Call 1: onboarding, objetivos, expectativas e lista de asks (ata no grupo logo depois)', 'Titular', 'call', 50),
  (7, 'Gate: call 1 feita, aulas assistidas, formulário respondido', 'Titular e Ricardo', 'gate', 60),
  (8, 'Formulário e áudios do expert recebidos e organizados na página de insumos', 'Titular', 'passo', 70),
  (14, 'Call 2: produto aprovado e início da oferta', 'Titular', 'call', 80),
  (28, 'Call 3: PDF de vendas aprovado e simulação da reunião de vendas', 'Titular', 'call', 90),
  (28, 'Gate: produto, oferta e PDF aprovados', 'Ricardo', 'gate', 100),
  (37, 'Revisão em dupla da página de vendas', 'Apoio', 'passo', 110),
  (42, 'Call 4: teste de ponta a ponta da Berry e Links, com o apoio', 'Titular e apoio', 'call', 120),
  (42, 'Pedir ao Mac (ou superior) a data do planejamento para o D70', 'Titular', 'passo', 130),
  (45, 'Gate: entregas 1 a 5 aprovadas e expert agendando reuniões de venda', 'Ricardo', 'gate', 140),
  (54, 'Enviar o Loom padrão que ensina a usar a IA de roteiros', 'Titular', 'passo', 150),
  (56, 'Call 5: IA de roteiros ao vivo (o expert gera um roteiro)', 'Titular', 'call', 160),
  (60, 'Gate: IA de roteiros concluída e data do planejamento confirmada com o Mac', 'Ricardo', 'gate', 170),
  (63, 'Rascunho do planejamento do ano', 'Titular', 'passo', 180),
  (66, 'Ricardo revisa o rascunho do planejamento', 'Ricardo', 'passo', 190),
  (68, 'Alinhamento de 15 minutos com o Mac: contexto, atenção e o momento de pedir indicação', 'Titular', 'passo', 200),
  (70, 'Call 6: planejamento do ano com o Mac ou superior; pedido de indicação ao final', 'Titular e Mac', 'call', 210),
  (72, 'Call de NPS com o expert (ele responde o link da pesquisa durante a call)', 'Titular', 'call', 220),
  (73, 'Reforçar o pedido de indicação', 'Titular', 'passo', 230),
  (75, 'Gate de fechamento: entregas concluídas, NPS e indicações registrados; Ricardo audita e marca concluído', 'Ricardo', 'gate', 240),
  (84, 'Call 7: acompanhamento dos conteúdos e das reuniões de venda', 'Titular', 'call', 250),
  (98, 'Call 8: acompanhamento e oportunidade de venda individual com o Mac', 'Titular', 'call', 260);

create table public.parceria_passos (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  modelo_id uuid references public.passo_modelos (id) on delete set null,
  dia int not null,
  titulo text not null,
  quem text not null default '',
  tipo text not null,
  ordem int not null default 0,
  prazo date not null,
  feito_em timestamptz,
  feito_por uuid references public.perfis (id) on delete set null,
  avisado_em timestamptz
);
create index parceria_passos_idx on public.parceria_passos (parceria_id, dia, ordem);

alter table public.parceria_entregas
  add column avisado_amarelo timestamptz,
  add column avisado_vermelho timestamptz;

-- Tentativas de contato ("quando o expert some": registre cada tentativa).
create table public.parceria_contatos (
  id uuid primary key default gen_random_uuid(),
  parceria_id uuid not null references public.parcerias (id) on delete cascade,
  dia date not null,
  como text not null check (char_length(como) between 1 and 40),
  nota text not null default '' check (char_length(nota) <= 500),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now()
);
create index parceria_contatos_idx on public.parceria_contatos (parceria_id, dia);

alter table public.passo_modelos enable row level security;
alter table public.parceria_passos enable row level security;
alter table public.parceria_contatos enable row level security;
revoke all on public.passo_modelos, public.parceria_passos, public.parceria_contatos from anon, authenticated;
grant select on public.passo_modelos, public.parceria_passos, public.parceria_contatos to authenticated;
create policy passo_modelos_ver on public.passo_modelos for select to authenticated
  using (coalesce(public.meu_papel() in ('admin', 'estrategista'), false));
create policy parceria_passos_ver on public.parceria_passos for select to authenticated
  using (public._pode_ver_parceria(parceria_id));
create policy parceria_contatos_ver on public.parceria_contatos for select to authenticated
  using (public._pode_ver_parceria(parceria_id));

-- Toda parceria nova (venda ou cliente antigo) recebe a linha do tempo.
create function public._parceria_recebe_passos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.parceria_passos (parceria_id, modelo_id, dia, titulo, quem, tipo, ordem, prazo)
  select new.id, m.id, m.dia, m.titulo, m.quem, m.tipo, m.ordem, new.inicio + m.dia
  from public.passo_modelos m where m.ativo;
  return new;
end $$;
revoke execute on function public._parceria_recebe_passos() from public, anon, authenticated;
create trigger parcerias_recebem_passos
  after insert on public.parcerias
  for each row execute function public._parceria_recebe_passos();

-- Parcerias que já existem também recebem a linha do tempo.
insert into public.parceria_passos (parceria_id, modelo_id, dia, titulo, quem, tipo, ordem, prazo)
select pa.id, m.id, m.dia, m.titulo, m.quem, m.tipo, m.ordem, pa.inicio + m.dia
from public.parcerias pa cross join public.passo_modelos m
where m.ativo and not exists (select 1 from public.parceria_passos pp where pp.parceria_id = pa.id);

-- 4. Gravações.
create function public.marcar_passo(p_passo uuid, p_feito boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
  v_par uuid;
begin
  select parceria_id into v_par from public.parceria_passos where id = p_passo;
  if v_par is null then raise exception 'PASSO_INVALIDO'; end if;
  perform public._parceria_minha(v_par, v_eu);
  update public.parceria_passos set
    feito_em = case when p_feito then coalesce(feito_em, now()) end,
    feito_por = case when p_feito then coalesce(feito_por, v_eu) end
  where id = p_passo;
end $$;

create function public.registrar_contato(p_parceria uuid, p_dia date, p_como text, p_nota text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
begin
  perform public._parceria_minha(p_parceria, v_eu);
  if p_dia is null then raise exception 'DIA'; end if;
  if coalesce(btrim(p_como), '') = '' then raise exception 'COMO'; end if;
  insert into public.parceria_contatos (parceria_id, dia, como, nota, criado_por)
  values (p_parceria, p_dia, left(btrim(p_como), 40), left(coalesce(btrim(p_nota), ''), 500), v_eu);
end $$;

create function public.salvar_objetivo(p_parceria uuid, p_objetivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['estrategista', 'admin']);
begin
  perform public._parceria_minha(p_parceria, v_eu);
  update public.parcerias set objetivo = left(coalesce(btrim(p_objetivo), ''), 2000), atualizado_em = now()
  where id = p_parceria;
end $$;

-- Admin escolhe o estrategista de apoio (ou tira). O apoio é avisado.
create function public.definir_apoio(p_parceria uuid, p_apoio uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_par public.parcerias;
  v_nome text;
begin
  select * into v_par from public.parcerias where id = p_parceria;
  if not found then raise exception 'PARCERIA_INVALIDA'; end if;
  if p_apoio is not null and not exists (
    select 1 from public.perfis where id = p_apoio and papel = 'estrategista' and ativo) then
    raise exception 'ESTRATEGISTA';
  end if;
  if p_apoio is not null and p_apoio = v_par.estrategista_id then raise exception 'APOIO_TITULAR'; end if;
  if v_par.apoio_id is not distinct from p_apoio then return; end if;
  update public.parcerias set apoio_id = p_apoio, atualizado_em = now() where id = p_parceria;
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (p_parceria, v_eu, 'apoio', jsonb_build_object('de', v_par.apoio_id, 'para', p_apoio));
  select coalesce(l.nome, v_par.cliente_nome) into v_nome from public.leads l where l.id = v_par.lead_id;
  perform public._avisar(p_apoio, p_parceria,
    'Você é o estrategista de apoio de ' || coalesce(v_nome, v_par.cliente_nome, 'um cliente') || '.');
end $$;

-- Trocar o titular para quem já é o apoio deixa o apoio vazio.
create or replace function public.trocar_estrategista_parceria(p_parceria uuid, p_estrategista uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_par public.parcerias;
  v_nome text;
begin
  select * into v_par from public.parcerias where id = p_parceria;
  if not found then raise exception 'PARCERIA_INVALIDA'; end if;
  if not exists (select 1 from public.perfis where id = p_estrategista and papel = 'estrategista' and ativo) then
    raise exception 'ESTRATEGISTA';
  end if;
  if v_par.estrategista_id = p_estrategista then return; end if;
  update public.parcerias set estrategista_id = p_estrategista,
    apoio_id = case when apoio_id = p_estrategista then null else apoio_id end,
    atualizado_em = now()
  where id = p_parceria;
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (p_parceria, v_eu, 'troca', jsonb_build_object('de', v_par.estrategista_id, 'para', p_estrategista));
  select l.nome into v_nome from public.leads l where l.id = v_par.lead_id;
  perform public._avisar(p_estrategista, p_parceria,
    'Você passou a cuidar da parceria de ' || coalesce(v_nome, v_par.cliente_nome, 'um cliente') || '.');
end $$;

-- 5. Avisos do dia (rotina da manhã, só a chave de serviço), seguindo o
-- semáforo do playbook. Cada aviso sai uma vez só.
--   * entrega com 7 dias ou menos para o prazo: avisa o titular;
--   * entrega vencida: avisa o titular e os admins;
--   * call ou gate vencido sem check (até o D75; cliente antigo fica de fora): avisa o titular;
--   * D75 passado sem a implementação concluída: avisa os admins.
create function public.avisos_da_entrega()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje date := public.hoje_sp();
  v_total int := 0;
  r record;
begin
  for r in
    select e.id, e.titulo, e.prazo, p.id as parceria, p.estrategista_id, coalesce(l.nome, p.cliente_nome) as cliente
    from public.parceria_entregas e
    join public.parcerias p on p.id = e.parceria_id and p.status = 'ativa' and p.concluida_em is null
    left join public.leads l on l.id = p.lead_id
    where e.status <> 'feito' and e.prazo is not null and e.prazo >= v_hoje and e.prazo - v_hoje <= 7
      and e.avisado_amarelo is null
  loop
    perform public._avisar(r.estrategista_id, r.parceria,
      r.cliente || ': ' || r.titulo || ' vence em ' || to_char(r.prazo, 'DD/MM') || '.');
    update public.parceria_entregas set avisado_amarelo = now() where id = r.id;
    v_total := v_total + 1;
  end loop;

  for r in
    select e.id, e.titulo, e.prazo, p.id as parceria, p.estrategista_id, coalesce(l.nome, p.cliente_nome) as cliente
    from public.parceria_entregas e
    join public.parcerias p on p.id = e.parceria_id and p.status = 'ativa' and p.concluida_em is null
    left join public.leads l on l.id = p.lead_id
    where e.status <> 'feito' and e.prazo is not null and e.prazo < v_hoje and e.avisado_vermelho is null
  loop
    perform public._avisar(r.estrategista_id, r.parceria,
      r.cliente || ': ' || r.titulo || ' venceu em ' || to_char(r.prazo, 'DD/MM') || '. Plano de recuperação de 48 horas.');
    perform public._avisar_admins(r.parceria,
      r.cliente || ': ' || r.titulo || ' venceu em ' || to_char(r.prazo, 'DD/MM') || '.');
    update public.parceria_entregas set avisado_vermelho = now() where id = r.id;
    v_total := v_total + 1;
  end loop;

  for r in
    select s.id, s.titulo, s.prazo, p.id as parceria, p.estrategista_id, coalesce(l.nome, p.cliente_nome) as cliente
    from public.parceria_passos s
    join public.parcerias p on p.id = s.parceria_id and p.status = 'ativa' and p.concluida_em is null and not p.antigo
    left join public.leads l on l.id = p.lead_id
    where s.tipo in ('call', 'gate') and s.dia <= 75 and s.feito_em is null and s.prazo < v_hoje and s.avisado_em is null
  loop
    perform public._avisar(r.estrategista_id, r.parceria,
      r.cliente || ': ' || left(r.titulo, 150) || ' (previsto para ' || to_char(r.prazo, 'DD/MM') || ') ainda sem check.');
    update public.parceria_passos set avisado_em = now() where id = r.id;
    v_total := v_total + 1;
  end loop;

  for r in
    select p.id as parceria, coalesce(l.nome, p.cliente_nome) as cliente
    from public.parcerias p left join public.leads l on l.id = p.lead_id
    where p.status = 'ativa' and p.concluida_em is null and p.inicio + 75 < v_hoje and p.avisado_d75 is null
  loop
    perform public._avisar_admins(r.parceria,
      r.cliente || ' passou do D75 sem a implementação concluída. O contrato vence em ' ||
      to_char((select inicio + 90 from public.parcerias where id = r.parceria), 'DD/MM') || '.');
    update public.parcerias set avisado_d75 = now() where id = r.parceria;
    v_total := v_total + 1;
  end loop;
  return v_total;
end $$;
revoke execute on function public.avisos_da_entrega() from public, anon, authenticated;
grant execute on function public.avisos_da_entrega() to service_role;

do $$
declare
  f text;
begin
  foreach f in array array[
    'marcar_passo(uuid, boolean)', 'registrar_contato(uuid, date, text, text)',
    'salvar_objetivo(uuid, text)', 'definir_apoio(uuid, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 6. Nomes na ficha passam a incluir o apoio e quem marcou passos e contatos.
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
      union select unnest(array[estrategista_id, apoio_id, concluida_por]) from public.parcerias where id = p_parceria
      union select quem from public.lead_eventos le join public.parcerias pa on pa.lead_id = le.lead_id where pa.id = p_parceria
      union select quem from public.parceria_eventos where parceria_id = p_parceria
      union select atualizado_por from public.parceria_entregas where parceria_id = p_parceria
      union select feito_por from public.parceria_passos where parceria_id = p_parceria
      union select criado_por from public.parceria_contatos where parceria_id = p_parceria
      union select estrategista_id from public.parceria_calls where parceria_id = p_parceria))
  order by p.nome;
$$;

-- 7. Nomes das entregas iguais aos do playbook.
update public.entrega_modelos set titulo = 'Página de vendas na bio' where ordem = 4 and ativo and titulo = 'Site de vendas na bio';
update public.entrega_modelos set titulo = 'Criar conta na Berry e Links' where ordem = 5 and ativo and titulo = 'Criar conta na Berry e links';
