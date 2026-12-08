// Testes dos relatórios, do funil e da comissão. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calcularMes,
  comissaoDaCloser,
  comissaoDaSdr,
  periodoDoMes,
  proximoMes,
  REGRAS_PADRAO,
  regrasDoMes,
  semanasDoMes,
} from "./comissoes.ts";
import {
  aceites,
  funil,
  numeros,
  periodoDe,
  porQuePerdemos,
  ranking,
  relatorioDoDia,
  remarcadas,
  semanaDe,
  type LeadDoRelatorio,
  type Motivo,
} from "./relatorios.ts";

const motivos = new Map<string, Motivo>([
  ["antes", { id: "antes", texto: "Parou de responder antes da call", sem_call: true, nao_compareceu: false }],
  ["faltou", { id: "faltou", texto: "Não compareceu", sem_call: true, nao_compareceu: true }],
  ["caro", { id: "caro", texto: "Achou caro", sem_call: false, nao_compareceu: false }],
]);

let n = 0;
const lead = (extra: Partial<LeadDoRelatorio>): LeadDoRelatorio => ({
  id: `l${++n}`,
  nome: `Lead ${n}`,
  sdr_id: "sdr1",
  closer_id: "c1",
  origem: "seguidor",
  perfil: null,
  status: "realizada",
  inicio: "2026-11-10T13:00:00Z",
  agendado_em: "2026-11-08T13:00:00Z",
  vendido_em: null,
  perdido_em: null,
  venda: null,
  perda_motivo_id: null,
  primeira_parcela_paga_em: null,
  ...extra,
});
const venda = (entrada: number, total: number, extra: Partial<LeadDoRelatorio> = {}) =>
  lead({
    status: "venda",
    vendido_em: "2026-11-10T15:00:00Z",
    venda: { entrada, total, valor_parcela: 2500, cheia: total >= 28000 },
    ...extra,
  });
const nov = periodoDoMes("2026-11");

test("períodos e período anterior do mesmo tamanho", () => {
  assert.deepEqual(periodoDe("7d", "2026-12-06"), {
    atual: { de: "2026-11-30", ate: "2026-12-06" },
    anterior: { de: "2026-11-23", ate: "2026-11-29" },
  });
  assert.deepEqual(periodoDe("mes-passado", "2026-12-06"), {
    atual: { de: "2026-11-01", ate: "2026-11-30" },
    anterior: { de: "2026-10-01", ate: "2026-10-31" },
  });
  assert.deepEqual(periodoDe("mes", "2026-03-10").atual, { de: "2026-03-01", ate: "2026-03-10" });
  assert.deepEqual(periodoDe("personalizado", "2026-12-06", "2026-12-01", "2026-12-02").anterior, {
    de: "2026-11-29",
    ate: "2026-11-30",
  });
  assert.deepEqual(semanaDe("2026-12-06"), { de: "2026-11-30", ate: "2026-12-06" });
});

test("realizada, não compareceu, comparecimento e conversão", () => {
  const leads = [
    lead({}),
    lead({ status: "contrato" }),
    venda(8000, 38000),
    lead({ status: "noshow" }),
    lead({ status: "perdido", perda_motivo_id: "faltou", perdido_em: "2026-11-11T12:00:00Z" }),
    lead({ status: "perdido", perda_motivo_id: "antes", perdido_em: "2026-11-11T12:00:00Z" }),
    lead({ status: "perdido", perda_motivo_id: "caro", perdido_em: "2026-11-12T12:00:00Z" }),
    lead({ status: "aceitou", closer_id: null, inicio: null }),
  ];
  const r = numeros(nov, leads, [], motivos);
  assert.equal(r.calls, 7);
  assert.equal(r.realizadas, 4);
  assert.equal(r.naoCompareceram, 2);
  assert.equal(r.comparecimento, 4 / 6);
  assert.equal(r.vendas, 1);
  assert.equal(r.conversao, 1 / 4);
  assert.equal(r.faturamento, 38000);
  assert.equal(r.entradas, 8000);
  assert.deepEqual(porQuePerdemos(nov, leads, motivos).map((x) => x.total), [1, 1, 1]);
});

test("toques: envios contam fria, quente e follow", () => {
  const r = numeros(nov, [], [
    { sdr_id: "sdr1", dia: "2026-11-10", tipo: "fria", total: 40 },
    { sdr_id: "sdr1", dia: "2026-11-10", tipo: "quente", total: 30 },
    { sdr_id: "sdr1", dia: "2026-11-10", tipo: "follow", total: 80 },
    { sdr_id: "sdr1", dia: "2026-11-10", tipo: "conversao", total: 9 },
    { sdr_id: "sdr2", dia: "2026-11-10", tipo: "agendamento", total: 3 },
    { sdr_id: "sdr1", dia: "2026-10-31", tipo: "fria", total: 99 },
  ], motivos, {});
  assert.equal(r.envios, 150);
  assert.equal(r.conversoes, 9);
  assert.equal(r.agendamentos, 3);
});

