-- Cliente de parceria novo: continua indo para o estrategista ativo (com login)
-- com menos parcerias ativas; no empate, agora é sorteio (Ricardo, 18/12/2026:
-- "quero que o critério de desempate seja aleatório, e não por ordem alfabética").
-- volatile por causa do random(): o sorteio acontece a cada venda.
create or replace function public._escolher_estrategista()
returns uuid
language sql
volatile
security definer
set search_path = ''
as $$
  select p.id from public.perfis p
  where p.papel = 'estrategista' and p.ativo and p.user_id is not null
  order by (select count(*) from public.parcerias pa
            where pa.estrategista_id = p.id and pa.status = 'ativa'), random()
  limit 1;
$$;
revoke execute on function public._escolher_estrategista() from public, anon, authenticated;
