-- Novo lead lançado pelo time (Ricardo, 14/12/2026): SDR, closer ou admin
-- registra de uma vez um lead que não nasceu pelo "Agendar call" (call marcada
-- por fora, venda fechada no WhatsApp etc.), com call, negociação e venda.
-- Se for venda, o gatilho leads_vira_parceria cria o cliente de parceria com
-- entregas e linha do tempo contadas do dia da venda; o objetivo do expert e o
-- contexto para a entrega já vão para a ficha do cliente.

-- A SDR também lê as ofertas ativas (só leitura) para preencher a venda.
create policy ofertas_ver_sdr on public.ofertas for select to authenticated
  using (ativa and public.meu_papel() = 'sdr');
create policy condicoes_ver_sdr on public.oferta_condicoes for select to authenticated
  using (ativa and public.meu_papel() = 'sdr');

create function public.lancar_lead(
  p_nome text, p_whatsapp text, p_instagram text, p_email text, p_origem text, p_perfil text,
  p_observacao text, p_sdr uuid, p_closer uuid, p_inicio timestamptz, p_status text,
  p_obs_closer text, p_proposta numeric,
  p_oferta uuid, p_condicao uuid, p_entrada numeric, p_parcelas int, p_valor_parcela numeric, p_meio text,
  p_entrada_como text, p_primeira_parcela date, p_referido boolean, p_dia_venda date,
  p_objetivo text, p_contexto text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['sdr', 'closer', 'admin']);
  v_papel text := public.meu_papel();
  v_sdr uuid := p_sdr;
  v_closer uuid := p_closer;
  v_id uuid;
  v_venda jsonb;
  v_vendido timestamptz;
  v_oferta_nome text; v_nome text;
  v_entrada numeric; v_parcelas int; v_valor numeric; v_carencia int; v_meio text; v_total numeric;
