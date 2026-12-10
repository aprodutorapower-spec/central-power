// Testes da conferência das agendas com as páginas do Google. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { compararAgenda, fimDoDia, inicioDoDia, linhasDasDiferencas, periodoConferido } from "./conferencia-agenda.ts";

// Seg 14/12/2026, horários de Brasília.
const h = (hora: string, dia = "14") => new Date(`2026-12-${dia}T${hora}:00-03:00`).toISOString();
const periodo = { de: inicioDoDia("2026-12-14"), ate: fimDoDia("2026-12-15") };

test("tudo igual: nenhuma diferença", () => {
  assert.deepEqual(
    compararAgenda({
      ...periodo,
      pagina: [h("11:00"), h("16:00")],
      grade: [
        { inicio: h("11:00"), situacao: "livre" },
        { inicio: h("14:00"), situacao: "ocupado" },
        { inicio: h("16:00"), situacao: "livre" },
      ],
    }),
    [],
  );
});

test("Central oferece horário que a página não oferece", () => {
  const difs = compararAgenda({
    ...periodo,
    pagina: [h("11:00")],
    grade: [
      { inicio: h("11:00"), situacao: "livre" },
      { inicio: h("12:00"), situacao: "livre" },
    ],
  });
  assert.deepEqual(difs, [{ tipo: "so_na_central", inicio: h("12:00") }]);
});

test("página oferece horário fora de Meus horários; ocupado na Central não é diferença", () => {
  const difs = compararAgenda({
    ...periodo,
    pagina: [h("09:00"), h("14:00")],
    grade: [{ inicio: h("14:00"), situacao: "ocupado" }],
  });
  assert.deepEqual(difs, [{ tipo: "so_na_pagina", inicio: h("09:00") }]);
});

test("fora do período e horário que passou não contam", () => {
  const difs = compararAgenda({
    ...periodo,
    pagina: [h("10:00", "20")],
    grade: [
      { inicio: h("10:00", "21"), situacao: "livre" },
      { inicio: h("15:00"), situacao: "passou" },
    ],
  });
  assert.deepEqual(difs, []);
});

test("duração diferente aparece primeiro e o texto agrupa por dia", () => {
  const difs = compararAgenda({
    ...periodo,
    pagina: [h("08:00"), h("09:30", "15")],
    grade: [{ inicio: h("17:00"), situacao: "livre" }, { inicio: h("18:00"), situacao: "livre" }],
    duracaoPagina: 60,
    duracaoCentral: 45,
  });
  assert.equal(difs[0].tipo, "duracao");
  assert.deepEqual(linhasDasDiferencas(difs), [
    "Duração da call: 60 min na página do Google, 45 min na Central.",
    "A Central oferece e a página do Google não: seg 14/12 17h, 18h.",
    "A página do Google oferece e não está em Meus horários: seg 14/12 08h; ter 15/12 09h30.",
  ]);
});

test("período conferido: de amanhã até 13 dias depois", () => {
  assert.deepEqual(periodoConferido("2026-12-30"), { de: "2026-12-31", ate: "2027-01-12" });
});
