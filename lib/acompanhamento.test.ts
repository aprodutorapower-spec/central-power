// Testes do acompanhamento da entrega. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bateu,
  fimDoPrazo,
  linhaDoCliente,
  mesDoFim,
  metricas,
  qualificada,
  situacao,
  turmaDoMes,
  type ClienteDaTurma,
} from "./acompanhamento.ts";

const cliente = (p: Partial<ClienteDaTurma> = {}): ClienteDaTurma => ({
  id: "c",
  estrategista_id: "e",
  inicio: "2026-12-06",
  status: "ativa",
  concluida_em: null,
  nps_nota: null,
  nps_respondido_em: null,
  entregas: { feitas: 0, total: 7 },
  indicacoes: [],
  ...p,
});
const ind = (p = {}) => ({ profissional_liberal: true, indicacao_invalida: false, criado_em: "2027-01-10", agendado_em: "2027-01-12", ...p });

test("90 dias a partir de 6/12 vencem em 6/3 e a turma é março", () => {
  assert.equal(fimDoPrazo("2026-12-06"), "2027-03-06");
  assert.equal(mesDoFim("2026-12-06"), "2027-03");
  assert.equal(mesDoFim("2026-09-02"), "2026-12");
});

test("turma do mês deixa venda desfeita de fora", () => {
  const t = turmaDoMes([cliente(), cliente({ status: "cancelada" }), cliente({ inicio: "2026-11-01" })], "2027-03");
  assert.equal(t.length, 1);
});

test("indicação qualificada: liberal, válida e com call agendada até o fim do mês", () => {
  assert.ok(qualificada(ind(), "2027-03-31"));
  assert.ok(!qualificada(ind({ profissional_liberal: false }), "2027-03-31"));
  assert.ok(!qualificada(ind({ indicacao_invalida: true }), "2027-03-31"));
  assert.ok(!qualificada(ind({ agendado_em: null }), "2027-03-31"));
  assert.ok(!qualificada(ind({ agendado_em: "2027-04-02T10:00:00Z" }), "2027-03-31"));
});

test("situação: concluído, pronto para conferir, em andamento", () => {
  assert.equal(situacao(cliente({ concluida_em: "2027-03-01" })), "concluido");
  assert.equal(situacao(cliente({ entregas: { feitas: 7, total: 7 } })), "pronto");
  assert.equal(situacao(cliente({ entregas: { feitas: 6, total: 7 } })), "andamento");
});

test("linha do cliente: prazo, dias, indicações e NPS", () => {
  const l = linhaDoCliente(
    cliente({ concluida_em: "2027-02-20", nps_nota: 9, nps_respondido_em: "2027-02-21", indicacoes: [ind(), ind({ agendado_em: null })] }),
    "2027-03",
    "2027-03-01",
  );
  assert.equal(l.fim, "2027-03-06");
  assert.equal(l.meta, "2027-02-19");
  assert.equal(l.diasParaMeta, -10);
  assert.equal(l.diasFaltando, 5);
  assert.equal(l.diasLevados, 76);
  assert.ok(l.noPrazo);
  assert.equal(l.indicacoesRegistradas, 2);
  assert.equal(l.indicacoesQualificadas, 1);
  assert.ok(l.npsBom);
  const atrasado = linhaDoCliente(cliente({ concluida_em: "2027-03-07" }), "2027-03", "2027-03-10");
  assert.ok(!atrasado.noPrazo);
  assert.equal(atrasado.diasFaltando, -4);
});

test("métricas: quem não respondeu o NPS conta contra", () => {
  const linhas = [
    cliente({ concluida_em: "2027-03-01", nps_nota: 10, nps_respondido_em: "2027-03-02", indicacoes: [ind(), ind()] }),
    cliente({ concluida_em: "2027-03-01", nps_nota: 8, nps_respondido_em: "2027-03-02", indicacoes: [ind(), ind(), ind()] }),
    cliente({ concluida_em: "2027-03-01", indicacoes: [ind()] }),
  ].map((c) => linhaDoCliente(c, "2027-03", "2027-03-31"));
  const m = metricas(linhas);
  assert.deepEqual([m.clientes, m.noPrazo, m.indicacoes, m.npsBom, m.npsRespondidos], [3, 3, 6, 2, 2]);
  assert.equal(m.mediaIndicacoes, 2);
  assert.ok(bateu.prazo(m));
  assert.ok(bateu.indicacoes(m));
  assert.ok(!bateu.nps(m));
});

test("exemplo do Mac: 9 de 10 com nota 8+ bate o NPS", () => {
  const linhas = Array.from({ length: 10 }, (_, i) =>
    cliente({ nps_nota: i < 9 ? 8 : 3, nps_respondido_em: "2027-03-01" }),
  ).map((c) => linhaDoCliente(c, "2027-03", "2027-03-31"));
  assert.ok(bateu.nps(metricas(linhas)));
  assert.equal(metricas([]).mediaIndicacoes, null);
});
