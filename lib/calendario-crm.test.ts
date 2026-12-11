import { test } from "node:test";
import assert from "node:assert/strict";
import { callsDoDia, diasDaSemana, faixaDeHoras, minutosDoDia, segundaDa } from "./calendario-crm.ts";

test("semana do calendário começa na segunda", () => {
  assert.equal(segundaDa("2026-12-11"), "2026-12-07"); // sexta
  assert.equal(segundaDa("2026-12-13"), "2026-12-07"); // domingo
  assert.equal(segundaDa("2026-12-14"), "2026-12-14"); // segunda
  assert.deepEqual(diasDaSemana("2026-12-07").at(-1), "2026-12-13");
});

test("horário de Brasília e faixa de horas que cresce para caber a call", () => {
  assert.equal(minutosDoDia("2026-12-14T13:30:00Z"), 10 * 60 + 30);
  assert.deepEqual(faixaDeHoras([]), { de: 8, ate: 21 });
  assert.deepEqual(faixaDeHoras(["2026-12-14T10:00:00Z", "2026-12-14T23:30:00Z"]), { de: 7, ate: 22 });
});

test("calls que se encostam ficam lado a lado", () => {
  const calls = [
    { id: "a", inicio: "2026-12-14T13:00:00Z" },
    { id: "b", inicio: "2026-12-14T13:30:00Z" },
    { id: "c", inicio: "2026-12-14T15:00:00Z" },
    { id: "d", inicio: "2026-12-15T13:00:00Z" },
    { id: "e", inicio: null },
  ];
  const r = callsDoDia(calls, "2026-12-14");
  assert.deepEqual(r.calls.map((c) => [c.call.id, c.coluna]), [["a", 0], ["b", 1], ["c", 0]]);
  assert.equal(r.colunas, 2);
});
