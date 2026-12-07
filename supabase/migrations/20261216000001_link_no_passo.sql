-- Link pronto para copiar em passos do playbook (Ricardo, 07/12/2026: "deixe
-- fácil para os estrategistas terem o link do forms a enviar no grupo para o
-- expert"). O link mora no modelo do passo: a ficha lê pelo modelo_id, então
-- vale para clientes novos e antigos, e trocar o link aqui troca para todos.

alter table public.passo_modelos
  add column link text check (link is null or link ~ '^https?://');

update public.passo_modelos set link = 'https://yayforms.link/pEe9wvJ'
where ativo and ordem in (30, 40)
  and titulo in ('Enviar as 3 aulas, o formulário e o link de agenda da 1ª call',
                 'Cobrar formulário e aulas no grupo, se pendentes; confirmar a 1ª call');
