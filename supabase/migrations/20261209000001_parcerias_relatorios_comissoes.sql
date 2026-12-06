-- Parcerias, etapa E (06/12/2026): relatórios, funil e comissões com
-- fechamento do mês. As contas ficam em lib/relatorios.ts e lib/comissoes.ts
-- (testadas); aqui ficam os dados, as travas e quem pode o quê.
-- Comissão: só o admin vê (o papel financeiro saiu; quem marca a 1ª parcela
-- paga é o admin).

-- 1. "Não compareceu" como motivo de perda conta como falta no comparecimento.
alter table public.motivos_perda add column nao_compareceu boolean not null default false;
update public.motivos_perda set nao_compareceu = true where texto = 'Não compareceu';

-- 2. Dia em que a 1ª parcela foi paga (a comissão da SDR sai nesse mês).
alter table public.leads add column primeira_parcela_paga_em date;

create function public.marcar_parcela_paga(p_lead uuid, p_dia date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_mes date;
begin
  select date_trunc('month', coalesce(p_dia, primeira_parcela_paga_em))::date into v_mes
  from public.leads where id = p_lead and status = 'venda';
  if not found then raise exception 'LEAD_INVALIDO'; end if;
  -- Mês fechado não muda: reabra antes.
  if exists (select 1 from public.comissao_meses m where m.status = 'fechado'
             and m.mes in (v_mes, (select date_trunc('month', primeira_parcela_paga_em)::date
                                   from public.leads where id = p_lead))) then
    raise exception 'MES_FECHADO';
  end if;
  update public.leads set primeira_parcela_paga_em = p_dia where id = p_lead;
  insert into public.lead_eventos (lead_id, quem, tipo, detalhe)
  values (p_lead, v_eu, 'parcela', jsonb_build_object('paga_em', p_dia));
end $$;

-- 3. Regras de comissão por vigência. Regra nova vale do mês seguinte em diante.
create table public.regras_comissao (
  vigente_desde date primary key check (extract(day from vigente_desde) = 1),
  regras jsonb not null check (jsonb_typeof(regras) = 'object'),
  criado_por uuid references public.perfis (id) on delete set null,
  criado_em timestamptz not null default now()
);

-- Ponto de partida: os números do documento do Power Desk (iguais a
-- REGRAS_PADRAO em lib/comissoes.ts).
insert into public.regras_comissao (vigente_desde, regras) values ('2026-01-01', '{
  "faixas": [{"aPartirDe": 0, "percentual": 0.03}, {"aPartirDe": 0.12, "percentual": 0.04},
             {"aPartirDe": 0.15, "percentual": 0.05}, {"aPartirDe": 0.2, "percentual": 0.06}],
  "minimoCalls": 60, "cheiasParaTopo": 0.8, "percentualReferido": 0.08,
  "sdrPorVenda": 100, "sdrPorVendaIndicacao": 500,
  "bonusAgendados": [{"minimo": 30, "valor": 100}, {"minimo": 36, "valor": 200}],
  "bonusComparecimento": [{"minimo": 0.75, "valor": 50}, {"minimo": 0.8, "valor": 50}],
  "comparecimentoQueZera": 0.7
}');

create function public.salvar_regras_comissao(p_regras jsonb)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_desde date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date;
begin
  if jsonb_typeof(p_regras) <> 'object' then raise exception 'REGRAS'; end if;
  insert into public.regras_comissao (vigente_desde, regras, criado_por)
  values (v_desde, p_regras, v_eu)
  on conflict (vigente_desde) do update set regras = excluded.regras, criado_por = v_eu, criado_em = now();
  return v_desde;
end $$;

-- 4. Mês fechado: as linhas gravadas não mudam. Reabrir exige motivo e fica
-- registrado; fechar de novo grava as linhas outra vez.
create table public.comissao_meses (
  mes date primary key check (extract(day from mes) = 1),
  status text not null check (status in ('fechado', 'reaberto')),
  fechado_em timestamptz,
  fechado_por uuid references public.perfis (id) on delete set null,
  total numeric(12, 2)
);

create table public.comissao_linhas (
  mes date not null references public.comissao_meses (mes) on delete cascade,
  perfil_id uuid not null references public.perfis (id) on delete restrict,
  nome text not null,
  papel text not null check (papel in ('closer', 'sdr')),
  valor numeric(12, 2) not null,
  detalhe jsonb not null default '{}',
  primary key (mes, perfil_id)
);

create table public.comissao_eventos (
  id bigint generated always as identity primary key,
  mes date not null,
  tipo text not null check (tipo in ('fechou', 'reabriu')),
  quem uuid references public.perfis (id) on delete set null,
  motivo text not null default '' check (char_length(motivo) <= 500),
  total numeric(12, 2),
  criado_em timestamptz not null default now()
);

alter table public.regras_comissao enable row level security;
alter table public.comissao_meses enable row level security;
alter table public.comissao_linhas enable row level security;
alter table public.comissao_eventos enable row level security;
revoke all on public.regras_comissao, public.comissao_meses, public.comissao_linhas,
  public.comissao_eventos from anon, authenticated;
grant select on public.regras_comissao, public.comissao_meses, public.comissao_linhas,
  public.comissao_eventos to authenticated;
create policy regras_comissao_admin on public.regras_comissao for select to authenticated using (public.eh_admin());
create policy comissao_meses_admin on public.comissao_meses for select to authenticated using (public.eh_admin());
create policy comissao_linhas_admin on public.comissao_linhas for select to authenticated using (public.eh_admin());
create policy comissao_eventos_admin on public.comissao_eventos for select to authenticated using (public.eh_admin());

-- Grava o mês fechado (as contas vêm do servidor, que as faz com as regras
-- testadas). Só o servidor chama: a tela confere que é admin antes.
create function public.gravar_fechamento(p_mes date, p_quem uuid, p_linhas jsonb, p_total numeric)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.comissao_meses where mes = p_mes and status = 'fechado') then
    return false;
  end if;
  insert into public.comissao_meses (mes, status, fechado_em, fechado_por, total)
  values (p_mes, 'fechado', now(), p_quem, p_total)
  on conflict (mes) do update set status = 'fechado', fechado_em = now(), fechado_por = p_quem, total = p_total;
  delete from public.comissao_linhas where mes = p_mes;
  insert into public.comissao_linhas (mes, perfil_id, nome, papel, valor, detalhe)
  select p_mes, (l ->> 'perfil_id')::uuid, l ->> 'nome', l ->> 'papel', (l ->> 'valor')::numeric, l -> 'detalhe'
  from jsonb_array_elements(p_linhas) l;
  insert into public.comissao_eventos (mes, tipo, quem, total) values (p_mes, 'fechou', p_quem, p_total);
  return true;
