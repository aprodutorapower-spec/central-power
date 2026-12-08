-- Ricardo, 07/12/2026: "quem fala lista de asks? deixa isso numa língua de gente".
-- Troca o título da call 1 no modelo e nos clientes que já têm a linha do tempo.
update public.passo_modelos
set titulo = 'Call 1: boas-vindas, objetivos, expectativas e lista do que o expert precisa mandar (ata no grupo logo depois)'
where titulo = 'Call 1: onboarding, objetivos, expectativas e lista de asks (ata no grupo logo depois)';

update public.parceria_passos
set titulo = 'Call 1: boas-vindas, objetivos, expectativas e lista do que o expert precisa mandar (ata no grupo logo depois)'
where titulo = 'Call 1: onboarding, objetivos, expectativas e lista de asks (ata no grupo logo depois)';
