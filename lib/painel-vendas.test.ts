import { test } from "node:test";
import assert from "node:assert/strict";
import {
  callsDoDia,
  doCloser,
  fotografia,
  periodoDoPainel,
  porPerfil,
  resumo,
  textoDoResumo,
  totaisPorPerfil,
  type LeadDoPainel,
} from "./painel-vendas.ts";
import type { Motivo, Toque } from "./relatorios.ts";

const motivos = new Map<string, Motivo>([
  ["falta", { id: "falta", texto: "Não compareceu", sem_call: true, nao_compareceu: true }],
  ["caro", { id: "caro", texto: "Achou caro", sem_call: false, nao_compareceu: false }],
]);

const lead = (x: Partial<LeadDoPainel> & { id: string }): LeadDoPainel => ({
  nome: x.id,
  instagram: `@${x.id}`,
  sdr_id: "bia",
  closer_id: "kiko",
  origem: "seguidor",
  perfil: "eusouomac",
  status: "agendado",
  inicio: null,
  agendado_em: null,
  vendido_em: null,
  perdido_em: null,
  venda: null,
  perda_motivo_id: null,
  ...x,
});

// Quarta, 09/12/2026, 15h de Brasília.
const agora = new Date("2026-12-09T18:00:00Z");
const semana = { de: "2026-12-07", ate: "2026-12-13" };

const leads: LeadDoPainel[] = [
  lead({ id: "a", status: "venda", inicio: "2026-12-08T13:00:00Z", agendado_em: "2026-12-07T12:00:00Z", vendido_em: "2026-12-08T15:00:00Z", venda: { total: 8000 } }),
  lead({ id: "b", status: "realizada", inicio: "2026-12-09T13:00:00Z", agendado_em: "2026-12-07T12:00:00Z" }),
  lead({ id: "c", status: "agendado", inicio: "2026-12-09T20:00:00Z", agendado_em: "2026-12-08T12:00:00Z", perfil: "arthur" }),
  lead({ id: "d", status: "perdido", inicio: "2026-12-08T17:00:00Z", agendado_em: "2026-12-07T12:00:00Z", perdido_em: "2026-12-08T18:00:00Z", perda_motivo_id: "caro" }),
  lead({ id: "e", status: "perdido", inicio: "2026-12-09T12:00:00Z", agendado_em: "2026-12-07T12:00:00Z", perdido_em: "2026-12-09T13:00:00Z", perda_motivo_id: "falta" }),
  lead({ id: "f", status: "agendado", inicio: "2026-12-09T14:00:00Z", agendado_em: "2026-12-08T12:00:00Z", closer_id: "jp", sdr_id: "lais" }),
  lead({ id: "g", status: "aceitou", closer_id: null }),
];

const toques: Toque[] = [
  { sdr_id: "bia", dia: "2026-12-08", tipo: "fria", perfil: "eusouomac", total: 40 },
  { sdr_id: "bia", dia: "2026-12-08", tipo: "conversao", perfil: "eusouomac", total: 6 },
  { sdr_id: "bia", dia: "2026-12-01", tipo: "fria", perfil: "eusouomac", total: 99 },
  { sdr_id: "lais", dia: "2026-12-09", tipo: "follow", perfil: "arthur", total: 10 },
];

test("períodos do painel: semana de segunda a domingo e escolha livre", () => {
  assert.deepEqual(periodoDoPainel(undefined, "2026-12-10").periodo, semana);
  assert.deepEqual(periodoDoPainel("semana-passada", "2026-12-10").periodo, { de: "2026-11-30", ate: "2026-12-06" });
  assert.deepEqual(periodoDoPainel("mes-passado", "2026-12-10").periodo, { de: "2026-11-01", ate: "2026-11-30" });
  assert.deepEqual(periodoDoPainel("28d", "2026-12-10").periodo, { de: "2026-11-13", ate: "2026-12-10" });
  assert.equal(periodoDoPainel("x", "2026-12-10", "2026-12-01", "2026-12-05").chave, "personalizado");
});

test("calls de hoje em ordem, com aguardando confirmação para a que já passou", () => {
  const calls = callsDoDia(leads, "2026-12-09", agora);
  assert.deepEqual(calls.map((c) => c.lead.id), ["e", "b", "f", "c"]);
  assert.equal(calls.find((c) => c.lead.id === "f")?.status, "aguardando");
  assert.equal(calls.find((c) => c.lead.id === "c")?.status, "agendado");
});

test("resumo do período", () => {
  const r = resumo(semana, leads, toques, motivos);
  assert.equal(r.envios, 50);
  assert.equal(r.conversoes, 6);
  assert.equal(r.calls, 6);
  assert.equal(r.realizadas, 3); // a, b, d
  assert.equal(r.naoCompareceram, 1); // e
  assert.equal(r.vendas, 1);
  assert.equal(r.emNegociacao, 1); // b
  assert.equal(r.perdidosDepoisDaCall, 1); // d
  const soJp = resumo(semana, leads, toques, motivos, { closer: "jp" });
  assert.equal(soJp.calls, 1);
  assert.equal(soJp.envios, 0);
  assert.match(textoDoResumo(r, "07/12 a 13/12", ""), /Calls realizadas: 3/);
});

test("fotografia de onde os leads estão agora", () => {
  const f = fotografia(leads, motivos, agora);
  assert.equal(f.total, 7);
  assert.equal(f.cartoes.proximas, 1);
  assert.equal(f.cartoes.aguardando, 1);
  assert.equal(f.cartoes.vendas, 1);
  assert.deepEqual(f.acumulado, { leads: 7, agendadas: 6, realizadas: 3, contratos: 1, vendas: 1, perdidos: 2 });
  assert.equal(f.fatias[0].status, "aceitou");
});

test("por perfil do Instagram e SDR", () => {
  const linhas = porPerfil(semana, leads, toques, motivos);
  const mac = linhas.find((l) => l.perfil === "eusouomac" && l.sdr === "bia");
  assert.deepEqual(
    { envios: mac?.envios, conversoes: mac?.conversoes, agendamentos: mac?.agendamentos, realizadas: mac?.realizadas, vendas: mac?.vendas },
    { envios: 40, conversoes: 6, agendamentos: 4, realizadas: 3, vendas: 1 },
  );
  const totais = totaisPorPerfil(linhas);
  assert.equal(totais.find((t) => t.perfil === "eusouomac")?.agendamentos, 5); // 4 da Bia + f da Lais
});

test("por closer: ganhos, perdas, conversão e quanto falta para a meta", () => {
  const k = doCloser(semana, leads, motivos, agora, "kiko");
  assert.equal(k.calls, 5);
  assert.equal(k.realizadas, 3);
  assert.equal(k.ganhos, 1);
  assert.equal(k.perdas, 2);
  assert.equal(k.andamento, 2); // b realizada, c agendada
  assert.equal(k.faltam, 0); // 30% de 3 = 0,9 → 1 venda, já tem 1
  assert.equal(k.lista.length, 5);
  const todos = doCloser(semana, leads, motivos, agora, null);
  assert.equal(todos.calls, 6);
});
