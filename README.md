# Controle de Lançamentos (Power)

Painel onde cada estrategista da Power registra os experts e os lançamentos pagos que cuida, e onde o Ricardo acompanha tudo num lugar só.

Endereço: https://central-power.vercel.app

## Quem vê o quê

- **Estrategista:** vê e edita só os próprios experts e lançamentos.
- **Admin (Ricardo):** vê e edita tudo.
- Sem login não se vê nada. Essa separação é garantida no banco de dados, não só na tela.

## Visão geral (admin)

É a primeira tela do admin e responde a uma pergunta: **com quem falar primeiro, e por quê**.

- **Onde começar:** o estrategista mais urgente, só com os problemas em uma frase (por exemplo: "2 lançamentos abaixo da meta de ingressos, CPA 34% acima da meta, 1 lançamento com grupo de WhatsApp abaixo de 95%") e um botão para abrir os lançamentos dele.
- **Precisam de atenção:** os estrategistas que têm algo abaixo da meta ou sem dados, do pior para o melhor. Cada cartão mostra a situação (cor, ícone e texto), quantos lançamentos estão abaixo / na meta / acima, ingressos contra a meta, CPA médio contra a meta, o pior lançamento com o motivo e o lançamento mais defasado.
- **Sem nada abaixo da meta:** os demais, em uma linha cada, para não competir por atenção.
- **Sem meta definida:** lançamentos que ainda precisam de meta, com preenchimento direto na lista. O botão **Sem tráfego pago** tira o lançamento da cobrança de CPA (ele deixa de aparecer como "sem meta").

O estrategista aparece com a urgência do seu pior lançamento. Clicar nele abre a visão do estrategista.

## Visão do estrategista

Todos os lançamentos ativos de um estrategista numa tela só, do pior para o melhor. Os que estão na meta ou acima ficam recolhidos em **Em dia (N)**, no fim.

Cada lançamento é um cartão com o expert, o tipo, quantos dias faltam para o D0 (ou "D+N" depois dele) e o **motivo da urgência** em destaque. Abaixo, oito blocos do mesmo tamanho:

- Em cima: **Ingressos** (vendidos, meta, esperado até hoje e a barra com o risco do ritmo), **CPA** (atual, meta ou teto de mercado, e a seta de tendência), **Grupo de WhatsApp** (contra o mínimo de 95%) e **Ticket médio** (receita ÷ ingressos).
- Embaixo: **Verba investida** (com o percentual do total previsto) ao lado de **Ingressos + order bumps** (a receita das vendas), depois **Próximo na linha do tempo** e **Checkpoints atrasados**.

No rodapé do cartão ficam os botões e o status marcado pelo estrategista, com há quanto tempo ele atualizou.

Botões do cartão:

- **Copiar cobrança:** copia um texto curto e cordial, com os números do problema, pronto para colar no WhatsApp. Só copia; não envia nada. Não aparece quando não há o que cobrar.
- **Clicar em qualquer ponto do cartão** abre uma janela no meio da tela com a linha do tempo completa, sem sair da página. Dá para marcar checkpoints como feitos ali mesmo.
- **Abrir lançamento:** vai para a página completa.

**← Visão geral** volta para a visão geral na mesma altura em que ela estava.

O estrategista vê a mesma tela dos próprios lançamentos, em **Meus lançamentos** (é onde ele cai ao entrar), sem o botão de cobrança.

### Rotina de 5 minutos

1. Abra a **Visão geral** e leia "Onde começar".
2. Clique no estrategista. Leia o motivo de cada cartão que não está em "Em dia".
3. Clique em **Copiar cobrança** e cole no WhatsApp dele.
4. Volte e passe para o próximo de "Precisam de atenção".

## Estrategistas: incluir, liberar acesso e excluir

Tudo em **Estrategistas**, no menu do admin.

**Incluir:** digite o nome no campo do topo e clique em **Adicionar**. Ele aparece como "Pendente", ainda sem acesso.

**Liberar o acesso:**