end $$;
revoke execute on function public.gravar_fechamento(date, uuid, jsonb, numeric) from public, anon, authenticated;
grant execute on function public.gravar_fechamento(date, uuid, jsonb, numeric) to service_role;

create function public.reabrir_mes(p_mes date, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['admin']);
  v_total numeric;
begin
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'MOTIVO'; end if;
  update public.comissao_meses set status = 'reaberto' where mes = p_mes and status = 'fechado'
  returning total into v_total;
  if not found then raise exception 'MES_ABERTO'; end if;
  delete from public.comissao_linhas where mes = p_mes;
  insert into public.comissao_eventos (mes, tipo, quem, motivo, total)
  values (p_mes, 'reabriu', v_eu, left(btrim(p_motivo), 500), v_total);
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['marcar_parcela_paga(uuid, date)', 'salvar_regras_comissao(jsonb)', 'reabrir_mes(date, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 5. Fechamento automático: dia 1 às 00h05 de Brasília (03h05 UTC) o mês
-- anterior fecha. Mesmo desenho das outras rotinas (segredo no cofre).
create function public.chamar_rotina_comissoes()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  segredo text;
begin
  select decrypted_secret into segredo from vault.decrypted_secrets where name = 'cron_secret';
  if segredo is null then
    raise warning 'cron_secret não está no cofre: o fechamento das comissões não rodou';
    return;
  end if;
  perform net.http_get(
    url := 'https://central-power.vercel.app/api/cron/comissoes',
    headers := jsonb_build_object('Authorization', 'Bearer ' || segredo),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke execute on function public.chamar_rotina_comissoes() from public, anon, authenticated;

select cron.schedule('comissoes-fecha-mes', '5 3 1 * *', 'select public.chamar_rotina_comissoes()');
