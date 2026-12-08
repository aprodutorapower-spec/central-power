-- Call 1 (onboarding) passa a ser marcada entre o D5 e o D7 (Ricardo, 08/12/2026):
-- dá tempo de o expert preencher o formulário e assistir às aulas.
-- O passo vai para o D7 (o prazo final da janela, para o aviso de atraso só sair
-- depois do D7) e o título diz a janela. A guia do playbook da call 1 (antes no
-- D5) passa para o D7, para o botão "Abrir playbook" continuar ao lado da call.

update public.passo_modelos
   set dia = 7,
       titulo = 'Call 1 (D5 a D7): boas-vindas, objetivos e o que o expert precisa mandar'
 where tipo = 'call' and titulo like 'Call 1:%';

update public.passo_modelos
   set titulo = 'Enviar as 3 aulas, o formulário e o link de agenda da 1ª call (D5 a D7)'
 where titulo = 'Enviar as 3 aulas, o formulário e o link de agenda da 1ª call';

-- Parcerias em andamento: só passos ainda não feitos.
update public.parceria_passos
   set prazo = prazo + (7 - dia),
       dia = 7,
       titulo = 'Call 1 (D5 a D7): boas-vindas, objetivos e o que o expert precisa mandar'
 where tipo = 'call' and titulo like 'Call 1:%' and feito_em is null and dia = 5;

update public.parceria_passos
   set titulo = 'Call 1 (D5 a D7): boas-vindas, objetivos e o que o expert precisa mandar'
 where tipo = 'call' and titulo like 'Call 1:%';

update public.parceria_passos
   set titulo = 'Enviar as 3 aulas, o formulário e o link de agenda da 1ª call (D5 a D7)'
 where titulo = 'Enviar as 3 aulas, o formulário e o link de agenda da 1ª call';

update public.playbook_guias set dia = 7, atualizado_em = now()
 where dia = 5 and not exists (select 1 from public.playbook_guias where dia = 7);