1. No cartão dele, digite o e-mail e clique em **Gerar link de acesso**.
2. Clique em **Copiar link** e envie para ele (WhatsApp, por exemplo). O link vale 24 horas e funciona uma única vez.
3. Ele abre o link e **cria a própria senha** ali mesmo. Em seguida o sistema leva ao login: ele entra com e-mail e senha e cai em **Meus experts**. O link só é gasto quando a senha é salva: abrir o link e fechar sem terminar não o invalida.
4. Se ele esquecer a senha, gere um link novo no mesmo lugar.

Situações: **Pendente** (ainda sem acesso), **Convidado** (link gerado, ainda não entrou) e **Ativo** (já entrou).

**Excluir quem saiu da equipe:** no cartão dele, clique em **Excluir estrategista** e confirme. O acesso é apagado na hora e não dá para desfazer. Os experts e lançamentos dele **continuam no sistema**, no grupo "Sem responsável", até você escolher outro estrategista em **Experts**. O nome dele permanece no histórico das atualizações e dos checkpoints já feitos.

## Como cadastrar um expert

- **Estrategista:** em **Meus experts** (no menu), digite o nome e clique em **Adicionar**. O expert já fica no nome dele.
- **Admin:** em **Experts**, digite o nome, escolha o estrategista responsável e clique em **Adicionar**. Para mudar o responsável depois, escolha outro nome na lista ao lado do expert.

## Como cadastrar um lançamento

1. Em **Experts** (ou **Meus experts**), clique no expert.
2. Clique em **Novo lançamento**.
3. Dê um nome, escolha o tipo (**LP**, evento único, ou **LPS**, semanal 5+1) e informe o **D0** (dia do evento; no LPS, a segunda-feira da aula 1).
4. O sistema sugere as outras datas: **DP0** (só no LPS, D0+6) e **DFC** (LP: D0+4; LPS: DP0+2), que podem ser ajustadas. **M0** e **DV0** (início da venda de ingressos) são opcionais. O **DE0** não é preenchido: o sistema usa D0-7 e move junto quando o D0 muda. Cada data tem um "?" ao lado explicando o que ela é.
5. Preencha as **metas**: a **meta de ingressos** é obrigatória para o estrategista na criação. A **verba total prevista** e a **meta de CPA** são opcionais (em branco, o CPA usa o dobro do ticket médio). O ticket médio não é digitado: o sistema calcula conforme as vendas saem.
6. Clique em **Salvar lançamento**.

Lançamento com D0 no futuro aparece como **Previsto**; entre o D0 e o DFC, **Em andamento**; depois do DFC, **Carrinho fechado**. Quando acabar de vez, abra o lançamento e clique em **Encerrar lançamento** (dá para reabrir).

## Produtos da Berry, retorno e turmas

Na tela **Berry** do expert, cada lançamento tem três escolhas:

- **Produto do ingresso:** de onde vêm os ingressos vendidos e a receita.
- **Também somam na receita de ingressos:** gravação e outros produtos vendidos junto ou à parte. Nenhuma compra é somada duas vezes.
- **Produto principal:** o que é vendido no evento. Conta do dia do evento (ou do pitch) até o fim do carrinho.

Com isso o cartão e a página do lançamento mostram a faixa **Retorno**: ROI de ingressos (receita contra a verba), vendas e faturamento do produto principal e o **CAC** (verba ÷ vendas do produto principal).

**Turmas do semanal (LPS):** cada turma é um lançamento. A partir do D0, o cartão oferece **Criar próxima turma**, que copia metas, produtos e conta de anúncios, anda as datas uma semana e ajusta as datas do filtro do Meta. Como todas as turmas vendem o mesmo produto, cada uma conta só os ingressos do seu período.

**Teste de conexão com o Meta Ads:** na página do lançamento, informe o número da conta de anúncios e clique em **Testar conexão com o Meta Ads**. Em cerca de um minuto a tela diz se a conta já pode ser lida ou por que não.

**Verba parada:** com a captação aberta e o Meta Ads sendo lido normalmente, se o investido ficar 8 horas ou mais sem subir, o cartão mostra a faixa **Verba parada** e o aviso vira tarefa no Asana. É o sinal de anúncio parado (cartão recusado, conta bloqueada, campanha pausada). Depois do fim da captação o sistema não avisa.