test("aceitaram sem agenda e remarcadas", () => {
  const leads = [lead({ id: "a", status: "agendado" }), lead({ id: "b", status: "desistiu" }), lead({ id: "c", status: "aceitou" })];
  const ev = (lead_id: string, tipo: string, criado_em: string, detalhe = {}) => ({ lead_id, tipo, criado_em, quem: null, detalhe });
  const eventos = [
    ev("a", "aceitou", "2026-11-02T12:00:00Z"),
    ev("a", "agendou", "2026-11-05T12:00:00Z"),
    ev("b", "aceitou", "2026-11-03T12:00:00Z"),
    ev("c", "aceitou", "2026-11-04T12:00:00Z"),
    ev("a", "remarcou", "2026-11-06T12:00:00Z"),
    ev("a", "remarcou", "2026-11-07T12:00:00Z", { origem: "google" }),
  ];
  assert.deepEqual(aceites(nov, eventos, leads), { aceitaram: 3, agendaram: 1, desistiram: 1, aguardando: 1, mediaDias: 3 });
  assert.equal(remarcadas(nov, eventos), 1);
});

test("funil mostra quem fez cada etapa", () => {
  const pessoas = [
    { id: "sdr1", nome: "Lais", papel: "sdr" },
    { id: "c1", nome: "JP", papel: "closer" },
  ];
  const etapas = funil(nov, [lead({}), venda(4000, 28000)], [{ sdr_id: "sdr1", dia: "2026-11-03", tipo: "fria", total: 5 }], motivos, pessoas);
  assert.deepEqual(etapas.map((e) => e.total), [5, 0, null, 0, 2, 1, 1]);
  assert.deepEqual(etapas[6].quem.map((q) => q.nome), ["JP (fechou)", "Lais (agendou)"]);
});

test("relatório do dia com ranking e empate", () => {
  assert.deepEqual(ranking([3, 5, 5, 1], (x) => x).map((r) => r.posicao), [1, 1, 3, 4]);
  const texto = relatorioDoDia(
    "2026-11-10",
    [lead({ perfil: "eusouomac", agendado_em: "2026-11-10T12:00:00Z" })],
    [
      { sdr_id: "sdr1", dia: "2026-11-10", tipo: "agendamento", total: 2 },
      { sdr_id: "sdr2", dia: "2026-11-10", tipo: "agendamento", total: 2 },
      { sdr_id: "sdr1", dia: "2026-11-10", tipo: "fria", total: 10 },
    ],
    motivos,
    [
      { id: "sdr1", nome: "Lais", papel: "sdr" },
      { id: "sdr2", nome: "Mavi", papel: "sdr" },
      { id: "c1", nome: "JP", papel: "closer" },
    ],
  );
  assert.match(texto, /^RELATÓRIO DO DIA 10\/11\/2026/);
  assert.match(texto, /LAIS: 2\nMAVI: 2\nTotal: 4/);
  assert.match(texto, /Abordagens: 10 \(10 frias e 0 quentes\)/);
  assert.match(texto, /Eusouomac: 0 envios, 0 conversões, 1 agendamento/);
  assert.match(texto, /JP: 1 agendada, 1 realizada/);
  assert.match(texto, /1º LAIS \(2\)\n1º MAVI \(2\)/);
});

test("closer: faixa pela conversão, com as duas travas", () => {
  const c1 = { id: "c1", nome: "JP", papel: "closer" };
  // 60 realizadas, 9 vendas (15%): 5%.
  const base = Array.from({ length: 51 }, () => lead({}));
  const vendas = Array.from({ length: 9 }, () => venda(4000, 28000));
  let r = comissaoDaCloser(c1, nov, [...base, ...vendas], motivos, REGRAS_PADRAO);
  assert.equal(r.realizadas, 60);
  assert.equal(r.percentual, 0.05);
  assert.equal(r.valor, 9 * 4000 * 0.05);
  // 12 vendas em 60 (20%), todas cheias: 6%.
  r = comissaoDaCloser(c1, nov, [...base.slice(3), ...Array.from({ length: 12 }, () => venda(4000, 28000))], motivos, REGRAS_PADRAO);
  assert.equal(r.percentual, 0.06);
  // 20%, mas só metade cheia: segura em 5%.
  r = comissaoDaCloser(
    c1,
    nov,
    [...base.slice(3), ...Array.from({ length: 6 }, () => venda(4000, 28000)), ...Array.from({ length: 6 }, () => venda(3000, 18000))],
    motivos,
    REGRAS_PADRAO,
  );
  assert.equal(r.percentual, 0.05);
  assert.ok(r.trava?.includes("vendas cheias"));
  // Menos de 60 calls: primeira faixa, mesmo com conversão alta.
  r = comissaoDaCloser(c1, nov, [lead({}), venda(8000, 38000)], motivos, REGRAS_PADRAO);
  assert.equal(r.percentual, 0.03);
  assert.ok(r.trava?.includes("60 calls"));
});

