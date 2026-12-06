-- Cópia diária do banco (Ricardo, 06/12/2026: "a cópia automática feita por
-- você é o melhor caminho"). O plano gratuito do Supabase não tem backup e o
-- projeto antigo já foi apagado uma vez. A rotina /api/cron/backup (Vercel)
-- chama esta função, criptografa o resultado e guarda fora do Supabase, no
-- Vercel Blob privado. Só a chave de serviço chama.
create function public.exportar_banco()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text;
  v jsonb;
  tabelas jsonb := '{}';
begin
  for t in
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x', t) into v;
    tabelas := tabelas || jsonb_build_object('public.' || t, v);
  end loop;
  -- Os logins, para quem entrar não precisar de senha nova numa restauração.
  select coalesce(jsonb_agg(to_jsonb(u)), '[]') into v from auth.users u;
  tabelas := tabelas || jsonb_build_object('auth.users', v);
  select coalesce(jsonb_agg(to_jsonb(i)), '[]') into v from auth.identities i;
  tabelas := tabelas || jsonb_build_object('auth.identities', v);
  return jsonb_build_object('gerado_em', now(), 'tabelas', tabelas);
end $$;
revoke execute on function public.exportar_banco() from public, anon, authenticated;
grant execute on function public.exportar_banco() to service_role;