## Evento de Black

Para quem não faz lançamento pago nem gratuito: reativação de quem já comprou ou participou de algo com o expert. Disparos para grupos e listas antigas levam as pessoas para o grupo do evento, e o produto principal é vendido numa live.

- **Datas:** início da captação (DV0) e dia do evento (D0). O fechamento do carrinho é sugerido 4 dias depois.
- **Meta principal:** pessoas no grupo, com o ritmo esperado do início da captação até o evento.
- **Convidados (disparos feitos):** quantas pessoas receberam o convite; o cartão mostra a % que entrou no grupo.
- **Comparecimento na live:** a partir do dia do evento, com a % sobre as pessoas no grupo.
- **Faturamento do produto principal:** da Berry, se o produto estiver ligado; se não, digitado na atualização.
- **Tráfego pago é opcional:** com anúncio, verba e CPL (meta de CPL opcional); sem anúncio, marque "Sem tráfego pago".

## Lançamento gratuito (LG)

Terceiro tipo de lançamento, ao lado do LP e do LPS: não vende ingresso, capta leads de graça para um evento online.

- **Leads no lugar de ingressos:** meta de leads e leads captados (digitados na atualização; não há Berry).
- **CPL no lugar de CPA:** verba dividida pelos leads que vieram do tráfego (ou por todos os leads, enquanto o Meta não informar). A meta de CPL é obrigatória ao criar, porque não existe ticket para servir de régua.
- **Participação ao vivo:** quantas pessoas entraram no evento, com a porcentagem sobre os leads.
- **Retenção até o final:** quantas ficaram até o fim, com a porcentagem sobre quem entrou.
- **Grupo de WhatsApp:** aparece com a porcentagem dos leads, mas não tem mínimo nem deixa o lançamento "abaixo da meta".
- A linha do tempo tem checkpoints próprios, editáveis em **Modelos de checkpoint**.

## CPA, vendas do tráfego e vendas orgânicas

O **CPA** é a verba investida dividida pelas vendas de ingresso que vieram do tráfego pago. As vendas **orgânicas** não entram nessa conta: só somam no total de ingressos. A meta de CPA, o teto do dobro do ticket e o "abaixo da meta" olham para esse CPA.

As vendas do tráfego são, por enquanto, as compras que o Meta Ads atribui às campanhas do lançamento (as mesmas que entram na verba); o restante dos ingressos é orgânico. O cartão mostra a divisão na faixa **Tráfego x orgânico**, e a página do lançamento e o histórico também. Como o Meta conta pelo pixel, o número pode diferir um pouco da Berry; quando a Berry passar a informar a origem de cada venda, a fonte será trocada.

Lançamento sem Meta Ads ligado não tem como separar as vendas: nele o CPA continua sendo a verba dividida por todos os ingressos, e a tela avisa ("sem dado do tráfego").

## Comparecimento no evento

A partir do dia do evento (D0), a atualização do lançamento ganha o bloco **Comparecimento no evento**: quantas pessoas estiveram presentes. No **LP** é um número só; no **LPS** são seis, um por aula e um para o pitch, preenchidos conforme forem acontecendo. O cartão mostra cada número e a porcentagem sobre os ingressos vendidos. É um número separado do **grupo de WhatsApp**, que continua existindo.

## Agenda do dia para o robô de WhatsApp

O robô que avisa os estrategistas no WhatsApp lê a agenda do dia em `https://central-power.vercel.app/api/cron/agenda`, enviando o cabeçalho `Authorization: Bearer <ROBO_SEGREDO>`. É só leitura. A resposta lista cada lançamento ativo com o que acontece hoje e amanhã na linha do tempo, a situação, o motivo, os checkpoints atrasados, os avisos de conexão e os números principais. Para consultar outro dia, acrescente `?dia=AAAA-MM-DD`. O robô não recebe nenhuma chave do banco.

## Excluir um lançamento

Só o admin. Na página do lançamento, clique em **Excluir lançamento** e confirme. Apaga o lançamento, os checkpoints e todo o histórico de métricas, sem volta. Para só tirar do painel e guardar o histórico, use **Encerrar lançamento**.