test("closer: sem entrada vale o 1º pagamento; referido ganha 8%", () => {
  const c1 = { id: "c1", nome: "JP", papel: "closer" };
  const r = comissaoDaCloser(
    c1,
    nov,
    [
      venda(0, 36000, { venda: { entrada: 0, valor_parcela: 3500, total: 42000, cheia: true } }),
      venda(8000, 38000, { venda: { entrada: 8000, total: 38000, cheia: true, referido: true } }),
      venda(8000, 38000, { origem: "indicacao", venda: { entrada: 8000, total: 38000, cheia: true, referido: true } }),
    ],
    motivos,
    REGRAS_PADRAO,
  );
  assert.deepEqual(r.vendasDoMes.map((v) => [v.base, v.percentual, v.valor]), [
    [3500, 0.03, 105],
    [8000, 0.08, 640],
    [8000, 0.03, 240],
  ]);
  assert.equal(r.valor, 985);
});

test("SDR: venda paga no mês, indicação e bônus semanal", () => {
  const sdr = { id: "sdr1", nome: "Lais", papel: "sdr" };
  assert.deepEqual(semanasDoMes(nov).map((s) => s.ate), ["2026-11-07", "2026-11-14", "2026-11-21", "2026-11-28"]);
  const leads = [
    // Vendas com call em outubro (não entram no comparecimento de novembro).
    venda(4000, 28000, { inicio: "2026-10-20T13:00:00Z", primeira_parcela_paga_em: "2026-11-20" }),
    venda(4000, 28000, { inicio: "2026-10-20T13:00:00Z", origem: "indicacao", primeira_parcela_paga_em: "2026-11-21" }),
    venda(4000, 28000, { inicio: "2026-10-20T13:00:00Z", primeira_parcela_paga_em: "2026-12-01" }),
    venda(4000, 28000, { inicio: "2026-10-20T13:00:00Z" }),
    // Semana de 08 a 14/11: 4 realizadas e 1 falta = 80%.
    ...Array.from({ length: 4 }, () => lead({ inicio: "2026-11-12T13:00:00Z" })),
    lead({ status: "noshow", inicio: "2026-11-12T13:00:00Z" }),
    // Semana de 15 a 21/11: 2 realizadas e 1 falta = 67%, zera.
    ...Array.from({ length: 2 }, () => lead({ inicio: "2026-11-17T13:00:00Z" })),
    lead({ status: "noshow", inicio: "2026-11-17T13:00:00Z" }),
  ];
  const toques = [
    { sdr_id: "sdr1", dia: "2026-11-10", tipo: "agendamento", total: 36 },
    { sdr_id: "sdr1", dia: "2026-11-18", tipo: "agendamento", total: 31 },
  ];
  const r = comissaoDaSdr(sdr, nov, leads, toques, motivos, REGRAS_PADRAO, "2026-12-06");
  assert.deepEqual(r.vendasPagas.map((v) => v.valor), [100, 500]);
  assert.equal(r.aguardando.length, 1);
  const semana2 = r.semanas[1];
  assert.equal(semana2.agendados, 36);
  assert.equal(semana2.comparecimento, 0.8);
  assert.equal(semana2.valor, 300);
  assert.equal(r.semanas[2].zerada, true);
  assert.equal(r.semanas[2].valor, 0);
  assert.equal(r.valor, 900);
});

test("mês inteiro, regras por vigência e mês seguinte", () => {
  const r = calcularMes(
    "2026-11",
    { leads: [venda(8000, 38000)], toques: [], motivos, pessoas: [{ id: "c1", nome: "JP", papel: "closer" }] },
    REGRAS_PADRAO,
    "2026-12-06",
  );
  assert.equal(r.total, 240);
  const versoes = [
    { vigente_desde: "2026-01-01", regras: REGRAS_PADRAO },
    { vigente_desde: "2027-01-01", regras: { ...REGRAS_PADRAO, sdrPorVenda: 150 } },
  ];
  assert.equal(regrasDoMes(versoes, "2026-12").sdrPorVenda, 100);
  assert.equal(regrasDoMes(versoes, "2027-01").sdrPorVenda, 150);
  assert.equal(proximoMes("2026-12-06"), "2027-01");
  assert.equal(proximoMes("2026-05-31"), "2026-06");
});
