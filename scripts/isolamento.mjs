// Prova de isolamento entre estrategistas, direto nas regras do banco.
// Cria usuários e dados FICTÍCIOS, testa e apaga tudo no final.
// Rodar com: node --env-file=.env.local scripts/isolamento.mjs
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICO = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !ANON || !SERVICO) {
  console.error("Faltam variáveis de ambiente (ver .env.example).");
  process.exit(1);
}

const semSessao = { auth: { autoRefreshToken: false, persistSession: false } };
const servico = createClient(URL, SERVICO, semSessao);
const MARCA = "TESTE ISOLAMENTO";
let falhas = 0;

function confere(descricao, ok) {
  console.log(`${ok ? "ok   " : "FALHA"} ${descricao}`);
  if (!ok) falhas += 1;
}

async function criarPessoa(apelido, papel) {
  const email = `isolamento-${apelido}-${randomBytes(4).toString("hex")}@example.com`;
  const senha = randomBytes(18).toString("base64url");
  const { data, error } = await servico.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
  });
  if (error) throw error;
  const { data: perfil, error: erroPerfil } = await servico
    .from("perfis")
    .insert({ nome: `${MARCA} ${apelido}`, email, papel, user_id: data.user.id })
    .select("id")
    .single();
  if (erroPerfil) throw erroPerfil;

  const cliente = createClient(URL, ANON, semSessao);
  const { error: erroLogin } = await cliente.auth.signInWithPassword({
    email,
    password: senha,
  });
  if (erroLogin) throw erroLogin;
  return { userId: data.user.id, perfilId: perfil.id, cliente };
}

async function limpar() {
  await servico.from("experts").delete().like("nome", `${MARCA}%`);
  const { data: daMarca } = await servico.from("perfis").select("id").like("nome", `${MARCA}%`);
  const ids = (daMarca ?? []).map((p) => p.id);
  if (ids.length) {
    await servico.from("toques").delete().in("sdr_id", ids);
    await servico.from("checklist_marcas").delete().in("sdr_id", ids);
  }
  const { data: perfis } = await servico
    .from("perfis")
    .select("id, user_id")
    .like("nome", `${MARCA}%`);
  for (const perfil of perfis ?? []) {
    await servico.from("perfis").delete().eq("id", perfil.id);
    if (perfil.user_id) await servico.auth.admin.deleteUser(perfil.user_id);
  }
}