## Verba pelo Meta Ads (automática)

Só o admin configura. Em **Editar lançamento**, no bloco **Verba pelo Meta Ads**:

- **Conta de anúncios (número):** o número da conta no Gerenciador de Anúncios.
- **Palavras no nome das campanhas:** separadas por vírgula. Só entram as campanhas cujo nome tem todas elas. Exemplo: `Vendas, 31/10 - LCTO`.
- **Contar a verba a partir de:** em branco, vale o início das vendas.

Com isso preenchido, a verba investida é atualizada sozinha três vezes ao dia (9h10, 12h10 e 18h10 de Brasília) por uma rotina agendada do Claude, que usa o conector do Meta Ads da conta do Ricardo. A rotina aparece em https://claude.ai/code/routines. Se o conector for desconectado, a verba para de atualizar.

Fora dos três horários, o botão **Atualizar pelo Meta Ads agora**, na página do lançamento, pede uma rodada na hora: a verba chega em cerca de um minuto (para todos os lançamentos com Meta ligado) e a tela se atualiza sozinha.

## Aviso de atualização automática

Cada lançamento ativo deveria receber sozinho os ingressos e a receita (Berry) e a verba (Meta Ads), três vezes ao dia. Quando isso não acontece, o cartão do lançamento mostra a faixa **Atualização automática com problema**, dizendo o que houve: Berry ou Meta Ads não conectado, erro na última tentativa, ou sem atualizar desde tal dia e hora. Com tudo em dia, a faixa não aparece. Lançamento marcado como **Sem tráfego pago** não cobra Meta Ads.

Outras proteções, todas silenciosas quando está tudo certo:

- **Rotina parada:** se a rotina da Berry, a do Meta Ads ou a de avisos ficar mais de 16 horas sem rodar, a visão geral mostra a faixa **Atualização automática parada**.
- **Tarefa no Asana:** rotina parada, conexão com erro e lançamento vendendo sem Berry ou sem Meta Ads viram tarefa no projeto **Power Interno**, atribuída ao Ricardo (uma por problema, sem repetir). Quem cria é a rotina "Central Power: avisos no Asana", em https://claude.ai/code/routines, às 9h25, 12h25 e 18h25.
- **Conferência na hora de conectar:** ao escolher o produto da Berry, a tela diz quantos ingressos e quanta receita encontrou. No Meta Ads, o bloco de **Editar lançamento** mostra a última leitura (quantas campanhas entraram na soma) ou o erro; a primeira leitura vem na rodada seguinte.
- **Lançamento terminado:** depois do último marco e do último checkpoint, o cartão sugere **Encerrar lançamento**, que tira o lançamento do painel e desliga as atualizações automáticas dele.

## Metas e status de meta

Cada lançamento tem:

- **Meta de ingressos:** total a vender.
- **Ticket médio do ingresso:** não é preenchido no cadastro. É a receita de ingressos (ingresso + order bumps) dividida pelos ingressos vendidos, atualizada sozinha pela Berry conforme as vendas saem. É a base da régua de mercado do CPA; antes da primeira venda ainda não há teto.
- **Verba total prevista (não obrigatória):** quanto será investido em anúncios no lançamento inteiro. As telas mostram a verba investida até agora contra esse total.
- **Meta de CPA (não obrigatória):** valor máximo aceitável por ingresso. Quando cadastrada, é ela que vale. Em branco, o sistema usa a régua de mercado: **o dobro do ticket do ingresso**. Com a marcação **Sem tráfego pago**, não se cobra CPA.
- **Fim das vendas de ingressos:** em branco, vale o D0. O início é sempre o **DV0** do lançamento (ou o DE0, se não houver DV0); não há um segundo campo para isso.

Quem preenche:

- **O estrategista define as metas ao criar o lançamento** e pode corrigir enquanto a venda de ingressos não começou.
- **A partir do início das vendas (DV0), só o admin altera.** Adiar o DV0 depois disso não reabre as metas. Isso é garantido no banco, não só na tela.
- O admin pode preencher ou corrigir a qualquer momento: na visão geral, no bloco **Sem meta definida**, ou em **Editar lançamento**.

