-- Perguntas por áudio antes da call 1 (Ricardo, 11/12/2026: atualização do
-- playbook oficial, guia D1, "Perguntas por áudio · antes da call 1"). Depois
-- que o expert responde o formulário e escolhe o horário, o titular manda 3
-- etapas de perguntas, uma por vez, que o expert responde por áudio; antes da
-- call 1 o titular ouve tudo e define nicho e mecanismo. A cobrança do D3 e a
-- conferência do D7 passam a incluir os áudios.
--
-- Só o modelo muda: vale para os clientes que entrarem daqui em diante. O
-- cliente em andamento já passou da call 1 e não ganha passos atrasados.

insert into public.passo_modelos (dia, titulo, quem, tipo, ordem) values
  (2, 'Enviar as perguntas por áudio, uma etapa por vez', 'Titular', 'passo', 35),
  (7, 'Ouvir os áudios e definir nicho e mecanismo para a call 1', 'Titular', 'passo', 45);

update public.passo_modelos
   set titulo = 'Cobrar formulário, aulas e áudios no grupo, se pendentes; confirmar a 1ª call'
 where titulo = 'Cobrar formulário e aulas no grupo, se pendentes; confirmar a 1ª call';

update public.passo_modelos
   set titulo = 'Conferir call 1, aulas, formulário e áudios das perguntas'
 where titulo = 'Conferir se a call 1 foi feita, as aulas assistidas e o formulário respondido';

-- As perguntas estão na guia D1 do playbook: o passo do D2 ganha o mesmo
-- botão "Abrir playbook" (o admin pode trocar em Entregas padrão).
insert into public.playbook_guias (dia, url)
select 2, url from public.playbook_guias where dia = 1
on conflict (dia) do nothing;