async function testar() {
  const a = await criarPessoa("A", "estrategista");
  const b = await criarPessoa("B", "estrategista");
  const admin = await criarPessoa("ADMIN", "admin");

  const { data: semente } = await servico
    .from("experts")
    .insert([
      { nome: `${MARCA} expert de A`, estrategista_id: a.perfilId },
      { nome: `${MARCA} expert de B`, estrategista_id: b.perfilId },
    ])
    .select("id, estrategista_id");
  const expertA = semente.find((e) => e.estrategista_id === a.perfilId);
  const expertB = semente.find((e) => e.estrategista_id === b.perfilId);

  // Sem login
  const anonimo = createClient(URL, ANON, semSessao);
  for (const tabela of ["perfis", "experts"]) {
    const { data } = await anonimo.from(tabela).select("id");
    confere(`sem login não lê ${tabela}`, !data?.length);
  }

  // Estrategista A
  const { data: expertsDeA } = await a.cliente.from("experts").select("id");
  confere(
    "A lê só o próprio expert",
    expertsDeA?.length === 1 && expertsDeA[0].id === expertA.id,
  );

  const { data: perfisDeA } = await a.cliente.from("perfis").select("id");
  confere(
    "A lê só o próprio perfil",
    perfisDeA?.length === 1 && perfisDeA[0].id === a.perfilId,
  );

  const { data: alterouB } = await a.cliente
    .from("experts")
    .update({ nome: `${MARCA} invadido` })
    .eq("id", expertB.id)
    .select("id");
  confere("A não altera expert de B", !alterouB?.length);

  const { error: criouParaB } = await a.cliente
    .from("experts")
    .insert({ nome: `${MARCA} indevido`, estrategista_id: b.perfilId });
  confere("A não cria expert em nome de B", Boolean(criouParaB));

  const { error: transferiu } = await a.cliente
    .from("experts")
    .update({ estrategista_id: b.perfilId })
    .eq("id", expertA.id);
  confere("A não transfere o próprio expert para B", Boolean(transferiu));

  const { data: criouProprio } = await a.cliente
    .from("experts")
    .insert({ nome: `${MARCA} novo de A`, estrategista_id: a.perfilId })
    .select("id");
  confere("A cria expert próprio", criouProprio?.length === 1);

  const { data: apagou } = await a.cliente
    .from("experts")
    .delete()
    .eq("id", expertA.id)
    .select("id");
  confere("A não apaga expert (só admin)", !apagou?.length);

  const { data: virouAdmin } = await a.cliente
    .from("perfis")
    .update({ papel: "admin" })
    .eq("id", a.perfilId)
    .select("id");
  confere("A não se promove a admin", !virouAdmin?.length);

  // Lançamentos (seguem o expert)
  const modelo = { tipo: "LPS", de0: "2030-01-07", d0: "2030-01-14", dp0: "2030-01-20", dfc: "2030-01-22" };
  const { data: lancB } = await servico
    .from("lancamentos")
    .insert({ ...modelo, nome: `${MARCA} lançamento de B`, expert_id: expertB.id })
    .select("id")
    .single();

  const { data: lancA } = await a.cliente
    .from("lancamentos")
    .insert({ ...modelo, nome: `${MARCA} lançamento de A`, expert_id: expertA.id })
    .select("id");
  confere("A cria lançamento no próprio expert", lancA?.length === 1);

  const { data: lancamentosDeA } = await a.cliente.from("lancamentos").select("id");
  confere(
    "A lê só os próprios lançamentos",
    lancamentosDeA?.length === 1 && lancamentosDeA[0].id === lancA?.[0]?.id,
  );

  const { error: lancIndevido } = await a.cliente
    .from("lancamentos")
    .insert({ ...modelo, nome: `${MARCA} indevido`, expert_id: expertB.id });
  confere("A não cria lançamento em expert de B", Boolean(lancIndevido));

  const { data: alterouLancB } = await a.cliente
    .from("lancamentos")
    .update({ nome: `${MARCA} invadido` })
    .eq("id", lancB.id)
    .select("id");
  confere("A não altera lançamento de B", !alterouLancB?.length);

  const { error: moveu } = await a.cliente
    .from("lancamentos")
    .update({ expert_id: expertB.id })
    .eq("id", lancA?.[0]?.id);
  confere("A não move lançamento para expert de B", Boolean(moveu));

  // Metas: o estrategista define ao criar e corrige até o início das vendas;
  // depois, só o admin (e adiar o DV0 não reabre).
  const { data: lancComMeta } = await a.cliente
    .from("lancamentos")
    .insert({ ...modelo, nome: `${MARCA} com meta`, expert_id: expertA.id, meta_ingressos: 300, meta_cpa: 40 })
    .select("id, meta_ingressos, meta_cpa");
  const idComMeta = lancComMeta?.[0]?.id;
  confere(
    "A define as metas ao criar o lançamento",
    lancComMeta?.[0]?.meta_ingressos === 300 && Number(lancComMeta?.[0]?.meta_cpa) === 40,
  );

  const { data: antesDoInicio } = await a.cliente
    .from("lancamentos")
    .update({ meta_ingressos: 350 })
    .eq("id", idComMeta)
    .select("meta_ingressos, metas_travadas");
  confere(
    "A corrige a meta antes do início das vendas",
    antesDoInicio?.[0]?.meta_ingressos === 350 && antesDoInicio?.[0]?.metas_travadas === false,
  );

  // As vendas começaram (DV0 no passado).
  await servico.from("lancamentos").update({ dv0: "2020-01-01" }).eq("id", idComMeta);
  const { data: depoisDoInicio } = await a.cliente
    .from("lancamentos")
    .update({ nome: `${MARCA} com meta`, meta_ingressos: 1, meta_cpa: 999, ticket_ingresso: 5, verba_prevista: 1, sem_trafego: true, fim_vendas: "2030-02-01" })
    .eq("id", idComMeta)
    .select("meta_ingressos, meta_cpa, ticket_ingresso, verba_prevista, sem_trafego, fim_vendas, metas_travadas");
  confere(
    "depois do início das vendas, A edita o lançamento mas não muda as metas",
    depoisDoInicio?.[0]?.meta_ingressos === 350 &&
      Number(depoisDoInicio?.[0]?.meta_cpa) === 40 &&
      depoisDoInicio?.[0]?.ticket_ingresso === null &&
      depoisDoInicio?.[0]?.verba_prevista === null &&
      depoisDoInicio?.[0]?.sem_trafego === false &&
      depoisDoInicio?.[0]?.fim_vendas === null &&
      depoisDoInicio?.[0]?.metas_travadas === true,
  );

  await a.cliente.from("lancamentos").update({ dv0: "2031-01-01" }).eq("id", idComMeta);
  const { data: adiou } = await a.cliente
    .from("lancamentos")
    .update({ meta_ingressos: 1, metas_travadas: false })
    .eq("id", idComMeta)
    .select("meta_ingressos, metas_travadas");
  confere(
    "adiar o DV0 não reabre as metas para A",
    adiou?.[0]?.meta_ingressos === 350 && adiou?.[0]?.metas_travadas === true,
  );

  const { data: metaDoAdmin } = await admin.cliente
    .from("lancamentos")
    .update({ meta_ingressos: 500, meta_cpa: 45 })
    .eq("id", idComMeta)
    .select("meta_ingressos, meta_cpa");
  confere(
    "admin altera as metas a qualquer momento",
    metaDoAdmin?.[0]?.meta_ingressos === 500 && Number(metaDoAdmin?.[0]?.meta_cpa) === 45,
  );
  await servico.from("lancamentos").delete().eq("id", idComMeta);

  // Checkpoints (seguem o lançamento) e modelos (só admin)
  const { data: cpsDeA } = await a.cliente
    .from("checkpoints")
    .select("id, lancamento_id");
  confere(
    "lançamento novo de A nasce com checkpoints, e A lê só os dele",
    cpsDeA?.length > 0 && cpsDeA.every((c) => c.lancamento_id === lancA?.[0]?.id),
  );

  const { data: cpDeB } = await servico
    .from("checkpoints")
    .select("id")
    .eq("lancamento_id", lancB.id)
    .limit(1)
    .single();

  const { data: marcouB } = await a.cliente
    .from("checkpoints")
    .update({ estado: "feito" })
    .eq("id", cpDeB.id)
    .select("id");
  confere("A não marca checkpoint de B", !marcouB?.length);

  const { data: marcouProprio } = await a.cliente
    .from("checkpoints")
    .update({ estado: "feito" })
    .eq("id", cpsDeA?.[0]?.id)
    .select("id");
  confere("A marca checkpoint próprio", marcouProprio?.length === 1);

  const { error: moveuCp } = await a.cliente
    .from("checkpoints")
    .update({ lancamento_id: lancB.id })
    .eq("id", cpsDeA?.[0]?.id);
  confere("A não move checkpoint para lançamento de B", Boolean(moveuCp));

  const { data: modelosDeA } = await a.cliente.from("checkpoint_modelos").select("id");
  confere("A não lê os modelos (só admin)", !modelosDeA?.length);

  const { data: alterouModelo } = await a.cliente
    .from("checkpoint_modelos")
    .update({ titulo: `${MARCA} invadido` })
    .neq("titulo", "")
    .select("id");
  confere("A não altera os modelos", !alterouModelo?.length);

  for (const tabela of ["checkpoints", "checkpoint_modelos"]) {
    const { data } = await anonimo.from(tabela).select("id");
    confere(`sem login não lê ${tabela}`, !data?.length);
  }

  const { data: modelosDoAdmin } = await admin.cliente
    .from("checkpoint_modelos")
    .select("id");
  confere("admin lê os modelos", modelosDoAdmin?.length > 0);

  const { data: cpsDoAdmin } = await admin.cliente
    .from("checkpoints")
    .select("lancamento_id")
    .in("lancamento_id", [lancA?.[0]?.id, lancB.id]);
  confere(
    "admin lê os checkpoints de todos",
    new Set((cpsDoAdmin ?? []).map((c) => c.lancamento_id)).size === 2,
  );

  // Fotos de métricas (seguem o lançamento; histórico não é reescrito)
  const { data: fotoB } = await servico
    .from("fotos_metricas")
    .insert({ lancamento_id: lancB.id, data: "2030-01-10", verba_investida: 100, ingressos_vendidos: 4, receita_ingressos: 200 })
    .select("id")
    .single();

  const { data: fotoA } = await a.cliente
    .from("fotos_metricas")
    .insert({ lancamento_id: lancA?.[0]?.id, data: "2030-01-10", verba_investida: 50, ingressos_vendidos: 0, receita_ingressos: 0 })
    .select("id");
  confere("A registra foto no próprio lançamento", fotoA?.length === 1);

  const { data: fotosDeA } = await a.cliente.from("fotos_metricas").select("id");
  confere(
    "A lê só as próprias fotos",
    fotosDeA?.length === 1 && fotosDeA[0].id === fotoA?.[0]?.id,
  );

  const { error: fotoIndevida } = await a.cliente
    .from("fotos_metricas")
    .insert({ lancamento_id: lancB.id, data: "2030-01-10", verba_investida: 1 });
  confere("A não registra foto em lançamento de B", Boolean(fotoIndevida));

  const { data: reescreveu } = await a.cliente
    .from("fotos_metricas")
    .update({ verba_investida: 1 })
    .eq("id", fotoA?.[0]?.id)
    .select("id");
  confere("A não reescreve o histórico (só admin)", !reescreveu?.length);

  const { data: anonFotos } = await anonimo.from("fotos_metricas").select("id");
  confere("sem login não lê fotos_metricas", !anonFotos?.length);

  const { data: fotosDoAdmin } = await admin.cliente
    .from("fotos_metricas")
    .select("id")
    .in("id", [fotoA?.[0]?.id, fotoB.id]);
  confere("admin lê as fotos de todos", fotosDoAdmin?.length === 2);

  // Conexão com a Berry (segue o expert; a chave nunca é lida por quem está logado)
  await servico.from("berry_conexoes").insert([
    { expert_id: expertA.id, chave_cifrada: "ficticia-a", chave_final: "aaaa" },
    { expert_id: expertB.id, chave_cifrada: "ficticia-b", chave_final: "bbbb" },
  ]);

  const { data: berryDeA } = await a.cliente
    .from("berry_conexoes")
    .select("expert_id, chave_final");
  confere(
    "A vê só a situação da Berry do próprio expert",
    berryDeA?.length === 1 && berryDeA[0].expert_id === expertA.id,
  );

  for (const [quem, cliente] of [["A", a.cliente], ["admin", admin.cliente]]) {
    const { data, error } = await cliente.from("berry_conexoes").select("chave_cifrada");
    confere(`${quem} não lê a chave da Berry`, Boolean(error) && !data?.length);
  }

  const { error: berryIndevida } = await a.cliente
    .from("berry_conexoes")
    .insert({ expert_id: criouProprio?.[0]?.id, chave_cifrada: "x", chave_final: "x" });
  confere("A não grava chave da Berry direto no banco", Boolean(berryIndevida));

  const { data: berryAlterada, error: berryAlteradaErro } = await a.cliente
    .from("berry_conexoes")
    .update({ chave_final: "zzzz" })
    .eq("expert_id", expertA.id)
    .select("expert_id");
  confere(
    "A não altera a conexão da Berry direto no banco",
    Boolean(berryAlteradaErro) || !berryAlterada?.length,
  );

  const { data: berryApagada, error: berryApagadaErro } = await a.cliente
    .from("berry_conexoes")
    .delete()
    .eq("expert_id", expertA.id)
    .select("expert_id");
  confere(
    "A não apaga a conexão da Berry direto no banco",
    Boolean(berryApagadaErro) || !berryApagada?.length,
  );

  const { data: anonBerry } = await anonimo.from("berry_conexoes").select("expert_id");
  confere("sem login não lê berry_conexoes", !anonBerry?.length);

  const { data: berryDoAdmin } = await admin.cliente
    .from("berry_conexoes")
    .select("expert_id")
    .in("expert_id", [expertA.id, expertB.id]);
  confere("admin vê a situação da Berry de todos", berryDoAdmin?.length === 2);

  // Vigia das rotinas e avisos: só o admin lê, ninguém logado escreve.
  for (const tabela of ["rotinas", "avisos"]) {
    const { data: deA } = await a.cliente.from(tabela).select("*");
    confere(`A não lê ${tabela}`, !deA?.length);
    const { data: deAnon } = await anonimo.from(tabela).select("*");
    confere(`sem login não lê ${tabela}`, !deAnon?.length);
    const { error: doAdmin } = await admin.cliente.from(tabela).select("*");
    confere(`admin lê ${tabela}`, !doAdmin);
  }
  const { error: rotinaIndevida } = await admin.cliente
    .from("rotinas")
    .insert({ nome: `${MARCA} rotina` });
  confere("nem o admin grava em rotinas direto no banco", Boolean(rotinaIndevida));

  const { data: anonPerfil, error: anonPerfilErro } = await anonimo.rpc("meu_perfil");
  confere("sem login não consulta perfil", Boolean(anonPerfilErro) || !anonPerfil?.length);

  const { data: anonLanc } = await anonimo.from("lancamentos").select("id");
  confere("sem login não lê lancamentos", !anonLanc?.length);

  const { data: lancDoAdmin } = await admin.cliente
    .from("lancamentos")
    .select("id")
    .like("nome", `${MARCA}%`);
  confere("admin lê os lançamentos de todos", lancDoAdmin?.length === 2);

  // Admin
  const { data: expertsDoAdmin } = await admin.cliente
    .from("experts")
    .select("id")
    .like("nome", `${MARCA}%`);
  confere("admin lê os experts de todos", expertsDoAdmin?.length === 3);

  const { data: perfisDoAdmin } = await admin.cliente
    .from("perfis")
    .select("id")
    .like("nome", `${MARCA}%`);
  confere("admin lê os perfis de todos", perfisDoAdmin?.length === 3);
}