Com as metas, o sistema calcula sozinho, sem guardar no banco:

- **Ritmo esperado:** quantos ingressos deveriam estar vendidos hoje, em linha reta do início ao fim das vendas.
- **Status de ingressos:** **Acima** (10% ou mais acima do esperado), **Na meta** (até 10% para cima ou para baixo) ou **Abaixo**.
- **Status de CPA** (verba ÷ vendas do tráfego): **Acima** quando o CPA está 10% ou mais abaixo da meta (gastando menos), **Na meta** na faixa de 10%, **Abaixo** quando passa da meta em mais de 10%. Sem ingresso vendido, fica "Sem dado".
- **Status do grupo de WhatsApp:** a régua de mercado é ter no grupo **pelo menos 95%** de quem comprou ingresso. Abaixo disso o lançamento fica **Abaixo da meta**, mesmo com ingressos e CPA em ordem: conta como critério principal, entra no motivo e no texto da cobrança. Sem o número do grupo informado, não pune.
- **Sem meta** (falta preencher a meta de ingressos), **Sem dados** (as vendas começaram e não há métricas), **Vendas não começaram** e **Sem tráfego pago** (marcado pelo admin: não se cobra CPA).

A página do lançamento mostra a barra de ingressos com um risco marcando onde deveria estar hoje, e o formulário de atualização mostra as metas e o status enquanto o estrategista digita.

A **urgência** (quem aparece primeiro) usa, nesta ordem: ingressos, CPA e grupo de WhatsApp abaixo da meta (pesa mais quanto mais critérios estiverem abaixo, quando o desvio é grande e quando o D0 está perto), depois checkpoints atrasados, dias sem atualização e status "Em risco". Tudo isso vive em `lib/urgencia.ts`, com os pesos nomeados no topo do arquivo.

## Linha do tempo do lançamento

Ao abrir um lançamento aparecem, em ordem de data, os marcos e os checkpoints (as entregas que precisam estar prontas em cada momento), com o **próximo** em destaque e a contagem de **atrasados**.

- **Verde:** feito, ou vence em mais de 3 dias.
- **Amarelo:** vence hoje ou nos próximos 3 dias.
- **Vermelho:** venceu e continua pendente.
- Marcos (M0, DV0, DE0, D0, DP0, DFC) não são "feitos": só contam os dias e ficam cinza depois que passam.

Em cada checkpoint: **Marcar como feito** (guarda a data e quem marcou) e, em **Mais opções**, trocar a data ou marcar **Não se aplica**. Se o D0 do lançamento mudar, os checkpoints ainda pendentes andam junto.

## Como atualizar um lançamento (estrategista)

Leva menos de 5 minutos e funciona no celular.

1. Em **Meus lançamentos**, clique em **Atualizar lançamento** no cartão e depois no botão **Atualizar lançamento** da página.
2. Escolha o status: **No trilho** (verde), **Atenção** (amarelo) ou **Em risco** (vermelho).
3. Preencha os números até agora: **verba investida**, **ingressos vendidos**, **receita de ingressos** e quantas pessoas estão **no grupo de WhatsApp**. Eles já vêm com os valores da última vez; é só corrigir.
4. Clique em **Salvar atualização**.

O sistema calcula o **CPA** (verba ÷ ingressos), o **ticket médio** (receita de ingressos ÷ ingressos) e o **comparecimento no grupo** (pessoas no grupo de WhatsApp ÷ ingressos). O status (No trilho / Atenção / Em risco) é escolhido por quem atualiza; o status de meta (Abaixo / Na meta / Acima) é calculado pelo sistema. Cada atualização vira uma "foto" datada no **Histórico de métricas**, com quem preencheu, e o topo da página passa a mostrar "Atualizado há X dias" (fica em vermelho quando passa de 7 dias).

## Como editar os modelos de checkpoint

1. Entre como admin e abra **Modelos de checkpoint** no menu.
2. Há uma lista para LP e outra para LPS. Clique num checkpoint para editar o título, o prazo em dias a partir do D0 (negativo é antes, positivo é depois) e a descrição.
3. Use **+ Novo checkpoint** para incluir e **Remover** para tirar.

