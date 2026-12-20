-- Rodízio de calls documentado (Ricardo, 20/12/2026): depois de assumir, o
-- estrategista marca o dia e o horário combinados com o cliente; depois da
-- call, registra quando ela aconteceu, o link da gravação (aberto para todos)
-- e o resumo. Cada passo entra no histórico do cliente (parceria_eventos).

alter table public.rodizio_calls
  add column marcada_para timestamptz,
  add column realizada_em timestamptz,
  add column gravacao text check (char_length(gravacao) <= 500);

alter table public.rodizio_calls drop constraint rodizio_calls_check;
alter table public.rodizio_calls add constraint rodizio_calls_feita_completa
  check (status = 'assumida' or (dia is not null and realizada_em is not null and gravacao is not null));

-- Histórico: assumir entra pelo gatilho (vale para o estrategista e para o
-- admin que escala); marcar, registrar e tirar entram pelas funções.
create function public._rodizio_evento_assumiu()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (new.parceria_id, public.meu_perfil_id(), 'rodizio_assumiu',
          jsonb_build_object('mes', new.mes, 'estrategista_id', new.estrategista_id));
  return new;
end;
$$;
create trigger rodizio_calls_evento_assumiu after insert on public.rodizio_calls
  for each row execute function public._rodizio_evento_assumiu();

-- Dia e horário combinados com o cliente: quem assumiu ou o admin. Para o
-- estrategista, dentro do mês do cliente.
create function public.marcar_call_rodizio(p_call uuid, p_quando timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rodizio_calls;
  v_inicio date;
  v_admin boolean := coalesce(public.meu_papel() = 'admin', false);
begin
  select * into v_c from public.rodizio_calls where id = p_call;
  if not found or (not v_admin and v_c.estrategista_id is distinct from public.meu_perfil_id()) then
    raise exception 'RODIZIO_SEM_PERMISSAO';
  end if;
  if v_c.status = 'feita' then raise exception 'RODIZIO_JA_FEITA'; end if;
  if p_quando is null then raise exception 'RODIZIO_SEM_HORARIO'; end if;
  select inicio into v_inicio from public.parcerias where id = v_c.parceria_id;
  if not v_admin and not ((p_quando at time zone 'America/Sao_Paulo')::date <@ public._rodizio_janela(v_inicio, v_c.mes)) then
    raise exception 'RODIZIO_FORA_DO_MES';
  end if;
  update public.rodizio_calls set marcada_para = p_quando where id = p_call;
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (v_c.parceria_id, public.meu_perfil_id(), 'rodizio_marcou',
          jsonb_build_object('mes', v_c.mes, 'estrategista_id', v_c.estrategista_id, 'quando', p_quando, 'antes', v_c.marcada_para));
end;
$$;

-- Call feita: quando aconteceu, link da gravação e resumo. Quem assumiu ou o admin.
drop function public.concluir_call_rodizio(uuid, date, boolean, text);
create function public.concluir_call_rodizio(
  p_call uuid, p_realizada timestamptz, p_gravacao text, p_indicacoes boolean, p_assunto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rodizio_calls;
  v_inicio date;
  v_dia date;
  v_admin boolean := coalesce(public.meu_papel() = 'admin', false);
  v_link text := trim(coalesce(p_gravacao, ''));
begin
  select * into v_c from public.rodizio_calls where id = p_call;
  if not found or (not v_admin and v_c.estrategista_id is distinct from public.meu_perfil_id()) then
    raise exception 'RODIZIO_SEM_PERMISSAO';
  end if;
  if p_realizada is null then raise exception 'RODIZIO_SEM_HORARIO'; end if;
  if p_realizada > now() then raise exception 'RODIZIO_HORARIO_FUTURO'; end if;
  if v_link !~ '^https?://\S+\.\S+' or char_length(v_link) > 500 then raise exception 'RODIZIO_GRAVACAO'; end if;
  v_dia := (p_realizada at time zone 'America/Sao_Paulo')::date;
  select inicio into v_inicio from public.parcerias where id = v_c.parceria_id;
  if not v_admin and not (v_dia <@ public._rodizio_janela(v_inicio, v_c.mes)) then
    raise exception 'RODIZIO_FORA_DO_MES';
  end if;
  update public.rodizio_calls
  set status = 'feita', dia = v_dia, realizada_em = p_realizada, gravacao = v_link,
      indicacoes = coalesce(p_indicacoes, false), assunto = left(coalesce(trim(p_assunto), ''), 500),
      feito_por = public.meu_perfil_id(), feito_em = now()
  where id = p_call;
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (v_c.parceria_id, public.meu_perfil_id(), 'rodizio_feita',
          jsonb_build_object('mes', v_c.mes, 'estrategista_id', v_c.estrategista_id, 'quando', p_realizada,
                             'gravacao', v_link, 'indicacoes', coalesce(p_indicacoes, false), 'corrigiu', v_c.status = 'feita'));
end;
$$;

-- Tirar a call agora também deixa registro no histórico.
create or replace function public.desistir_call_rodizio(p_call uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.rodizio_calls;
  v_admin boolean := coalesce(public.meu_papel() = 'admin', false);
begin
  select * into v_c from public.rodizio_calls where id = p_call;
  if not found then return; end if;
  if not v_admin then
    if v_c.estrategista_id is distinct from public.meu_perfil_id() then raise exception 'RODIZIO_SEM_PERMISSAO'; end if;
    if v_c.status = 'feita' then raise exception 'RODIZIO_JA_FEITA'; end if;
  end if;
  delete from public.rodizio_calls where id = p_call;
  insert into public.parceria_eventos (parceria_id, quem, tipo, detalhe)
  values (v_c.parceria_id, public.meu_perfil_id(), 'rodizio_tirou',
          jsonb_build_object('mes', v_c.mes, 'estrategista_id', v_c.estrategista_id, 'era_feita', v_c.status = 'feita'));
end;
$$;

revoke execute on function public._rodizio_evento_assumiu() from public, anon, authenticated;
revoke execute on function public.marcar_call_rodizio(uuid, timestamptz) from public, anon;
grant execute on function public.marcar_call_rodizio(uuid, timestamptz) to authenticated;
revoke execute on function public.concluir_call_rodizio(uuid, timestamptz, text, boolean, text) from public, anon;
grant execute on function public.concluir_call_rodizio(uuid, timestamptz, text, boolean, text) to authenticated;
