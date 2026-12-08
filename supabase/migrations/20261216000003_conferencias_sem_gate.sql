-- Ricardo, 07/12/2026: "gate é horrível, não faço ideia do que você quer dizer".
-- Os pontos de verificação do playbook passam a se chamar "Conferência" na
-- tela (o valor interno de tipo continua 'gate'). Troca no modelo e nos
-- clientes que já têm a linha do tempo.
create temporary table _troca (de text, para text) on commit drop;
insert into _troca values
  ('Gate: call 1 feita, aulas assistidas, formulário respondido',
   'Conferir se a call 1 foi feita, as aulas assistidas e o formulário respondido'),
  ('Gate: produto, oferta e PDF aprovados',
   'Conferir se produto, oferta e PDF de vendas estão aprovados'),
  ('Gate: entregas 1 a 5 aprovadas e expert agendando reuniões de venda',
   'Conferir se as entregas 1 a 5 estão aprovadas e o expert já agenda reuniões de venda'),
  ('Gate: IA de roteiros concluída e data do planejamento confirmada com o Mac',
   'Conferir se a IA de roteiros está pronta e a data do planejamento confirmada com o Mac'),
  ('Gate de fechamento: entregas concluídas, NPS e indicações registrados; Ricardo audita e marca concluído',
   'Conferência final: entregas concluídas, NPS e indicações registrados; Ricardo confere e marca concluído');

update public.passo_modelos m set titulo = t.para from _troca t where m.titulo = t.de;
update public.parceria_passos p set titulo = t.para from _troca t where p.titulo = t.de;