As mudanças valem só para os lançamentos criados depois; os que já existem não são alterados.

## Conexão com a Berry

Em cada expert há o botão **Conectar Berry**. Cole a chave de API da conta Berry do expert (quem gera é o suporte da Berry; peça uma chave só de leitura) e, em cada lançamento, escolha na lista o produto que é o ingresso. A chave fica guardada cifrada e não aparece de novo para ninguém.

Com o produto escolhido, **ingressos vendidos e receita de ingressos passam a vir da Berry**, sem ninguém digitar:

- **Sozinho, três vezes ao dia:** às 9h, 12h e 18h (horário de Brasília), para todos os lançamentos ativos com produto escolhido.
- **Na hora:** pelo botão **Atualizar pela Berry agora**, no topo da página do lançamento; ao escolher o produto; e toda vez que o estrategista salva uma atualização.
- No formulário de atualização, os campos de ingressos e receita ficam travados com o aviso "Vem da Berry". O estrategista continua preenchendo o status, a verba investida e o grupo de WhatsApp.
- No histórico de métricas, as linhas trazidas pela rotina aparecem como **Berry (automático)**. Se nada mudou desde a última vez, não é criada linha nova.

O que é contado: as vendas **pagas** do produto do ingresso desde o início das vendas (DV0). **Ingressos** é a quantidade vendida do produto. **Receita** é tudo o que entrou nessas compras, ou seja, o ingresso mais os order bumps comprados junto, já com desconto. Vendas reembolsadas não entram.

## Rotina de coordenação: 3 toques por semana

- **Segunda:** o que vence nos próximos 7 dias e quem ainda não atualizou.
- **Quarta:** métricas e atrasos.
- **Sexta, 12h:** painel revisado 1 hora antes da call das 13h.

## Próximos passos

Decisões do Ricardo em 06/12/2026: os lançamentos ficam de lado por enquanto (sem religar Berry e Meta Ads); desligar o Power Desk é com o Haron.

1. **Equipe de vendas:** cadastrar Mavi, Lais e Alicia (social sellers, entram como SDR) e JP e Carol (closers). Falta o e-mail de cada um.
2. **Google Agenda das closers:** pedir a JP e Carol o e-mail Google da agenda que usam e colocar em Google Cloud → Público-alvo → Usuários de teste; depois cada uma conecta em "Meus horários".
3. **Testes da agenda e da Google Agenda** (etapas C e D).
4. **Entrega das parcerias, na sequência:** prazos de cada entrega e os clientes antigos (vendidos antes da Central).
5. Para depois: domínio próprio (também tira a Google Agenda do modo Teste: autorizar no Branding do projeto `central-power-516916`, preencher página inicial, `/privacidade` e `/termos`, Publicar app e trocar o endereço de retorno); avisos e cobrança pelo robô de WhatsApp; financeiro, biblioteca de textos e política de comissão.

## Cópia diária do banco

Todo dia às 3h de Brasília a Vercel chama `/api/cron/backup` (agendada no `vercel.json`): a função `exportar_banco()` lê todas as tabelas e os logins, a cópia é compactada, criptografada com `BACKUP_SEGREDO` e guardada no Vercel Blob privado `central-power-backups` (fora do Supabase, de propósito). Ficam 60 dias. A chave tem cópia em `~/.config/supabase-power/backup_segredo`: sem ela a cópia não abre. Para abrir uma cópia: `node --env-file=.env.local scripts/abrir-copia.mjs [AAAA-MM-DD]` na pasta de build; sai um JSON com uma lista por tabela, para restaurar num projeto novo depois de rodar as migrations.

## Para quem for mexer no código

- Next.js + Tailwind, Supabase (login e banco), publicado na Vercel.
- Mudanças de banco ficam em `supabase/migrations`, numeradas.
- Testes do cálculo de urgência e da ordenação do painel (com cenários fictícios, sem tocar no banco): `npm test`.
- Teste de isolamento entre estrategistas: `node --env-file=.env.local scripts/isolamento.mjs`. Ele cria dados fictícios, testa e apaga tudo no final.
- A página antiga da Central Power está guardada em `/legado.html`.
