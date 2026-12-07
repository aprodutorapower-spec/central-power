-- Links de venda (Ricardo, 07/12/2026, no molde da Central Comercial do PMM):
-- os checkouts que a closer manda para o lead. Admin e closer leem; só o admin
-- grava. Sem acesso anônimo.

create table public.links_venda (
  id uuid primary key default gen_random_uuid(),
  produto text not null default 'Parceria Power',
  valor numeric(12, 2) not null check (valor > 0),
  condicao text not null default '',
  gateway text not null default 'Berry',
  url text not null check (url ~ '^https?://'),
  ordem int not null default 50,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

alter table public.links_venda enable row level security;

create policy links_venda_ver on public.links_venda for select to authenticated
  using (public.meu_papel() in ('admin', 'closer'));
create policy links_venda_admin on public.links_venda for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

insert into public.links_venda (valor, condicao, url, ordem) values
  (8000, 'Pix ou até 12x com juros', 'https://checkout.berrypay.com.br/BOE65Kw-?offer=eJd2OkBK', 10),
  (4000, 'Até 12x com juros', 'https://checkout.berrypay.com.br/BOE65Kw-?offer=EGdt1JaO', 20),
  (3500, '1x no cartão ou Pix', 'https://checkout.berrypay.com.br/BOE65Kw-?offer=nSe1O_Fi', 30),
  (3000, 'Pix ou até 12x com juros', 'https://checkout.berrypay.com.br/BOE65Kw-?offer=Mwq2xyVj', 40);
