// Testes da agenda das closers. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { DIAS_LIDOS_DEPOIS } from "./google-regras.ts";
import { blocosDeDias, DIAS_DA_AGENDA, horariosDaFaixa, juntarFaixas, sugerirHorario, tempoRestante, type Horario } from "./agenda-closers.ts";

test("faixas que se encostam ou se sobrepõem viram uma", () => {
  assert.deepEqual(
    juntarFaixas([
      { dia: 1, inicio: "09:00", fim: "10:00" },
      { dia: 1, inicio: "10:00", fim: "11:00" },
      { dia: 1, inicio: "10:30", fim: "12:00" },
      { dia: 1, inicio: "14:00", fim: "15:00" },
      { dia: 2, inicio: "09:00", fim: "10:00" },
      { dia: 2, inicio: "11:00", fim: "10:00" },
    ]),
    [
      { dia: 1, inicio: "09:00", fim: "12:00" },
      { dia: 1, inicio: "14:00", fim: "15:00" },
      { dia: 2, inicio: "09:00", fim: "10:00" },
    ],
  );
});

test("exemplo do documento: 07-08, 09-10 e 11:30-12:30 com 45 + 15", () => {
  assert.deepEqual(horariosDaFaixa("07:00", "08:00", 45, 15), ["07:00"]);
  assert.deepEqual(horariosDaFaixa("09:00", "10:00", 45, 15), ["09:00"]);
  assert.deepEqual(horariosDaFaixa("11:30", "12:30", 45, 15), ["11:30"]);
  assert.deepEqual(horariosDaFaixa("09:00", "11:45", 45, 15), ["09:00", "10:00", "11:00"]);
  assert.deepEqual(horariosDaFaixa("09:00", "09:30", 45, 15), []);
});

const h = (closer: string, inicio: string, situacao: Horario["situacao"] = "livre"): Horario => ({
  closer_id: closer,
  inicio,
  situacao,
  reserva_id: null,
  reservado_por: null,
  minha: false,
});

test("sugestão: o livre mais próximo; empate vai para quem tem menos calls no dia, depois alfabética", () => {
  const nomes = { a: "Bia", b: "Ana", c: "Carla" };
  const lista = [
    h("a", "2026-12-07T13:00:00Z", "ocupado"),
    h("a", "2026-12-07T15:00:00Z"),
    h("b", "2026-12-07T13:00:00Z", "ocupado"),
    h("b", "2026-12-07T14:00:00Z", "ocupado"),
    h("b", "2026-12-07T15:00:00Z"),
    h("c", "2026-12-07T16:00:00Z"),
  ];
  assert.equal(sugerirHorario(lista, nomes)?.closer_id, "a");
  const empate = [h("a", "2026-12-07T15:00:00Z"), h("b", "2026-12-07T15:00:00Z")];
  assert.equal(sugerirHorario(empate, nomes)?.closer_id, "b");
  assert.equal(sugerirHorario([h("a", "2026-12-07T15:00:00Z", "reservado")], nomes), null);
});

test("tempo que falta para a reserva vencer", () => {
  const agora = new Date("2026-12-07T15:00:00Z");
  assert.equal(tempoRestante("2026-12-07T15:12:00Z", agora), "vence em 12 min");
  assert.equal(tempoRestante("2026-12-07T16:30:00Z", agora), "vence em 1h 30 min");
  assert.equal(tempoRestante("2026-12-07T14:59:00Z", agora), "venceu");
});

test("janela da agenda: blocos sem buraco nem repetição, dentro do que o banco aceita", () => {
  const blocos = blocosDeDias("2026-12-17", DIAS_DA_AGENDA);
  assert.deepEqual(blocos[0], { de: "2026-12-17", ate: "2026-12-30" });
  assert.deepEqual(blocos[1], { de: "2026-12-31", ate: "2027-01-13" });
  assert.deepEqual(blocos.at(-1), { de: "2027-01-28", ate: "2027-02-03" });
});

test("a Google Agenda é lida além do último dia que a SDR vê", () => {
  assert.ok(DIAS_LIDOS_DEPOIS > DIAS_DA_AGENDA);
  assert.equal(DIAS_DA_AGENDA % 7, 0);
});