begin
  if v_papel = 'sdr' then v_sdr := v_eu; end if;
  if v_papel = 'closer' then v_closer := v_eu; end if;

  if coalesce(btrim(p_nome), '') = '' or coalesce(btrim(p_whatsapp), '') = '' then
    raise exception 'NOME_WHATSAPP';
  end if;
  if p_status not in ('realizada', 'contrato', 'venda') then raise exception 'STATUS'; end if;
  if not exists (select 1 from public.perfis where id = v_sdr and ativo and papel = 'sdr') then
    raise exception 'SDR_INVALIDA';
  end if;
  if v_closer is null or not public._eh_closer(v_closer) then raise exception 'CLOSER_INVALIDO'; end if;
  -- Call que ainda vai acontecer entra pelo "Agendar call", com as travas da agenda.
  if p_inicio is null then raise exception 'DIA'; end if;
  if p_inicio > now() then raise exception 'CALL_FUTURA'; end if;

  if p_status = 'venda' then
    if p_dia_venda is null or p_dia_venda > (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'VENDA_DATA';
    end if;
    if exists (select 1 from public.comissao_meses m
               where m.status = 'fechado' and m.mes = date_trunc('month', p_dia_venda)::date) then
      raise exception 'MES_FECHADO';
    end if;
    if p_condicao is not null then
      select c.entrada, c.parcelas, c.valor_parcela, c.carencia_meses, c.meio, c.nome, o.nome
        into v_entrada, v_parcelas, v_valor, v_carencia, v_meio, v_nome, v_oferta_nome
      from public.oferta_condicoes c join public.ofertas o on o.id = c.oferta_id
      where c.id = p_condicao and c.oferta_id = p_oferta and c.ativa and o.ativa;
      if v_oferta_nome is null then raise exception 'CONDICAO_INVALIDA'; end if;
    else
      -- Condição combinada fora da tabela: valores digitados.
      select nome into v_oferta_nome from public.ofertas where id = p_oferta and ativa;
      if v_oferta_nome is null
         or coalesce(p_entrada, -1) < 0 or coalesce(p_parcelas, -1) not between 0 and 60
         or coalesce(p_valor_parcela, -1) < 0
         or p_entrada + p_parcelas * p_valor_parcela <= 0 then
        raise exception 'CONDICAO_INVALIDA';
      end if;
      v_entrada := p_entrada; v_parcelas := p_parcelas; v_valor := p_valor_parcela; v_carencia := 0;
      v_meio := coalesce(nullif(btrim(p_meio), ''), 'PIX/boleto');
      v_nome := 'Condição combinada na venda';
    end if;
    v_total := v_entrada + v_parcelas * v_valor;
    -- Venda de hoje fica com a hora de agora; venda de outro dia, ao meio-dia de Brasília.
    v_vendido := case when p_dia_venda = (now() at time zone 'America/Sao_Paulo')::date then now()
                      else (p_dia_venda + time '12:00') at time zone 'America/Sao_Paulo' end;
    v_venda := jsonb_build_object(
      'oferta_id', p_oferta, 'oferta', v_oferta_nome, 'condicao', v_nome,
      'entrada', v_entrada, 'parcelas', v_parcelas, 'valor_parcela', v_valor,
      'carencia_meses', v_carencia, 'meio', v_meio, 'total', v_total,
      'cheia', v_total >= 28000, 'entrada_como', left(coalesce(p_entrada_como, ''), 60),
      'primeira_parcela', p_primeira_parcela, 'referido', coalesce(p_referido, false),
      'pedido_id', null, 'dia', p_dia_venda, 'lancada', true);
  end if;

  insert into public.leads (nome, whatsapp, instagram, email, origem, perfil, observacao,
    sdr_id, sdr_origem_id, closer_id, inicio, status, agendado_em, proposta, obs_closer, venda, vendido_em)
  values (btrim(p_nome), btrim(p_whatsapp), btrim(coalesce(p_instagram, '')),
    lower(btrim(coalesce(p_email, ''))), p_origem, nullif(p_perfil, ''), btrim(coalesce(p_observacao, '')),
    v_sdr, v_sdr, v_closer, p_inicio, p_status, p_inicio, p_proposta, btrim(coalesce(p_obs_closer, '')),
    v_venda, v_vendido)
  returning id into v_id;

  insert into public.lead_eventos (lead_id, quem, tipo, para_status, detalhe)
  values (v_id, v_eu, 'lancou', p_status, jsonb_build_object('closer_id', v_closer, 'inicio', p_inicio));
  if p_status = 'venda' then
    insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
    values (v_id, v_eu, 'venda', 'realizada', 'venda', jsonb_build_object('total', v_total));
    -- O gatilho já criou a parceria; o que a venda contou vai para a ficha.
    update public.parcerias set
      objetivo = left(coalesce(btrim(p_objetivo), ''), 2000),
      observacao = left(coalesce(btrim(p_contexto), ''), 4000)
    where lead_id = v_id;
  end if;
  return v_id;
end $$;
revoke execute on function public.lancar_lead(text, text, text, text, text, text, text, uuid, uuid, timestamptz,
  text, text, numeric, uuid, uuid, numeric, int, numeric, text, text, date, boolean, date, text, text) from public, anon;
grant execute on function public.lancar_lead(text, text, text, text, text, text, text, uuid, uuid, timestamptz,
  text, text, numeric, uuid, uuid, numeric, int, numeric, text, text, date, boolean, date, text, text) to authenticated;

-- Venda registrada na ficha do CRM: o closer já conta o objetivo do expert e o
-- contexto para o estrategista. Só preenche o que veio escrito.
create function public.notas_da_venda(p_lead uuid, p_objetivo text, p_contexto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['closer', 'admin']);
  v_lead public.leads := public._lead_da_closer(p_lead, v_eu);
begin
  if v_lead.status <> 'venda' then raise exception 'LEAD_INVALIDO'; end if;
  update public.parcerias set
    objetivo = case when coalesce(btrim(p_objetivo), '') <> '' then left(btrim(p_objetivo), 2000) else objetivo end,
    observacao = case when coalesce(btrim(p_contexto), '') <> '' then left(btrim(p_contexto), 4000) else observacao end,
    atualizado_em = now()
  where lead_id = p_lead;
end $$;
revoke execute on function public.notas_da_venda(uuid, text, text) from public, anon;
grant execute on function public.notas_da_venda(uuid, text, text) to authenticated;
