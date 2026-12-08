-- Guias do playbook oficial por dia (Ricardo, 07/12/2026): o documento
-- "[PARCERIAS POWER] Playbook de entrega padrão" tem uma guia por D (D1, D5…).
-- Cada passo da linha do tempo cujo D tem guia mostra o link direto dela.
-- O admin cola o link de cada guia nova em "Entregas padrão". Substitui o link
-- do formulário no passo (a guia do D1 já traz as mensagens).

create table public.playbook_guias (
  dia int primary key check (dia between 0 and 365),
  url text not null check (url ~ '^https://docs\.google\.com/'),
  atualizado_em timestamptz not null default now()
);

alter table public.playbook_guias enable row level security;
revoke all on public.playbook_guias from anon, authenticated;
grant select, insert, update, delete on public.playbook_guias to authenticated;
create policy playbook_guias_ver on public.playbook_guias for select to authenticated
  using (public.meu_papel() in ('admin', 'estrategista'));
create policy playbook_guias_inserir on public.playbook_guias for insert to authenticated
  with check (public.eh_admin());
create policy playbook_guias_alterar on public.playbook_guias for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
create policy playbook_guias_apagar on public.playbook_guias for delete to authenticated
  using (public.eh_admin());

insert into public.playbook_guias (dia, url) values
  (1, 'https://docs.google.com/document/d/1RI0wO1Wtrq-vbvLIkCaFA2LbETwPF2rMtvSw6JrT1io/edit?tab=t.2swebjv4k2sh'),
  (5, 'https://docs.google.com/document/d/1RI0wO1Wtrq-vbvLIkCaFA2LbETwPF2rMtvSw6JrT1io/edit?tab=t.dgduv6a6p87');

alter table public.passo_modelos drop column link;

-- Nome do grupo como está no playbook oficial.
update public.passo_modelos
set titulo = 'Criar o grupo "Power & [expert]" e enviar as 3 mensagens de boas-vindas'
where titulo = 'Criar o grupo "Power | [expert] | Parceria" e enviar a mensagem de boas-vindas';
update public.parceria_passos
set titulo = 'Criar o grupo "Power & [expert]" e enviar as 3 mensagens de boas-vindas'
where titulo = 'Criar o grupo "Power | [expert] | Parceria" e enviar a mensagem de boas-vindas';

-- Título da call 1 mais curto, para caber numa linha ao lado do botão (o "ata
-- no grupo logo depois" está na guia do D5).
update public.passo_modelos
set titulo = 'Call 1: boas-vindas, objetivos, expectativas e o que o expert precisa mandar'
where titulo = 'Call 1: boas-vindas, objetivos, expectativas e lista do que o expert precisa mandar (ata no grupo logo depois)';
update public.parceria_passos
set titulo = 'Call 1: boas-vindas, objetivos, expectativas e o que o expert precisa mandar'
where titulo = 'Call 1: boas-vindas, objetivos, expectativas e lista do que o expert precisa mandar (ata no grupo logo depois)';