// Parcerias, etapa A: toques e checklist das SDRs, leitura do gerente.
async function testarEquipeDeVendas() {
  const sdr1 = await criarPessoa("SDR1", "sdr");
  const sdr2 = await criarPessoa("SDR2", "sdr");
  const gerente = await criarPessoa("GERENTE", "gerente");
  const estrategista = await criarPessoa("EST", "estrategista");
  const anonimo = createClient(URL, ANON, semSessao);

  const { error: toqueProprio } = await sdr1.cliente
    .from("toques")
    .insert({ sdr_id: sdr1.perfilId, tipo: "fria" });
  confere("SDR registra o próprio toque", !toqueProprio);

  const { error: toqueAlheio } = await sdr1.cliente
    .from("toques")
    .insert({ sdr_id: sdr2.perfilId, tipo: "fria" });
  confere("SDR não registra toque em nome de outra", Boolean(toqueAlheio));

  const { error: agendamentoFalso } = await sdr1.cliente
    .from("toques")
    .insert({ sdr_id: sdr1.perfilId, tipo: "agendamento" });
  confere("SDR não cria agendamento pelo botão de toque", Boolean(agendamentoFalso));

  const { error: retroativo } = await sdr1.cliente
    .from("toques")
    .insert({ sdr_id: sdr1.perfilId, tipo: "follow", criado_em: "2026-01-01T12:00:00Z" });
  confere("SDR não registra toque com data passada", Boolean(retroativo));

  const { error: toqueDoEstrategista } = await estrategista.cliente
    .from("toques")
    .insert({ sdr_id: estrategista.perfilId, tipo: "fria" });
  confere("estrategista não registra toque", Boolean(toqueDoEstrategista));

  const { error: toqueDoGerente } = await gerente.cliente
    .from("toques")
    .insert({ sdr_id: gerente.perfilId, tipo: "fria" });
  confere("gerente não registra toque", Boolean(toqueDoGerente));

  // Em gravações separadas: em lote, a linha sem data iria com a data vazia.
  await servico.from("toques").insert({ sdr_id: sdr2.perfilId, tipo: "quente" });
  await servico
    .from("toques")
    .insert({ sdr_id: sdr1.perfilId, tipo: "follow", criado_em: "2026-01-01T12:00:00Z" });

  const { data: deSdr1 } = await sdr1.cliente.from("toques").select("sdr_id");
  confere(
    "SDR lê só os próprios toques",
    deSdr1?.length === 2 && deSdr1.every((t) => t.sdr_id === sdr1.perfilId),
  );

  const { data: apagouAlheio } = await sdr1.cliente
    .from("toques")
    .delete()
    .eq("sdr_id", sdr2.perfilId)
    .select("id");
  confere("SDR não desfaz toque de outra", !apagouAlheio?.length);

  const { data: apagouAntigo } = await sdr1.cliente
    .from("toques")
    .delete()
    .eq("dia", "2026-01-01")
    .select("id");
  confere("SDR não desfaz toque de outro dia", !apagouAntigo?.length);

  const { data: doGerente } = await gerente.cliente
    .from("toques")
    .select("sdr_id")
    .in("sdr_id", [sdr1.perfilId, sdr2.perfilId]);
  confere("gerente lê os toques de todas as SDRs", doGerente?.length === 3);

  const { data: resumo } = await gerente.cliente.rpc("resumo_toques", { p_desde: "2026-01-01" });
  confere(
    "gerente lê o histórico somado",
    (resumo ?? []).filter((r) => [sdr1.perfilId, sdr2.perfilId].includes(r.sdr_id)).length === 3,
  );
  const { data: resumoSdr } = await sdr2.cliente.rpc("resumo_toques", { p_desde: "2026-01-01" });
  confere(
    "o histórico somado da SDR só tem os toques dela",
    (resumoSdr ?? []).every((r) => r.sdr_id === sdr2.perfilId) && resumoSdr?.length === 1,
  );

  for (const [quem, cliente] of [["estrategista", estrategista.cliente], ["sem login", anonimo]]) {
    const { data } = await cliente.from("toques").select("id");
    confere(`${quem} não lê toques`, !data?.length);
  }

  const { data: desfez } = await sdr1.cliente
    .from("toques")
    .delete()
    .eq("tipo", "fria")
    .eq("sdr_id", sdr1.perfilId)
    .select("id");
  confere("SDR desfaz o próprio toque de hoje", desfez?.length === 1);

  // Checklist
  const hojeSP = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const { error: marcou } = await sdr1.cliente
    .from("checklist_marcas")
    .insert({ sdr_id: sdr1.perfilId, dia: hojeSP, item: "abertura-1" });
  confere("SDR marca o próprio checklist de hoje", !marcou);

  const { error: marcouOntem } = await sdr1.cliente
    .from("checklist_marcas")
    .insert({ sdr_id: sdr1.perfilId, dia: "2026-01-01", item: "abertura-1" });
  confere("SDR não mexe no checklist de outro dia", Boolean(marcouOntem));

  const { error: marcouAlheio } = await sdr1.cliente
    .from("checklist_marcas")
    .insert({ sdr_id: sdr2.perfilId, dia: hojeSP, item: "abertura-1" });
  confere("SDR não marca o checklist de outra", Boolean(marcouAlheio));

  const { data: checklistSdr2 } = await sdr2.cliente.from("checklist_marcas").select("item");
  confere("SDR não lê o checklist de outra", !checklistSdr2?.length);

  const { data: checklistGerente } = await gerente.cliente
    .from("checklist_marcas")
    .select("item")
    .eq("sdr_id", sdr1.perfilId);
  confere("gerente lê o checklist das SDRs", checklistGerente?.length === 1);

  // Perfis e experts
  const { data: perfisSdr } = await sdr1.cliente.from("perfis").select("id");
  confere("SDR lê só o próprio perfil", perfisSdr?.length === 1 && perfisSdr[0].id === sdr1.perfilId);

  const { data: perfisGerente } = await gerente.cliente
    .from("perfis")
    .select("id, papel")
    .like("nome", `${MARCA}%`);
  confere(
    "gerente lê a equipe de vendas, não os estrategistas",
    perfisGerente?.length === 3 && perfisGerente.every((p) => p.papel !== "estrategista"),
  );

  const { error: expertDaSdr } = await sdr1.cliente
    .from("experts")
    .insert({ nome: `${MARCA} expert da SDR`, estrategista_id: sdr1.perfilId });
  confere("SDR não cadastra expert", Boolean(expertDaSdr));

  const { data: virouGerente } = await sdr1.cliente
    .from("perfis")
    .update({ papel: "gerente" })
    .eq("id", sdr1.perfilId)
    .select("id");
  confere("SDR não muda o próprio papel", !virouGerente?.length);

  // Acesso desativado corta na hora.
  await servico.from("perfis").update({ ativo: false }).eq("id", sdr2.perfilId);
  const { error: toqueDesativada } = await sdr2.cliente
    .from("toques")
    .insert({ sdr_id: sdr2.perfilId, tipo: "fria" });
  const { data: leituraDesativada } = await sdr2.cliente.from("toques").select("id");
  confere(
    "SDR desativada não grava nem lê",
    Boolean(toqueDesativada) && !leituraDesativada?.length,
  );
}

try {
  await limpar();
  await testar();
  await limpar();
  await testarEquipeDeVendas();
} catch (erro) {
  console.error("Erro ao rodar o teste:", erro.message ?? erro);
  falhas += 1;
} finally {
  await limpar();
}

console.log(falhas ? `\n${falhas} falha(s).` : "\nIsolamento confirmado.");
process.exit(falhas ? 1 : 0);
