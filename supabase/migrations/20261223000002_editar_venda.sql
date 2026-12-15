-- Editar venda (Ricardo, 15/12/2026: "se atualmente não é possível editar
-- alguma venda, preciso que você torne isso possível").
-- O closer da venda e o admin corrigem oferta, condição (da tabela ou
-- digitada), forma da entrada, 1ª parcela, referido e o dia da venda.
-- O que mais estiver guardado na venda (lançada pelo Novo cliente, pedido de
-- condição aprovado) continua. Mês de comissão fechado (o antigo ou o novo)
-- recusa. Trocar o dia da venda anda junto a linha do tempo e os prazos da
-- parceria, que contam a partir dele.

create function public.editar_venda(
  p_lead uuid, p_dia_venda date, p_oferta uuid, p_condicao uuid,
  p_entrada numeric, p_parcelas int, p_valor_parcela numeric, p_meio text,
  p_entrada_como text, p_primeira_parcela date, p_referido boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := public._eu(array['closer', 'admin']);
  v_lead public.leads := public._lead_da_closer(p_lead, v_eu);
  v_antes jsonb := v_lead.venda;
  v_dia_antes date;
  v_oferta_nome text; v_nome text;
  v_entrada numeric; v_parcelas int; v_valor numeric; v_carencia int; v_meio text; v_total numeric;
  v_vendido timestamptz;
  v_delta int;
begin
  if v_lead.status <> 'venda' or v_antes is null then raise exception 'SEM_VENDA'; end if;
  v_dia_antes := (v_lead.vendido_em at time zone 'America/Sao_Paulo')::date;
  if p_dia_venda is null or p_dia_venda > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'VENDA_DATA';
  end if;
  if exists (select 1 from public.comissao_meses m
             where m.status = 'fechado'
               and m.mes in (date_trunc('month', p_dia_venda)::date, date_trunc('month', v_dia_antes)::date)) then
    raise exception 'MES_FECHADO';
  end if;

  if p_condicao is not null then
    select c.entrada, c.parcelas, c.valor_parcela, c.carencia_meses, c.meio, c.nome, o.nome
      into v_entrada, v_parcelas, v_valor, v_carencia, v_meio, v_nome, v_oferta_nome
    from public.oferta_condicoes c join public.ofertas o on o.id = c.oferta_id
    where c.id = p_condicao and c.oferta_id = p_oferta;
    if v_oferta_nome is null then raise exception 'CONDICAO_INVALIDA'; end if;
  else
    -- A oferta pode ter sido desativada depois da venda: vale a da própria venda.
    select nome into v_oferta_nome from public.ofertas
    where id = p_oferta and (ativa or p_oferta::text = v_antes ->> 'oferta_id');
    if v_oferta_nome is null
       or coalesce(p_entrada, -1) < 0 or coalesce(p_parcelas, -1) not between 0 and 60
       or coalesce(p_valor_parcela, -1) < 0
       or p_entrada + p_parcelas * p_valor_parcela <= 0 then
      raise exception 'CONDICAO_INVALIDA';
    end if;
    v_entrada := p_entrada; v_parcelas := p_parcelas; v_valor := p_valor_parcela;
    v_meio := coalesce(nullif(btrim(p_meio), ''), v_antes ->> 'meio', 'PIX/boleto');
    -- Mesmos números da venda: guarda o nome e a carência que ela já tinha.
    if p_oferta::text = v_antes ->> 'oferta_id'
       and v_entrada = (v_antes ->> 'entrada')::numeric
       and v_parcelas = (v_antes ->> 'parcelas')::int
       and v_valor = (v_antes ->> 'valor_parcela')::numeric then
      v_nome := v_antes ->> 'condicao';
      v_carencia := coalesce((v_antes ->> 'carencia_meses')::int, 0);
    else
      v_nome := 'Condição combinada na venda';
      v_carencia := 0;
    end if;
  end if;
  v_total := v_entrada + v_parcelas * v_valor;

  v_vendido := case
    when p_dia_venda = v_dia_antes then v_lead.vendido_em
    when p_dia_venda = (now() at time zone 'America/Sao_Paulo')::date then now()
    else (p_dia_venda + time '12:00') at time zone 'America/Sao_Paulo' end;

  update public.leads set
    vendido_em = v_vendido,
    atualizado_em = now(),
    venda = v_antes || jsonb_build_object(
      'oferta_id', p_oferta, 'oferta', v_oferta_nome, 'condicao', v_nome,
      'entrada', v_entrada, 'parcelas', v_parcelas, 'valor_parcela', v_valor,
      'carencia_meses', v_carencia, 'meio', v_meio, 'total', v_total,
      'cheia', v_total >= 28000, 'entrada_como', left(coalesce(p_entrada_como, ''), 60),
      'primeira_parcela', p_primeira_parcela, 'referido', coalesce(p_referido, false),
      'dia', p_dia_venda,
      'pedido_id', case when p_condicao is null and v_nome = v_antes ->> 'condicao'
                        then v_antes -> 'pedido_id' else 'null'::jsonb end)
  where id = p_lead;

  -- A linha do tempo e os prazos da parceria contam do dia da venda.
  v_delta := p_dia_venda - v_dia_antes;
  if v_delta <> 0 then
    update public.parcerias set inicio = inicio + v_delta where lead_id = p_lead;
    update public.parceria_entregas e set prazo = e.prazo + v_delta
    from public.parcerias p where p.lead_id = p_lead and e.parceria_id = p.id and e.prazo is not null;
    update public.parceria_passos s set prazo = s.prazo + v_delta
    from public.parcerias p where p.lead_id = p_lead and s.parceria_id = p.id and s.prazo is not null;
  end if;

  insert into public.lead_eventos (lead_id, quem, tipo, de_status, para_status, detalhe)
  values (p_lead, v_eu, 'editou_venda', 'venda', 'venda', jsonb_build_object(
    'total_antes', (v_antes ->> 'total')::numeric, 'total', v_total,
    'dia_antes', v_dia_antes, 'dia', p_dia_venda));
end $$;

revoke execute on function public.editar_venda(uuid, date, uuid, uuid, numeric, int, numeric, text, text, date, boolean) from public, anon;
grant execute on function public.editar_venda(uuid, date, uuid, uuid, numeric, int, numeric, text, text, date, boolean) to authenticated;
