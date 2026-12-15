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

// Venda de teste não pode cair para um estrategista de verdade (ele seria
// avisado). Uma parceria criada antes, sem estrategista, faz o gatilho ficar quieto.
async function semAviso(leadId, estrategistaId = null) {
  const { data, error } = await servico
    .from("parcerias")
    .insert({ lead_id: leadId, estrategista_id: estrategistaId, inicio: "2026-12-10" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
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
  await servico.from("parcerias").delete().like("cliente_nome", `${MARCA}%`);
  const { data: daMarca } = await servico.from("perfis").select("id").like("nome", `${MARCA}%`);
  const ids = (daMarca ?? []).map((p) => p.id);
  if (ids.length) {
    const lista = `(${ids.join(",")})`;
    await servico.from("pedidos_condicao").delete().in("closer_id", ids);
    await servico
      .from("leads")
      .delete()
      .or(`sdr_id.in.${lista},sdr_origem_id.in.${lista},closer_id.in.${lista}`);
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

// Parcerias, etapa A: toques e checklist das SDRs, leitura do admin.
async function testarEquipeDeVendas() {
  const sdr1 = await criarPessoa("SDR1", "sdr");
  const sdr2 = await criarPessoa("SDR2", "sdr");
  const gestor = await criarPessoa("ADMV", "admin");
  const closer = await criarPessoa("CLOSER", "closer");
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

  const { error: perfilFalso } = await sdr1.cliente
    .from("toques")
    .insert({ sdr_id: sdr1.perfilId, tipo: "fria", perfil: "outro" });
  confere("toque só aceita perfil conhecido", Boolean(perfilFalso));

  const { error: toqueDoEstrategista } = await estrategista.cliente
    .from("toques")
    .insert({ sdr_id: estrategista.perfilId, tipo: "fria" });
  confere("estrategista não registra toque", Boolean(toqueDoEstrategista));

  const { error: toqueDaCloser } = await closer.cliente
    .from("toques")
    .insert({ sdr_id: closer.perfilId, tipo: "fria" });
  confere("closer não registra toque", Boolean(toqueDaCloser));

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

  const { data: doGestor } = await gestor.cliente
    .from("toques")
    .select("sdr_id")
    .in("sdr_id", [sdr1.perfilId, sdr2.perfilId]);
  confere("admin lê os toques de todas as SDRs", doGestor?.length === 3);

  const { data: resumo } = await gestor.cliente.rpc("resumo_toques", { p_desde: "2026-01-01" });
  confere(
    "admin lê o histórico somado",
    (resumo ?? []).filter((r) => [sdr1.perfilId, sdr2.perfilId].includes(r.sdr_id)).length === 3,
  );
  const { data: resumoSdr } = await sdr2.cliente.rpc("resumo_toques", { p_desde: "2026-01-01" });
  confere(
    "o histórico somado da SDR só tem os toques dela",
    (resumoSdr ?? []).every((r) => r.sdr_id === sdr2.perfilId) && resumoSdr?.length === 1,
  );

  for (const [quem, cliente] of [
    ["estrategista", estrategista.cliente],
    ["closer", closer.cliente],
    ["sem login", anonimo],
  ]) {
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

  const { data: checklistGestor } = await gestor.cliente
    .from("checklist_marcas")
    .select("item")
    .eq("sdr_id", sdr1.perfilId);
  confere("admin lê o checklist das SDRs", checklistGestor?.length === 1);

  // Perfis e experts
  const { data: perfisSdr } = await sdr1.cliente.from("perfis").select("id");
  confere("SDR lê só o próprio perfil", perfisSdr?.length === 1 && perfisSdr[0].id === sdr1.perfilId);

  const { data: perfisCloser } = await closer.cliente.from("perfis").select("id");
  confere("closer lê só o próprio perfil", perfisCloser?.length === 1 && perfisCloser[0].id === closer.perfilId);

  const { data: equipe } = await sdr1.cliente.rpc("equipe_vendas");
  confere(
    "SDR recebe só nome e papel da equipe de vendas",
    (equipe ?? []).some((p) => p.id === closer.perfilId) &&
      (equipe ?? []).every((p) => ["sdr", "closer"].includes(p.papel) && !("email" in p)),
  );
  const { data: equipeDoEst } = await estrategista.cliente.rpc("equipe_vendas");
  confere("estrategista não recebe a equipe de vendas", !equipeDoEst?.length);

  const { error: expertDaSdr } = await sdr1.cliente
    .from("experts")
    .insert({ nome: `${MARCA} expert da SDR`, estrategista_id: sdr1.perfilId });
  confere("SDR não cadastra expert", Boolean(expertDaSdr));

  const { data: virouAdmin } = await sdr1.cliente
    .from("perfis")
    .update({ papel: "admin" })
    .eq("id", sdr1.perfilId)
    .select("id");
  confere("SDR não muda o próprio papel", !virouAdmin?.length);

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

// Um dia útil daqui a pelo menos 2 dias, e um horário dele em Brasília.
// Closer sem faixas salvas atende seg a sex das 9h às 19h, de hora em hora.
function diaUtil() {
  let alvo = new Date(Date.now() + 2 * 86_400_000);
  while ([0, 6].includes(new Date(`${alvo.toISOString().slice(0, 10)}T12:00:00Z`).getUTCDay())) {
    alvo = new Date(alvo.getTime() + 86_400_000);
  }
  const dia = alvo.toISOString().slice(0, 10);
  return { dia, as: (hora) => new Date(`${dia}T${hora}:00-03:00`).toISOString() };
}

// Parcerias, etapa B: leads, quadro da closer, venda, perdido e ofertas.
async function testarLeads() {
  const sdr1 = await criarPessoa("SDR1", "sdr");
  const sdr2 = await criarPessoa("SDR2", "sdr");
  const closer1 = await criarPessoa("CLOSER1", "closer");
  const closer2 = await criarPessoa("CLOSER2", "closer");
  const gestor = await criarPessoa("ADMV", "admin");
  const estrategista = await criarPessoa("EST", "estrategista");
  const anonimo = createClient(URL, ANON, semSessao);
  const daqui = (horas) => new Date(Date.now() + horas * 3_600_000).toISOString();
  const { dia, as } = diaUtil();
  const codigo = (error) => error?.message ?? "";
  const novo = (closer, inicio, nome = `${MARCA} lead`) => ({
    p_lead: null, p_nome: nome, p_whatsapp: "(11) 90000-0000", p_instagram: "", p_email: "lead@example.com",
    p_origem: "seguidor", p_perfil: "", p_observacao: "", p_closer: closer, p_inicio: inicio,
  });

  const { data: l1, error: e1 } = await sdr1.cliente.rpc("agendar_call", novo(closer1.perfilId, as("10:00")));
  confere("SDR agenda call com closer ativa", !e1 && Boolean(l1));

  const { error: cedo } = await sdr1.cliente.rpc("agendar_call", novo(closer1.perfilId, daqui(1)));
  confere("banco recusa call com menos de 2 horas", codigo(cedo).includes("ANTECEDENCIA"));
  const { error: ocupado } = await sdr2.cliente.rpc("agendar_call", novo(closer1.perfilId, as("10:00")));
  confere("banco recusa horário ocupado da closer", codigo(ocupado).includes("HORARIO_OCUPADO"));
  const { error: naoCloser } = await sdr1.cliente.rpc("agendar_call", novo(sdr2.perfilId, as("14:00")));
  confere("banco recusa agendar com quem não é closer", codigo(naoCloser).includes("CLOSER_INVALIDA"));
  for (const [quem, cliente] of [["closer", closer1.cliente], ["estrategista", estrategista.cliente], ["sem login", anonimo]]) {
    const { error } = await cliente.rpc("agendar_call", novo(closer1.perfilId, as("15:00")));
    confere(`${quem} não agenda call`, Boolean(error));
  }

  const { data: agendamentos } = await servico
    .from("toques")
    .select("id")
    .eq("sdr_id", sdr1.perfilId)
    .eq("tipo", "agendamento");
  confere("agendamento conta para a SDR", agendamentos?.length === 1);

  const ve = async (cliente) => ((await cliente.from("leads").select("id").eq("id", l1)).data ?? []).length === 1;
  confere("SDR dona lê o lead", await ve(sdr1.cliente));
  confere("closer da call lê o lead", await ve(closer1.cliente));
  confere("admin lê o lead", await ve(gestor.cliente));
  confere("outra SDR não lê o lead", !(await ve(sdr2.cliente)));
  confere("outra closer não lê o lead", !(await ve(closer2.cliente)));
  confere("estrategista não lê o lead", !(await ve(estrategista.cliente)));
  confere("sem login não lê o lead", !(await ve(anonimo)));

  const { data: mexeu } = await sdr1.cliente.from("leads").update({ status: "venda" }).eq("id", l1).select("id");
  const { error: inseriu } = await sdr1.cliente.from("leads").insert({
    nome: "x", whatsapp: "1", origem: "seguidor", sdr_id: sdr1.perfilId, sdr_origem_id: sdr1.perfilId, status: "aceitou",
  });
  confere("ninguém grava lead direto, só pelas funções", !mexeu?.length && Boolean(inseriu));

  const { data: agendaDaOutra } = await sdr2.cliente.rpc("horarios", { p_de: dia, p_ate: dia });
  const dez = (agendaDaOutra ?? []).find((h) => h.closer_id === closer1.perfilId && h.inicio === as("10:00").replace(".000Z", "+00:00"))
    ?? (agendaDaOutra ?? []).find((h) => h.closer_id === closer1.perfilId && new Date(h.inicio).toISOString() === as("10:00"));
  confere(
    "outra SDR vê o horário ocupado, sem dados do lead",
    dez?.situacao === "ocupado" && Object.keys(dez).every((k) => !["nome", "whatsapp", "lead_id"].includes(k)),
  );
  const { data: agendaEst } = await estrategista.cliente.rpc("horarios", { p_de: dia, p_ate: dia });
  confere("estrategista não vê horários das closers", !agendaEst?.length);

  const { error: remarcouAlheio } = await sdr2.cliente.rpc("remarcar_call", {
    p_lead: l1, p_closer: closer1.perfilId, p_inicio: as("16:00"), p_motivo: "",
  });
  confere("outra SDR não remarca", codigo(remarcouAlheio).includes("LEAD_INVALIDO"));
  const { error: remarcou } = await sdr1.cliente.rpc("remarcar_call", {
    p_lead: l1, p_closer: closer1.perfilId, p_inicio: as("16:00"), p_motivo: "pediu",
  });
  confere("SDR dona remarca antes do horário", !remarcou);
  const { error: liberouAlheio } = await sdr2.cliente.rpc("pedir_remarcacao", { p_lead: l1, p_motivo: "" });
  confere("outra SDR não libera o horário do lead", codigo(liberouAlheio).includes("LEAD_INVALIDO"));
  const { error: closerLibera } = await closer1.cliente.rpc("pedir_remarcacao", { p_lead: l1, p_motivo: "" });
  confere("closer não usa a liberação da SDR", Boolean(closerLibera));
  const { error: preparoAlheio } = await sdr2.cliente.rpc("marcar_preparo", { p_lead: l1, p_item: "grupo", p_feito: true });
  confere("outra SDR não marca a preparação do lead", codigo(preparoAlheio).includes("LEAD_INVALIDO"));
  const { error: preparoCloser } = await closer1.cliente.rpc("marcar_preparo", { p_lead: l1, p_item: "grupo", p_feito: true });
  confere("closer não marca a preparação", Boolean(preparoCloser));
  const { error: preparoDona } = await sdr1.cliente.rpc("marcar_preparo", { p_lead: l1, p_item: "grupo", p_feito: true });
  confere("SDR dona marca a preparação", !preparoDona);
  const { error: linkAlheio } = await sdr2.cliente.rpc("salvar_grupo_link", { p_lead: l1, p_link: "https://chat.whatsapp.com/x" });
  confere("outra SDR não salva o link do grupo", codigo(linkAlheio).includes("LEAD_INVALIDO"));

  const { error: statusAlheio } = await closer2.cliente.rpc("mudar_status_lead", { p_lead: l1, p_status: "realizada" });
  confere("outra closer não move o lead", codigo(statusAlheio).includes("LEAD_INVALIDO"));
  const { error: statusSdr } = await sdr1.cliente.rpc("mudar_status_lead", { p_lead: l1, p_status: "realizada" });
  confere("SDR não move o lead no quadro", codigo(statusSdr).includes("SEM_PERMISSAO"));
  const { error: vendaSemDados } = await closer1.cliente.rpc("mudar_status_lead", { p_lead: l1, p_status: "venda" });
  confere("venda não entra sem os dados da venda", codigo(vendaSemDados).includes("STATUS_INVALIDO"));
  const { error: realizou } = await closer1.cliente.rpc("mudar_status_lead", { p_lead: l1, p_status: "realizada" });
  confere("closer move o próprio lead", !realizou);

  const { data: condicoes } = await closer1.cliente
    .from("oferta_condicoes")
    .select("id, entrada, parcelas, valor_parcela")
    .eq("ativa", true)
    .eq("entrada", 4000);
  await semAviso(l1);
  const { error: vendeu } = await closer1.cliente.rpc("registrar_venda", {
    p_lead: l1, p_condicao: condicoes?.[0]?.id ?? null, p_pedido: null, p_entrada_como: "PIX",
    p_primeira_parcela: "2027-03-01", p_referido: false,
  });
  const { data: vendido } = await servico.from("leads").select("status, venda").eq("id", l1).single();
  confere(
    "venda copia a condição e marca venda cheia",
    !vendeu && vendido?.status === "venda" && Number(vendido.venda.total) === 28000 && vendido.venda.cheia === true,
  );

  await closer1.cliente.rpc("mudar_status_lead", { p_lead: l1, p_status: "contrato" });
  const { data: saiuDaVenda } = await servico.from("leads").select("venda").eq("id", l1).single();
  confere("ao sair de Venda fechada, os dados da venda somem", saiuDaVenda?.venda === null);

  const { data: motivos } = await closer1.cliente.from("motivos_perda").select("id").order("ordem");
  const { error: semFollow } = await closer1.cliente.rpc("marcar_perdido", {
    p_lead: l1, p_motivo: motivos?.[2]?.id, p_obs: "", p_followup: "", p_zoom: false,
  });
  confere("perdido exige quando reaquecer", codigo(semFollow).includes("FOLLOWUP"));
  const { error: perdeu } = await closer1.cliente.rpc("marcar_perdido", {
    p_lead: l1, p_motivo: motivos?.[2]?.id, p_obs: "sem dinheiro", p_followup: "1 semana", p_zoom: true,
  });
  const { data: perdido } = await servico.from("leads").select("perda_retomar_em").eq("id", l1).single();
  confere("perdido guarda a data de reaquecer", !perdeu && Boolean(perdido?.perda_retomar_em));

  const { error: fichaCloser } = await closer1.cliente.rpc("salvar_ficha", {
    p_lead: l1, p_nome: `${MARCA} lead`, p_whatsapp: "1", p_instagram: "", p_email: "trocado@example.com",
    p_proposta: 30000, p_obs_closer: "anotação",
  });
  const { data: ficha } = await servico.from("leads").select("email, proposta").eq("id", l1).single();
  confere("closer salva proposta, mas não troca o e-mail do convite", !fichaCloser && ficha?.email === "lead@example.com" && Number(ficha?.proposta) === 30000);

  // Aceitou sem agenda, transferência e desistência.
  const { data: l2 } = await sdr1.cliente.rpc("registrar_aceite", {
    p_nome: `${MARCA} aceite`, p_whatsapp: "2", p_instagram: "", p_email: "", p_origem: "lista_fria",
    p_perfil: "arthur", p_observacao: "", p_retomar_em: daqui(24),
  });
  confere("closer não vê lead sem agenda", !(await closer1.cliente.from("leads").select("id").eq("id", l2)).data?.length);
  const { error: transferiu } = await sdr1.cliente.rpc("transferir_lead", { p_lead: l2, p_para: sdr2.perfilId, p_recado: "é teu" });
  confere("SDR transfere o lead", !transferiu);
  const { error: mexeuDepois } = await sdr1.cliente.rpc("mudar_retomar", { p_lead: l2, p_quando: daqui(48) });
  confere("depois de transferir, quem mexe é a nova SDR", codigo(mexeuDepois).includes("LEAD_INVALIDO"));
  const { error: desistiu } = await sdr2.cliente.rpc("marcar_desistencia", { p_lead: l2, p_motivo: motivos?.[0]?.id });
  confere("nova SDR marca a desistência", !desistiu);

  // Ofertas e pedido de condição.
  // Links de venda: admin e closer leem; só o admin grava.
  const { data: linksSdr } = await sdr1.cliente.from("links_venda").select("id");
  confere("SDR não lê links de venda", !linksSdr?.length);
  const { data: linksEst } = await estrategista.cliente.from("links_venda").select("id");
  confere("estrategista não lê links de venda", !linksEst?.length);
  const { data: linksCloser } = await closer1.cliente.from("links_venda").select("id");
  confere("closer lê os links de venda", (linksCloser?.length ?? 0) >= 1);
  const { data: editouLink } = await closer1.cliente
    .from("links_venda").update({ condicao: "x" }).eq("id", linksCloser?.[0]?.id).select("id");
  confere("closer não edita link de venda", !editouLink?.length);
  const { error: criouLink } = await closer1.cliente
    .from("links_venda").insert({ valor: 1, url: "https://exemplo.com" });
  confere("closer não cria link de venda", !!criouLink);
  // Guias do playbook: estrategista e admin leem; só o admin grava.
  const { data: guiasEst } = await estrategista.cliente.from("playbook_guias").select("dia");
  confere("estrategista lê as guias do playbook", (guiasEst?.length ?? 0) >= 1);
  const { data: guiasSdr } = await sdr1.cliente.from("playbook_guias").select("dia");
  confere("SDR não lê as guias do playbook", !guiasSdr?.length);
  const { data: editouGuia } = await estrategista.cliente
    .from("playbook_guias").update({ url: "https://docs.google.com/x?tab=t.1" }).eq("dia", guiasEst?.[0]?.dia ?? -1).select("dia");
  confere("estrategista não muda guia", !editouGuia?.length);
  const { error: criouGuia } = await estrategista.cliente
    .from("playbook_guias").insert({ dia: 364, url: "https://docs.google.com/x?tab=t.1" });
  confere("estrategista não cria guia", !!criouGuia);
  const { data: ofertasSdr } = await sdr1.cliente.from("ofertas").select("id");
  // Desde 14/12/2026 a SDR lê as ofertas ativas (Novo cliente), mas não grava.
  const { data: inativasSdr } = await servico.from("ofertas").select("id").eq("ativa", false);
  confere("SDR não lê oferta inativa", !ofertasSdr?.some((o) => inativasSdr?.some((i) => i.id === o.id)));
  const { data: ofertasEst } = await estrategista.cliente.from("ofertas").select("id");
  confere("estrategista não lê ofertas", !ofertasEst?.length);
  const { data: ofertas } = await closer1.cliente.from("ofertas").select("id").order("ordem");
  confere("closer lê as ofertas", (ofertas?.length ?? 0) >= 1);
  const { data: editouOferta } = await closer1.cliente.from("ofertas").update({ nome: "x" }).eq("id", ofertas?.[0]?.id).select("id");
  confere("closer não edita oferta", !editouOferta?.length);

  const { data: pedido, error: pediu } = await closer1.cliente.rpc("pedir_condicao", {
    p_oferta: ofertas?.[0]?.id, p_entrada: 5000, p_parcelas: 10, p_valor: 2000, p_meio: "PIX", p_motivo: "teste",
  });
  confere("closer pede condição especial", !pediu && Boolean(pedido));
  const { data: pedidoAlheio } = await closer2.cliente.from("pedidos_condicao").select("id").eq("id", pedido);
  confere("outra closer não vê o pedido", !pedidoAlheio?.length);
  const { error: decidiuSozinha } = await closer1.cliente.rpc("decidir_pedido", { p_pedido: pedido, p_decisao: "aprovado_unico" });
  confere("closer não aprova o próprio pedido", codigo(decidiuSozinha).includes("SEM_PERMISSAO"));
  const { error: aprovou } = await gestor.cliente.rpc("decidir_pedido", { p_pedido: pedido, p_decisao: "aprovado_unico" });
  confere("admin aprova o pedido", !aprovou);

  const { data: l3 } = await sdr1.cliente.rpc("agendar_call", novo(closer1.perfilId, as("17:00"), `${MARCA} lead 3`));
  await semAviso(l3);
  const { error: vendaPedido } = await closer1.cliente.rpc("registrar_venda", {
    p_lead: l3, p_condicao: null, p_pedido: pedido, p_entrada_como: "PIX", p_primeira_parcela: "2027-01-10", p_referido: true,
  });
  const { data: usado } = await servico.from("pedidos_condicao").select("status").eq("id", pedido).single();
  confere("venda com a condição aprovada gasta o pedido", !vendaPedido && usado?.status === "usado");

  const { data: historico } = await closer1.cliente.from("lead_eventos").select("tipo").eq("lead_id", l1);
  const { data: historicoAlheio } = await closer2.cliente.from("lead_eventos").select("tipo").eq("lead_id", l1);
  confere("histórico só para quem vê o lead", (historico?.length ?? 0) >= 5 && !historicoAlheio?.length);

  await servico.from("perfis").update({ ativo: false }).eq("id", closer1.perfilId);
  const { data: leadsDesativada } = await closer1.cliente.from("leads").select("id");
  const { error: statusDesativada } = await closer1.cliente.rpc("mudar_status_lead", { p_lead: l3, p_status: "contrato" });
  confere("closer desativada não lê nem move leads", !leadsDesativada?.length && Boolean(statusDesativada));
}

// Parcerias, etapa C: agenda das closers, reserva, bloqueio, ausência e remanejar.
async function testarAgenda() {
  const c1 = await criarPessoa("CLOSER1", "closer");
  const c2 = await criarPessoa("CLOSER2", "closer");
  const sdr1 = await criarPessoa("SDR1", "sdr");
  const sdr2 = await criarPessoa("SDR2", "sdr");
  const gestor = await criarPessoa("ADMV", "admin");
  // "Z" no nome: no empate do remanejar vale a ordem alfabética.
  const coringa = await criarPessoa("ZCORINGA", "admin");
  const estrategista = await criarPessoa("EST", "estrategista");
  const anonimo = createClient(URL, ANON, semSessao);
  await servico.from("perfis").update({ atende_calls: true }).eq("id", coringa.perfilId);
  const codigo = (error) => error?.message ?? "";

  const { dia, as } = diaUtil();
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay();
  const lead = (closer, hora, nome = `${MARCA} lead`) => ({
    p_lead: null, p_nome: nome, p_whatsapp: "1", p_instagram: "", p_email: "", p_origem: "seguidor",
    p_perfil: "", p_observacao: "", p_closer: closer, p_inicio: as(hora),
  });

  const { error: salvou } = await c1.cliente.rpc("salvar_horarios", {
    p_closer: c1.perfilId,
    p_faixas: [
      { dia: dow, inicio: "09:00", fim: "10:00" },
      { dia: dow, inicio: "10:00", fim: "11:00" },
      { dia: dow, inicio: "14:00", fim: "15:00" },
    ],
    p_duracao: 45,
    p_intervalo: 15,
  });
  const { data: faixas } = await servico.from("faixas_horario").select("inicio").eq("closer_id", c1.perfilId);
  confere("closer salva os horários e faixas encostadas viram uma", !salvou && faixas?.length === 2);
  const { error: alheio } = await c2.cliente.rpc("salvar_horarios", { p_closer: c1.perfilId, p_faixas: [], p_duracao: 45, p_intervalo: 15 });
  confere("closer não mexe nos horários de outra", codigo(alheio).includes("SEM_PERMISSAO"));
  const { error: daSdr } = await sdr1.cliente.rpc("salvar_horarios", { p_closer: c1.perfilId, p_faixas: [], p_duracao: 45, p_intervalo: 15 });
  confere("SDR não mexe em horários", codigo(daSdr).includes("SEM_PERMISSAO"));

  const grade = async (cliente, closer) =>
    ((await cliente.rpc("horarios", { p_de: dia, p_ate: dia })).data ?? []).filter((h) => h.closer_id === closer);
  const hora = (h) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(h.inicio));
  const doC1 = await grade(sdr1.cliente, c1.perfilId);
  confere("grade da closer sai das faixas (9h, 10h e 14h)", doC1.map(hora).join() === "09:00,10:00,14:00");
  const doC2 = await grade(sdr1.cliente, c2.perfilId);
  confere("closer sem faixas tem o padrão das 9h às 19h", doC2.length === 10);
  const doCoringa = await grade(sdr1.cliente, coringa.perfilId);
  confere("admin que atende calls aparece na agenda", doCoringa.length === 10);
  const doGestor = await grade(sdr1.cliente, gestor.perfilId);
  confere("admin que não atende calls não aparece", doGestor.length === 0);
  for (const [quem, cliente] of [["estrategista", estrategista.cliente], ["sem login", anonimo]]) {
    const { data, error } = await cliente.rpc("horarios", { p_de: dia, p_ate: dia });
    confere(`${quem} não lê a agenda`, Boolean(error) || !data?.length);
  }

  const { error: fora } = await sdr1.cliente.rpc("agendar_call", lead(c1.perfilId, "09:30"));
  confere("banco recusa horário fora da grade", codigo(fora).includes("HORARIO_FORA"));
  const { error: semAtender } = await sdr1.cliente.rpc("agendar_call", lead(gestor.perfilId, "09:00"));
  confere("banco recusa admin que não atende calls", codigo(semAtender).includes("CLOSER_INVALIDA"));
  const { error: agendou } = await sdr1.cliente.rpc("agendar_call", lead(c1.perfilId, "09:00"));
  confere("SDR agenda num horário da grade", !agendou);
  confere("horário agendado fica ocupado", (await grade(sdr2.cliente, c1.perfilId))[0]?.situacao === "ocupado");

  // Reserva
  const { data: reserva, error: reservou } = await sdr1.cliente.rpc("reservar_horario", {
    p_closer: c1.perfilId, p_inicio: as("10:00"), p_minutos: 30, p_nome: "Lead reservado", p_whatsapp: "9",
  });
  confere("SDR reserva um horário", !reservou && Boolean(reserva));
  const vistoPelaOutra = (await grade(sdr2.cliente, c1.perfilId))[1];
  confere(
    "a outra SDR vê \"reservado por\", sem os dados da reserva",
    vistoPelaOutra?.situacao === "reservado" && vistoPelaOutra.reservado_por?.includes("SDR1") && !vistoPelaOutra.reserva_id,
  );
  const vistoPelaCloser = (await grade(c1.cliente, c1.perfilId))[1];
  confere("a closer não vê reservas", vistoPelaCloser?.situacao === "livre" && !vistoPelaCloser.reservado_por);
  const { data: reservasCloser } = await c1.cliente.from("reservas").select("id");
  const { data: reservasOutra } = await sdr2.cliente.from("reservas").select("id");
  confere("só a dona e o admin leem a reserva", !reservasCloser?.length && !reservasOutra?.length);
  const { error: furou } = await sdr2.cliente.rpc("agendar_call", lead(c1.perfilId, "10:00"));
  confere("outra SDR não agenda no horário reservado", codigo(furou).includes("HORARIO_RESERVADO"));
  const { error: reservaDupla } = await sdr2.cliente.rpc("reservar_horario", {
    p_closer: c1.perfilId, p_inicio: as("10:00"), p_minutos: 30, p_nome: "x", p_whatsapp: "",
  });
  confere("um horário só tem uma reserva", codigo(reservaDupla).includes("HORARIO_RESERVADO"));
  const { error: soltouAlheia } = await sdr2.cliente.rpc("soltar_reserva", { p_reserva: reserva });
  confere("SDR não solta reserva de outra", codigo(soltouAlheia).includes("RESERVA"));
  const { error: usouReserva } = await sdr1.cliente.rpc("agendar_call", lead(c1.perfilId, "10:00"));
  const { data: confirmada } = await servico.from("reservas").select("status").eq("id", reserva).single();
  confere("a dona agenda no horário reservado e a reserva vira confirmada", !usouReserva && confirmada?.status === "confirmada");

  const minhas = [];
  for (const h of ["11:00", "12:00", "13:00"]) {
    const { data } = await sdr2.cliente.rpc("reservar_horario", {
      p_closer: c2.perfilId, p_inicio: as(h), p_minutos: 15, p_nome: "x", p_whatsapp: "",
    });
    minhas.push(data);
  }
  const { error: quarta } = await sdr2.cliente.rpc("reservar_horario", {
    p_closer: c2.perfilId, p_inicio: as("15:00"), p_minutos: 15, p_nome: "x", p_whatsapp: "",
  });
  confere("no máximo 3 reservas ativas por SDR", minhas.every(Boolean) && codigo(quarta).includes("LIMITE_RESERVAS"));
  const { error: soltou } = await sdr2.cliente.rpc("soltar_reserva", { p_reserva: minhas[0] });
  confere("a dona solta a própria reserva", !soltou);
  const { error: closerReserva } = await c1.cliente.rpc("reservar_horario", {
    p_closer: c2.perfilId, p_inicio: as("16:00"), p_minutos: 15, p_nome: "x", p_whatsapp: "",
  });
  confere("closer não reserva horário", codigo(closerReserva).includes("SEM_PERMISSAO"));

  // Bloqueio
  const { error: bloqueou } = await c1.cliente.rpc("bloquear_horario", {
    p_closer: c1.perfilId, p_inicio: as("14:00"), p_fim: as("14:30"), p_motivo: "médico",
  });
  confere("closer bloqueia horário", !bloqueou && (await grade(sdr1.cliente, c1.perfilId))[2]?.situacao === "ocupado");
  const { error: bloqueioComCall } = await c1.cliente.rpc("bloquear_horario", {
    p_closer: c1.perfilId, p_inicio: as("09:00"), p_fim: as("09:30"), p_motivo: "",
  });
  confere("não bloqueia horário com call", codigo(bloqueioComCall).includes("TEM_CALL"));
  for (const [quem, cliente] of [["outra closer", c2.cliente], ["SDR", sdr1.cliente]]) {
    const { error } = await cliente.rpc("bloquear_horario", {
      p_closer: c1.perfilId, p_inicio: as("15:00"), p_fim: as("15:30"), p_motivo: "",
    });
    confere(`${quem} não bloqueia a agenda da closer`, codigo(error).includes("SEM_PERMISSAO"));
  }
  const { data: bloqueiosSdr } = await sdr1.cliente.from("bloqueios").select("motivo");
  confere("SDR não lê o motivo do bloqueio", !bloqueiosSdr?.length);

  // Ausência e remanejar
  const { error: ausenciaCloser } = await c1.cliente.rpc("registrar_ausencia", {
    p_closer: c1.perfilId, p_de: as("00:00"), p_ate: as("23:59"), p_motivo: "",
  });
  confere("closer não marca ausência", codigo(ausenciaCloser).includes("SEM_PERMISSAO"));
  const { error: ausente } = await gestor.cliente.rpc("registrar_ausencia", {
    p_closer: c1.perfilId, p_de: as("00:00"), p_ate: as("23:59"), p_motivo: "folga",
  });
  confere("admin marca ausência", !ausente && (await grade(sdr1.cliente, c1.perfilId)).every((h) => h.situacao === "ausente"));
  const { error: comAusente } = await sdr1.cliente.rpc("agendar_call", lead(c1.perfilId, "14:00"));
  confere("banco recusa call com closer ausente", codigo(comAusente).includes("CLOSER_AUSENTE"));
  const { error: remanejouCloser } = await c1.cliente.rpc("remanejar_calls", { p_closer: c1.perfilId });
  confere("closer não remaneja", codigo(remanejouCloser).includes("SEM_PERMISSAO"));
  // Remanejar entrega calls a qualquer closer presente. Com closer de verdade
  // ativo, as calls de teste cairiam para ela: aí o teste não roda aqui.
  const { data: reais } = await servico.from("perfis").select("id").eq("ativo", true)
    .not("nome", "like", `${MARCA}%`).or("papel.eq.closer,and(papel.eq.admin,atende_calls.eq.true)");
  if (reais?.length) {
    console.log(`pulei  remanejar: há ${reais.length} closer(s) real(is) ativo(s); testar com rollback no banco`);
  } else {
    const { data: r1 } = await gestor.cliente.rpc("remanejar_calls", { p_closer: c1.perfilId });
    const { data: foram } = await servico.from("leads").select("closer_id").eq("sdr_id", sdr1.perfilId);
    // Primeira call: empate (0 calls), vai pela ordem alfabética (CLOSER2).
    // Segunda: a CLOSER2 já tem 1, então vai para quem tem menos (o coringa).
    confere(
      "remanejar reparte as calls pela closer presente com menos calls no dia",
      r1?.movidas === 2 &&
        foram?.filter((l) => l.closer_id === c2.perfilId).length === 1 &&
        foram?.filter((l) => l.closer_id === coringa.perfilId).length === 1,
    );
    await gestor.cliente.rpc("registrar_ausencia", { p_closer: c2.perfilId, p_de: as("00:00"), p_ate: as("23:59"), p_motivo: "" });
    const { data: r2 } = await gestor.cliente.rpc("remanejar_calls", { p_closer: c2.perfilId });
    const { data: noCoringa } = await servico.from("leads").select("closer_id").eq("sdr_id", sdr1.perfilId);
    confere("admin que atende calls recebe call remanejada", r2?.movidas === 1 && noCoringa?.every((l) => l.closer_id === coringa.perfilId));
    await gestor.cliente.rpc("registrar_ausencia", { p_closer: coringa.perfilId, p_de: as("00:00"), p_ate: as("23:59"), p_motivo: "" });
    const { data: r3 } = await gestor.cliente.rpc("remanejar_calls", { p_closer: coringa.perfilId });
    const { data: voltaram } = await servico.from("leads").select("status").eq("sdr_id", sdr1.perfilId);
    confere("sem closer livre, a call volta para a SDR remarcar", r3?.devolvidas === 2 && voltaram?.every((l) => l.status === "remarcar"));

  }

  const { data: equipe } = await sdr1.cliente.rpc("equipe_vendas");
  confere(
    "SDR vê o admin que atende calls como closer",
    (equipe ?? []).some((p) => p.id === coringa.perfilId && p.papel === "closer") &&
      !(equipe ?? []).some((p) => p.id === gestor.perfilId),
  );
  const { data: virou } = await c1.cliente.from("perfis").update({ atende_calls: true }).eq("id", c1.perfilId).select("id");
  confere("só o admin liga \"atende calls\"", !virou?.length);
}

// Etapa D: Google Agenda. Token só para o servidor; títulos só para a closer e o admin.
async function testarGoogle() {
  const c1 = await criarPessoa("GCLOSER1", "closer");
  const c2 = await criarPessoa("GCLOSER2", "closer");
  const sdr = await criarPessoa("GSDR", "sdr");
  const gestor = await criarPessoa("GADM", "admin");
  const estrategista = await criarPessoa("GEST", "estrategista");
  const anonimo = createClient(URL, ANON, semSessao);
  const { dia, as } = diaUtil();

  await servico.from("google_conexoes").insert({ perfil_id: c1.perfilId, refresh_cifrado: "falso" });
  for (const [quem, cliente] of [["a própria closer", c1.cliente], ["o admin", gestor.cliente], ["sem login", anonimo]]) {
    const { data } = await cliente.from("google_conexoes").select("refresh_cifrado");
    confere(`${quem} não lê o token do Google`, !data?.length);
  }
  const situacao = async (cliente) => ((await cliente.rpc("situacao_google")).data ?? []).map((g) => g.perfil_id);
  confere("closer vê a situação da própria conexão", (await situacao(c1.cliente)).includes(c1.perfilId));
  confere("closer não vê a conexão de outra", !(await situacao(c2.cliente)).includes(c1.perfilId));
  confere("SDR e admin veem a situação", (await situacao(sdr.cliente)).includes(c1.perfilId) && (await situacao(gestor.cliente)).includes(c1.perfilId));
  confere("estrategista não vê conexões", !(await situacao(estrategista.cliente)).length);

  const leitura = (bloqueios) => ({
    p_closer: c1.perfilId,
    p_de: as("00:00"),
    p_ate: as("23:59"),
    p_eventos: [
      { id: "comp", inicio: as("10:00"), fim: as("11:00"), titulo: `${MARCA} dentista`, tipo: "compromisso" },
      { id: "livre", inicio: as("19:30"), fim: as("20:30"), titulo: "LIVRE", tipo: "livre" },
    ],
    p_bloqueios: bloqueios,
  });
  for (const [quem, cliente] of [["closer", c1.cliente], ["admin", gestor.cliente]]) {
    const { error } = await cliente.rpc("gravar_leitura_google", leitura([]));
    confere(`${quem} logado não grava leitura do Google`, Boolean(error));
  }
  const { error: gravou } = await servico.rpc("gravar_leitura_google",
    leitura([{ id: "bloq", inicio: as("12:00"), fim: as("13:00"), motivo: "médico" }]));
  confere("servidor grava a leitura da agenda", !gravou);

  const grade = ((await sdr.cliente.rpc("horarios", { p_de: dia, p_ate: dia })).data ?? []).filter((h) => h.closer_id === c1.perfilId);
  const hora = (h) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(h.inicio));
  const sit = (hh) => grade.find((h) => hora(h) === hh)?.situacao;
  confere("compromisso do Google deixa o horário ocupado", sit("10:00") === "ocupado");
  confere("bloqueio do Google deixa o horário ocupado", sit("12:00") === "ocupado");
  confere("evento LIVRE abre horário extra", sit("19:30") === "livre");
  confere("horário sem nada continua livre", sit("14:00") === "livre");

  const titulos = async (cliente) => (await cliente.from("eventos_google").select("titulo").eq("closer_id", c1.perfilId)).data ?? [];
  confere("closer lê os títulos da própria agenda", (await titulos(c1.cliente)).length === 2);
  confere("admin lê os títulos", (await titulos(gestor.cliente)).length === 2);
  for (const [quem, cliente] of [["SDR", sdr.cliente], ["outra closer", c2.cliente], ["estrategista", estrategista.cliente], ["sem login", anonimo]]) {
    confere(`${quem} não lê os títulos da agenda`, !(await titulos(cliente)).length);
  }
  const { data: bloq } = await c1.cliente.from("bloqueios").select("motivo, google_evento_id").eq("closer_id", c1.perfilId);
  confere("bloqueio feito no Google aparece na Central", bloq?.length === 1 && bloq[0].google_evento_id === "bloq");
  await servico.rpc("gravar_leitura_google", leitura([]));
  const { data: semBloq } = await servico.from("bloqueios").select("id").eq("closer_id", c1.perfilId);
  confere("bloqueio apagado no Google sai da Central", !semBloq?.length);

  const { data: lead, error: agendou } = await sdr.cliente.rpc("agendar_call", {
    p_lead: null, p_nome: `${MARCA} lead G`, p_whatsapp: "1", p_instagram: "", p_email: "", p_origem: "seguidor",
    p_perfil: "", p_observacao: "", p_closer: c1.perfilId, p_inicio: as("14:00"),
  });
  confere("SDR agenda com a closer conectada", !agendou);
  for (const [quem, cliente] of [["closer", c1.cliente], ["admin", gestor.cliente]]) {
    const { error } = await cliente.rpc("aplicar_google", { p_lead: lead, p_acao: "realizada", p_inicio: null });
    confere(`${quem} logado não aplica mudança "do Google"`, Boolean(error));
  }
  const status = async () => (await servico.from("leads").select("status").eq("id", lead).single()).data?.status;
  await servico.rpc("aplicar_google", { p_lead: lead, p_acao: "nao_compareceu", p_inicio: null });
  confere("# no Google marca não compareceu", (await status()) === "noshow");
  await servico.rpc("aplicar_google", { p_lead: lead, p_acao: "voltou", p_inicio: null });
  confere("tirar o # devolve a call", (await status()) === "agendado");
  await servico.rpc("aplicar_google", { p_lead: lead, p_acao: "realizada", p_inicio: null });
  confere("Realizada automática", (await status()) === "realizada");
  const { data: hist } = await c1.cliente.from("lead_eventos").select("detalhe").eq("lead_id", lead).eq("tipo", "status");
  confere("histórico guarda que veio do Google", hist?.some((e) => e.detalhe?.origem === "google") && hist?.some((e) => e.detalhe?.origem === "automatico"));
  // "#" escrito depois da Realizada automática também vale (14/12/2026).
  await servico.rpc("aplicar_google", { p_lead: lead, p_acao: "nao_compareceu", p_inicio: null });
  confere("# depois da Realizada automática marca não compareceu", (await status()) === "noshow");
  await servico.from("leads").update({ status: "contrato" }).eq("id", lead);
  const { data: deNovo } = await servico.rpc("aplicar_google", { p_lead: lead, p_acao: "nao_compareceu", p_inicio: null });
  confere("Google não mexe em call que o closer já levou adiante", deNovo === false && (await status()) === "contrato");

  await servico.from("leads").update({ meet_link: "https://meet.google.com/teste" }).eq("id", lead);
  const { data: daSdr } = await sdr.cliente.from("leads").select("meet_link").eq("id", lead).single();
  confere("SDR vê o link do Meet da própria call", daSdr?.meet_link === "https://meet.google.com/teste");
}

// Etapa E: comissão só para o admin; mês fechado não muda.
async function testarComissoes() {
  const closer = await criarPessoa("CCLOSER", "closer");
  const sdr = await criarPessoa("CSDR", "sdr");
  const gestor = await criarPessoa("CADM", "admin");
  const estrategista = await criarPessoa("CEST", "estrategista");
  const anonimo = createClient(URL, ANON, semSessao);
  const MES_TESTE = "2000-01-01";
  await servico.from("comissao_eventos").delete().eq("mes", MES_TESTE);
  await servico.from("comissao_meses").delete().eq("mes", MES_TESTE);

  const { data: regras } = await gestor.cliente.from("regras_comissao").select("vigente_desde");
  confere("admin lê as regras da comissão", (regras ?? []).length > 0);
  for (const [quem, cliente] of [["SDR", sdr.cliente], ["closer", closer.cliente], ["estrategista", estrategista.cliente], ["sem login", anonimo]]) {
    let nada = true;
    for (const tabela of ["regras_comissao", "comissao_meses", "comissao_linhas", "comissao_eventos"]) {
      const { data } = await cliente.from(tabela).select("*").limit(1);
      if (data?.length) nada = false;
    }
    confere(`${quem} não vê nada de comissão`, nada);
  }

  const { data: lead } = await servico.from("leads").insert({
    nome: `${MARCA} venda`, whatsapp: "1", origem: "seguidor", sdr_id: sdr.perfilId, sdr_origem_id: sdr.perfilId,
    closer_id: closer.perfilId, inicio: new Date().toISOString(), status: "contrato",
  }).select("id").single();
  await semAviso(lead.id);
  await servico.from("leads").update({
    status: "venda", vendido_em: new Date().toISOString(), venda: { entrada: 4000, total: 28000, cheia: true },
  }).eq("id", lead.id);
  for (const [quem, cliente] of [["SDR", sdr.cliente], ["closer", closer.cliente]]) {
    const { error } = await cliente.rpc("marcar_parcela_paga", { p_lead: lead.id, p_dia: "2026-12-01" });
    confere(`${quem} não marca a 1ª parcela`, Boolean(error));
  }
  const { error: marcou } = await gestor.cliente.rpc("marcar_parcela_paga", { p_lead: lead.id, p_dia: "2026-12-01" });
  const { data: paga } = await servico.from("leads").select("primeira_parcela_paga_em").eq("id", lead.id).single();
  confere("admin marca a 1ª parcela paga", !marcou && paga?.primeira_parcela_paga_em === "2026-12-01");

  for (const [quem, cliente] of [["admin", gestor.cliente], ["closer", closer.cliente]]) {
    const { error } = await cliente.rpc("gravar_fechamento", { p_mes: MES_TESTE, p_quem: null, p_linhas: [], p_total: 0 });
    confere(`${quem} logado não grava fechamento direto`, Boolean(error));
  }
  const { data: fechou } = await servico.rpc("gravar_fechamento", { p_mes: MES_TESTE, p_quem: gestor.perfilId, p_linhas: [], p_total: 0 });
  const { data: deNovo } = await servico.rpc("gravar_fechamento", { p_mes: MES_TESTE, p_quem: gestor.perfilId, p_linhas: [], p_total: 9 });
  confere("mês fechado não é gravado de novo", fechou === true && deNovo === false);
  const { error: noFechado } = await gestor.cliente.rpc("marcar_parcela_paga", { p_lead: lead.id, p_dia: "2000-01-15" });
  confere("parcela não entra em mês fechado", (noFechado?.message ?? "").includes("MES_FECHADO"));
  const { error: semMotivo } = await gestor.cliente.rpc("reabrir_mes", { p_mes: MES_TESTE, p_motivo: " " });
  confere("reabrir exige motivo", (semMotivo?.message ?? "").includes("MOTIVO"));
  const { error: closerReabre } = await closer.cliente.rpc("reabrir_mes", { p_mes: MES_TESTE, p_motivo: "x" });
  confere("closer não reabre mês", Boolean(closerReabre));
  const { error: reabriu } = await gestor.cliente.rpc("reabrir_mes", { p_mes: MES_TESTE, p_motivo: `${MARCA} correção` });
  const { data: hist } = await servico.from("comissao_eventos").select("tipo, motivo").eq("mes", MES_TESTE);
  confere("admin reabre com motivo registrado", !reabriu && hist?.some((h) => h.tipo === "reabriu" && h.motivo.includes("correção")));
  await servico.from("comissao_eventos").delete().eq("mes", MES_TESTE);
  await servico.from("comissao_meses").delete().eq("mes", MES_TESTE);

  const { error: closerRegras } = await closer.cliente.rpc("salvar_regras_comissao", { p_regras: {} });
  confere("closer não muda as regras", Boolean(closerRegras));
}

async function testarParcerias() {
  const est1 = await criarPessoa("PEST1", "estrategista");
  const est2 = await criarPessoa("PEST2", "estrategista");
  const gestor = await criarPessoa("PADM", "admin");
  const closer = await criarPessoa("PCLOSER", "closer");
  const sdr = await criarPessoa("PSDR", "sdr");
  const anonimo = createClient(URL, ANON, semSessao);
  const codigo = (error) => error?.message ?? "";

  // Lead em contrato; a parceria nasce antes (de est1) e a venda entra depois.
  const { data: lead } = await servico.from("leads").insert({
    nome: `${MARCA} parceria`, whatsapp: "11999999999", origem: "seguidor", sdr_id: sdr.perfilId,
    sdr_origem_id: sdr.perfilId, closer_id: closer.perfilId, inicio: new Date().toISOString(), status: "contrato",
  }).select("id").single();
  const parceria = await semAviso(lead.id, est1.perfilId);
  await servico.from("parceria_entregas").insert([
    { parceria_id: parceria, titulo: "Montar produto", ordem: 1 },
    { parceria_id: parceria, titulo: "Montar oferta", ordem: 2 },
  ]);
  await servico.from("leads").update({
    status: "venda", vendido_em: new Date().toISOString(), venda: { entrada: 4000, total: 28000 },
  }).eq("id", lead.id);
  const { count: duplicada } = await servico.from("parcerias").select("id", { count: "exact", head: true }).eq("lead_id", lead.id);
  confere("venda não cria parceria repetida", duplicada === 1);

  const { data: minha } = await est1.cliente.from("parcerias").select("id").eq("id", parceria);
  confere("estrategista vê o próprio cliente", minha?.length === 1);
  const { data: leadDele } = await est1.cliente.from("leads").select("id, whatsapp").eq("id", lead.id);
  confere("estrategista lê a venda do próprio cliente", leadDele?.length === 1);
  for (const [quem, cliente] of [["outro estrategista", est2.cliente], ["closer", closer.cliente], ["SDR", sdr.cliente], ["sem login", anonimo]]) {
    let nada = true;
    for (const [tabela, coluna] of [["parcerias", "id"], ["parceria_entregas", "parceria_id"], ["parceria_calls", "parceria_id"], ["parceria_eventos", "parceria_id"]]) {
      const { data } = await cliente.from(tabela).select("id").eq(coluna, parceria);
      if (data?.length) nada = false;
    }
    confere(`${quem} não vê o cliente de outro`, nada);
  }
  const { data: leadAlheio } = await est2.cliente.from("leads").select("id").eq("id", lead.id);
  confere("outro estrategista não lê a venda", !leadAlheio?.length);
  const { data: semModelo } = await closer.cliente.from("entrega_modelos").select("id").limit(1);
  confere("closer não lê o modelo das entregas", !semModelo?.length);
  const { data: modelo } = await est1.cliente.from("entrega_modelos").select("id").limit(1);
  confere("estrategista lê o modelo das entregas", (modelo ?? []).length > 0);
  const { error: estMudaModelo, data: mudouModelo } = await est1.cliente.from("entrega_modelos").update({ titulo: "x" }).eq("id", modelo?.[0]?.id ?? "").select("id");
  confere("estrategista não muda o modelo", Boolean(estMudaModelo) || !mudouModelo?.length);

  const { data: entregas } = await servico.from("parceria_entregas").select("id").eq("parceria_id", parceria).order("ordem");
  const e1 = entregas[0].id;
  const { error: alheio } = await est2.cliente.rpc("mudar_entrega", { p_entrega: e1, p_status: "feito", p_obs: null });
  confere("outro estrategista não marca a entrega", codigo(alheio).includes("SEM_PERMISSAO"));
  const { error: closerMarca } = await closer.cliente.rpc("mudar_entrega", { p_entrega: e1, p_status: "feito", p_obs: null });
  confere("closer não marca a entrega", Boolean(closerMarca));
  const { error: marcou } = await est1.cliente.rpc("mudar_entrega", { p_entrega: e1, p_status: "feito", p_obs: "feito na call" });
  const { data: feita } = await servico.from("parceria_entregas").select("status, observacao, feito_em").eq("id", e1).single();
  confere("estrategista marca a entrega como feita", !marcou && feita?.status === "feito" && feita.feito_em && feita.observacao === "feito na call");
  const { error: invalido } = await est1.cliente.rpc("mudar_entrega", { p_entrega: e1, p_status: "pronto", p_obs: null });
  confere("situação inválida é recusada", codigo(invalido).includes("STATUS"));
  const { error: direto } = await est1.cliente.from("parceria_entregas").update({ status: "a_fazer" }).eq("id", e1).select("id");
  const { data: aindaFeita } = await servico.from("parceria_entregas").select("status").eq("id", e1).single();
  confere("ninguém grava a entrega por fora da função", aindaFeita?.status === "feito" && Boolean(direto));

  // Entregas extras (overdelivery): titular registra; outro estrategista e SDR não.
  const { error: extra } = await est1.cliente.rpc("registrar_extra", { p_parceria: parceria, p_dia: "2026-12-05", p_descricao: "revisei a copy", p_minutos: 90 });
  confere("titular registra entrega extra", !extra);
  const { error: extraAlheio } = await est2.cliente.rpc("registrar_extra", { p_parceria: parceria, p_dia: "2026-12-05", p_descricao: "x", p_minutos: null });
  confere("outro estrategista não registra extra no cliente alheio", !!extraAlheio);
  const { error: extraFuturo } = await est1.cliente.rpc("registrar_extra", { p_parceria: parceria, p_dia: "2099-01-01", p_descricao: "x", p_minutos: null });
  confere("extra com dia no futuro é recusado", !!extraFuturo);
  const { data: extrasSdr } = await sdr.cliente.from("parceria_extras").select("id").eq("parceria_id", parceria);
  confere("SDR não lê os extras", !extrasSdr?.length);
  const { data: extrasAlheios } = await est2.cliente.from("parceria_extras").select("id").eq("parceria_id", parceria);
  confere("outro estrategista não lê os extras", !extrasAlheios?.length);
  const { data: extrasMeus } = await est1.cliente.from("parceria_extras").select("id, minutos").eq("parceria_id", parceria);
  confere("titular lê o extra com o tempo", extrasMeus?.length === 1 && extrasMeus[0].minutos === 90);
  const { error: apagouAlheio } = await est2.cliente.rpc("apagar_extra", { p_extra: extrasMeus?.[0]?.id });
  confere("outro estrategista não apaga extra", !!apagouAlheio);
  const { error: apagou } = await est1.cliente.rpc("apagar_extra", { p_extra: extrasMeus?.[0]?.id });
  confere("titular apaga o próprio extra", !apagou);

  const { error: call } = await est1.cliente.rpc("registrar_call_parceria", { p_parceria: parceria, p_dia: "2026-12-10", p_estrategista: est2.perfilId, p_assunto: "conteúdos" });
  confere("estrategista registra call mensal com outro estrategista", !call);
  const { error: callAlheia } = await est2.cliente.rpc("registrar_call_parceria", { p_parceria: parceria, p_dia: "2026-12-10", p_estrategista: null, p_assunto: "x" });
  confere("outro estrategista não registra call no cliente alheio", Boolean(callAlheia));

  const { error: estTroca } = await est1.cliente.rpc("trocar_estrategista_parceria", { p_parceria: parceria, p_estrategista: est2.perfilId });
  confere("estrategista não troca o responsável", Boolean(estTroca));
  const { error: troca } = await gestor.cliente.rpc("trocar_estrategista_parceria", { p_parceria: parceria, p_estrategista: est2.perfilId });
  const { data: avisos2 } = await est2.cliente.from("notificacoes").select("id, texto").eq("parceria_id", parceria);
  confere("admin troca o estrategista e o novo é avisado", !troca && avisos2?.length === 1);
  const { data: avisosAlheios } = await est1.cliente.from("notificacoes").select("id").eq("parceria_id", parceria);
  confere("cada um só vê os próprios avisos", !avisosAlheios?.length);
  const { data: perdeu } = await est1.cliente.from("parcerias").select("id").eq("id", parceria);
  confere("quem saiu não vê mais o cliente", !perdeu?.length);
  await est2.cliente.rpc("marcar_notificacoes_lidas", { p_parceria: parceria });
  const { data: lidos } = await servico.from("notificacoes").select("lida_em").eq("parceria_id", parceria);
  confere("estrategista marca os avisos como lidos", lidos?.length === 1 && lidos.every((n) => n.lida_em));

  const { error: estEncerra } = await est2.cliente.rpc("mudar_status_parceria", { p_parceria: parceria, p_status: "encerrada" });
  confere("estrategista não encerra a parceria", Boolean(estEncerra));
  const { error: encerrou } = await gestor.cliente.rpc("mudar_status_parceria", { p_parceria: parceria, p_status: "encerrada" });
  const { error: mexeEncerrada } = await est2.cliente.rpc("mudar_entrega", { p_entrega: e1, p_status: "a_fazer", p_obs: null });
  confere("parceria encerrada não aceita mudança", !encerrou && codigo(mexeEncerrada).includes("PARCERIA_FECHADA"));
  await gestor.cliente.rpc("mudar_status_parceria", { p_parceria: parceria, p_status: "ativa" });

  // Venda desfeita: a parceria fica cancelada e o estrategista é avisado.
  await servico.from("leads").update({ status: "realizada", venda: null, vendido_em: null }).eq("id", lead.id);
  const { data: cancelada } = await servico.from("parcerias").select("status").eq("id", parceria).single();
  const { count: avisoCancel } = await servico.from("notificacoes").select("id", { count: "exact", head: true }).eq("parceria_id", parceria).is("lida_em", null);
  confere("venda desfeita cancela a parceria e avisa", cancelada?.status === "cancelada" && avisoCancel === 1);
  await servico.from("leads").update({ status: "venda", vendido_em: new Date().toISOString(), venda: { total: 1 } }).eq("id", lead.id);
  const { data: reaberta } = await servico.from("parcerias").select("status").eq("id", parceria).single();
  confere("venda registrada de novo reabre a parceria", reaberta?.status === "ativa");

  const { data: pessoas } = await sdr.cliente.rpc("pessoas_da_parceria", { p_parceria: parceria });
  confere("SDR não lê as pessoas da parceria", !pessoas?.length);

  // Acompanhamento da entrega. A indicação nasce direto no banco (a função
  // escolheria uma SDR real); a função é testada à parte, com rollback.
  const { data: ind } = await servico.from("leads").insert({
    nome: `${MARCA} indicado`, whatsapp: "2", origem: "indicacao", sdr_id: sdr.perfilId, sdr_origem_id: sdr.perfilId,
    status: "aceitou", parceria_indicou_id: parceria, profissional_liberal: true,
  }).select("id").single();
  const { data: indDono } = await est2.cliente.from("leads").select("id").eq("id", ind.id);
  confere("estrategista vê a indicação do próprio cliente", indDono?.length === 1);
  const { data: indAlheia } = await est1.cliente.from("leads").select("id").eq("id", ind.id);
  confere("outro estrategista não vê a indicação", !indAlheia?.length);
  const { error: indAlheiaReg } = await est1.cliente.rpc("registrar_indicacao", { p_parceria: parceria, p_nome: "x", p_whatsapp: "1", p_profissao: "", p_liberal: true });
  confere("outro estrategista não registra indicação no cliente alheio", Boolean(indAlheiaReg));
  const { error: closerReg } = await closer.cliente.rpc("registrar_indicacao", { p_parceria: parceria, p_nome: "x", p_whatsapp: "1", p_profissao: "", p_liberal: true });
  confere("closer não registra indicação", Boolean(closerReg));
  const { error: estInvalida } = await est2.cliente.rpc("invalidar_indicacao", { p_lead: ind.id, p_invalida: true });
  const { error: admInvalida } = await gestor.cliente.rpc("invalidar_indicacao", { p_lead: ind.id, p_invalida: true });
  const { data: invalidada } = await servico.from("leads").select("indicacao_invalida").eq("id", ind.id).single();
  confere("só o admin tira a indicação da conta", Boolean(estInvalida) && !admInvalida && invalidada?.indicacao_invalida === true);

  const { error: estConclui } = await est2.cliente.rpc("marcar_parceria_concluida", { p_parceria: parceria, p_concluida: true });
  const { error: admConclui } = await gestor.cliente.rpc("marcar_parceria_concluida", { p_parceria: parceria, p_concluida: true });
  const { data: concluida } = await servico.from("parcerias").select("concluida_em, nps_token").eq("id", parceria).single();
  confere("só o admin marca a implementação concluída", Boolean(estConclui) && !admConclui && Boolean(concluida?.concluida_em));

  for (const [quem, cliente] of [["sem login", anonimo], ["estrategista", est2.cliente], ["admin", gestor.cliente]]) {
    const { error } = await cliente.rpc("responder_nps", { p_token: concluida.nps_token, p_nota: 10, p_comentario: "" });
    confere(`${quem} não responde o NPS direto no banco`, Boolean(error));
  }
  const { data: resp1 } = await servico.rpc("responder_nps", { p_token: concluida.nps_token, p_nota: 9, p_comentario: "ok" });
  const { data: resp2 } = await servico.rpc("responder_nps", { p_token: concluida.nps_token, p_nota: 2, p_comentario: "" });
  const { data: nps } = await servico.from("parcerias").select("nps_nota").eq("id", parceria).single();
  confere("NPS aceita uma resposta só", resp1 === true && resp2 === false && nps?.nps_nota === 9);

  const { data: modelos } = await servico.from("entrega_modelos").select("id").eq("ativo", true).order("ordem").limit(2);
  const { error: estAntigo } = await est2.cliente.rpc("adicionar_cliente_antigo", { p_nome: `${MARCA} antigo`, p_whatsapp: "", p_inicio: "2026-10-01", p_estrategista: est2.perfilId, p_feitas: [] });
  confere("estrategista não adiciona cliente antigo", Boolean(estAntigo));
  const { data: antigo, error: admAntigo } = await gestor.cliente.rpc("adicionar_cliente_antigo", {
    p_nome: `${MARCA} antigo`, p_whatsapp: "3", p_inicio: "2026-10-01", p_estrategista: est2.perfilId, p_feitas: modelos.map((m) => m.id),
  });
  const { data: entAntigo } = await servico.from("parceria_entregas").select("status").eq("parceria_id", antigo ?? "");
  const { data: antigoVisto } = await est2.cliente.from("parcerias").select("id, cliente_nome").eq("id", antigo ?? "");
  confere("admin adiciona cliente antigo com entregas já feitas", !admAntigo && entAntigo?.filter((e) => e.status === "feito").length === 2 && antigoVisto?.length === 1);
  await servico.from("parcerias").delete().eq("id", antigo ?? "");

  // Playbook: apoio, linha do tempo e tentativas de contato.
  const { count: passos } = await servico.from("parceria_passos").select("id", { count: "exact", head: true }).eq("parceria_id", parceria);
  confere("parceria nova recebe a linha do tempo do playbook", (passos ?? 0) > 20);
  const { error: estApoio } = await est2.cliente.rpc("definir_apoio", { p_parceria: parceria, p_apoio: est1.perfilId });
  confere("estrategista não escolhe o apoio", Boolean(estApoio));
  const { error: apoioTitular } = await gestor.cliente.rpc("definir_apoio", { p_parceria: parceria, p_apoio: est2.perfilId });
  confere("apoio não pode ser o próprio titular", codigo(apoioTitular).includes("APOIO_TITULAR"));
  const { error: admApoio } = await gestor.cliente.rpc("definir_apoio", { p_parceria: parceria, p_apoio: est1.perfilId });
  const { data: apoioVe } = await est1.cliente.from("parcerias").select("id").eq("id", parceria);
  const { data: apoioLead } = await est1.cliente.from("leads").select("id").eq("id", lead.id);
  confere("admin escolhe o apoio, que passa a ver o cliente e a venda", !admApoio && apoioVe?.length === 1 && apoioLead?.length === 1);
  const { data: umPasso } = await servico.from("parceria_passos").select("id").eq("parceria_id", parceria).limit(1).single();
  const { error: apoioMarca } = await est1.cliente.rpc("marcar_passo", { p_passo: umPasso.id, p_feito: true });
  const { data: passoFeito } = await servico.from("parceria_passos").select("feito_em, feito_por").eq("id", umPasso.id).single();
  confere("apoio marca um passo da linha do tempo", !apoioMarca && Boolean(passoFeito?.feito_em) && passoFeito.feito_por === est1.perfilId);
  const { error: closerPasso } = await closer.cliente.rpc("marcar_passo", { p_passo: umPasso.id, p_feito: false });
  confere("closer não marca passo", Boolean(closerPasso));
  const { data: closerVePassos } = await closer.cliente.from("parceria_passos").select("id").eq("parceria_id", parceria);
  confere("closer não vê a linha do tempo", !closerVePassos?.length);
  const { error: contato } = await est1.cliente.rpc("registrar_contato", { p_parceria: parceria, p_dia: "2026-12-10", p_como: "Áudio", p_nota: "cobrei" });
  const { error: contatoSdr } = await sdr.cliente.rpc("registrar_contato", { p_parceria: parceria, p_dia: "2026-12-10", p_como: "Áudio", p_nota: "" });
  confere("titular/apoio registram tentativa de contato; SDR não", !contato && Boolean(contatoSdr));
  const { error: objetivo } = await est2.cliente.rpc("salvar_objetivo", { p_parceria: parceria, p_objetivo: "50 mil/mês" });
  const { data: obj } = await servico.from("parcerias").select("objetivo").eq("id", parceria).single();
  confere("titular salva o objetivo do expert", !objetivo && obj?.objetivo === "50 mil/mês");
  for (const [quem, cliente] of [["admin", gestor.cliente], ["estrategista", est2.cliente], ["sem login", anonimo]]) {
    const { error } = await cliente.rpc("avisos_da_entrega");
    confere(`${quem} não dispara a rotina de avisos`, Boolean(error));
  }
  await gestor.cliente.rpc("definir_apoio", { p_parceria: parceria, p_apoio: null });
  const { data: semApoio } = await est1.cliente.from("parcerias").select("id").eq("id", parceria);
  confere("tirar o apoio corta o acesso dele", !semApoio?.length);
}

// Minhas tarefas: cada um vê e mexe só nas próprias, nem o admin vê as dos outros.
async function testarTarefas() {
  const est1 = await criarPessoa("TEST1", "estrategista");
  const est2 = await criarPessoa("TEST2", "estrategista");
  const gestor = await criarPessoa("TADM", "admin");
  const anonimo = createClient(URL, ANON, semSessao);

  const { data: criada, error } = await est1.cliente
    .from("tarefas")
    .insert({ titulo: `${MARCA} tarefa`, prazo: "2026-12-20" })
    .select("id, dono_id")
    .single();
  confere("estrategista cria a própria tarefa", !error && criada?.dono_id === est1.perfilId);
  const { error: erroAlheia } = await est2.cliente.from("tarefas").insert({ titulo: `${MARCA} alheia`, dono_id: est1.perfilId });
  confere("ninguém cria tarefa em nome de outro", Boolean(erroAlheia));

  for (const [quem, cliente] of [["outro estrategista", est2.cliente], ["admin", gestor.cliente], ["sem login", anonimo]]) {
    const { data } = await cliente.from("tarefas").select("id").eq("id", criada.id);
    confere(`${quem} não vê a tarefa de outro`, !data?.length);
    await cliente.from("tarefas").update({ titulo: "mexido" }).eq("id", criada.id);
    await cliente.from("tarefas").delete().eq("id", criada.id);
  }
  const { data: depois } = await servico.from("tarefas").select("titulo").eq("id", criada.id).single();
  confere("tarefa continua intacta depois das tentativas", depois?.titulo === `${MARCA} tarefa`);
  const { error: erroDono } = await est1.cliente.from("tarefas").update({ dono_id: est2.perfilId }).eq("id", criada.id);
  const { data: dono } = await servico.from("tarefas").select("dono_id").eq("id", criada.id).single();
  confere("tarefa não passa para outro dono", Boolean(erroDono) || dono?.dono_id === est1.perfilId);
}

async function testarDossie() {
  const titular = await criarPessoa("DTIT", "estrategista");
  const outro = await criarPessoa("DOUT", "estrategista");
  const sdr = await criarPessoa("DSDR", "sdr");
  const closer = await criarPessoa("DCLO", "closer");
  const gestor = await criarPessoa("DADM", "admin");
  const anonimo = createClient(URL, ANON, semSessao);
  const { data: parceria, error } = await gestor.cliente.rpc("adicionar_cliente_antigo", {
    p_nome: `${MARCA} dossiê`, p_whatsapp: "", p_inicio: "2026-12-01", p_estrategista: titular.perfilId, p_feitas: [],
  });
  if (error) throw error;

  const { error: e1 } = await titular.cliente.from("dossies").upsert({ parceria_id: parceria, nicho: "Nicho teste" });
  const { error: e2 } = await titular.cliente.from("dossie_respostas").upsert({ parceria_id: parceria, codigo: "P01", secao: "A", resposta: "Resposta teste" });
  const { error: e3 } = await titular.cliente.from("dossie_acessos").upsert({ parceria_id: parceria, texto: "login teste" });
  const { error: e4 } = await titular.cliente.from("dossie_notas").insert({ parceria_id: parceria, titulo: "Links" });
  confere("titular escreve no dossiê, nos acessos e nas anotações", !e1 && !e2 && !e3 && !e4);

  for (const [quem, pessoa] of [["outro estrategista", outro], ["SDR", sdr], ["closer", closer]]) {
    const { data: lido } = await pessoa.cliente.from("dossie_respostas").select("resposta").eq("parceria_id", parceria);
    const { data: cab } = await pessoa.cliente.rpc("dossie_do_cliente", { p_parceria: parceria });
    confere(`${quem} lê o dossiê e o cabeçalho do cliente`, lido?.[0]?.resposta === "Resposta teste" && cab?.nome === `${MARCA} dossiê` && cab?.pode_editar === false);
    const { data: acessos } = await pessoa.cliente.from("dossie_acessos").select("texto").eq("parceria_id", parceria);
    confere(`${quem} não vê os acessos do cliente`, !acessos?.length);
    await pessoa.cliente.from("dossie_respostas").update({ resposta: "mexido" }).eq("parceria_id", parceria);
    await pessoa.cliente.from("dossies").update({ nicho: "mexido" }).eq("parceria_id", parceria);
    await pessoa.cliente.from("dossie_notas").delete().eq("parceria_id", parceria);
    const { error: ins } = await pessoa.cliente.from("dossie_respostas").insert({ parceria_id: parceria, codigo: "P02", secao: "A", resposta: "intruso" });
    confere(`${quem} não cria resposta no dossiê`, Boolean(ins));
  }
  const { data: resp } = await servico.from("dossie_respostas").select("resposta").eq("parceria_id", parceria);
  const { data: ficha } = await servico.from("dossies").select("nicho").eq("parceria_id", parceria).single();
  const { data: notas } = await servico.from("dossie_notas").select("id").eq("parceria_id", parceria);
  confere("dossiê intacto depois das tentativas de quem só lê", resp?.length === 1 && resp[0].resposta === "Resposta teste" && ficha?.nicho === "Nicho teste" && notas?.length === 1);

  const { data: anon } = await anonimo.from("dossie_respostas").select("codigo").eq("parceria_id", parceria);
  const { data: anonCab } = await anonimo.rpc("dossie_do_cliente", { p_parceria: parceria });
  confere("sem login não lê dossiê", !anon?.length && !anonCab);
  const { data: admAcessos } = await gestor.cliente.from("dossie_acessos").select("texto").eq("parceria_id", parceria);
  const { error: admEscreve } = await gestor.cliente.from("dossies").update({ nicho: "Nicho do admin" }).eq("parceria_id", parceria);
  confere("admin vê os acessos e escreve no dossiê", admAcessos?.[0]?.texto === "login teste" && !admEscreve);
  await servico.from("parcerias").delete().eq("id", parceria);
}

try {
  await limpar();
  await testar();
  await limpar();
  await testarEquipeDeVendas();
  await limpar();
  await testarLeads();
  await limpar();
  await testarAgenda();
  await limpar();
  await testarGoogle();
  await limpar();
  await testarComissoes();
  await limpar();
  await testarParcerias();
  await limpar();
  await testarTarefas();
  await limpar();
  await testarDossie();
} catch (erro) {
  console.error("Erro ao rodar o teste:", erro.message ?? erro);
  falhas += 1;
} finally {
  await limpar();
}

console.log(falhas ? `\n${falhas} falha(s).` : "\nIsolamento confirmado.");
process.exit(falhas ? 1 : 0);
