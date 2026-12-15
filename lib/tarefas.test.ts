import assert from "node:assert/strict";
import { test } from "node:test";
import { agrupar, grupoDaTarefa, passoEhMeu, textoDoPrazo, type Tarefa } from "./tarefas.ts";

const hoje = "2026-12-15";
const t = (extra: Partial<Tarefa>): Tarefa => ({
  chave: `minha:${extra.titulo}`,
  origem: "minha",
  id: "x",
  titulo: "Tarefa",
  descricao: "",
  prazo: null,
  status: "a_fazer",
  projeto: null,
  link: null,
  ...extra,
});

test("grupo pelo prazo", () => {
  assert.equal(grupoDaTarefa({ prazo: "2026-12-14", status: "a_fazer" }, hoje), "atrasada");
  assert.equal(grupoDaTarefa({ prazo: "2026-12-15", status: "fazendo" }, hoje), "hoje");
  assert.equal(grupoDaTarefa({ prazo: "2026-12-16", status: "a_fazer" }, hoje), "amanha");
  assert.equal(grupoDaTarefa({ prazo: "2026-12-22", status: "a_fazer" }, hoje), "semana");
  assert.equal(grupoDaTarefa({ prazo: "2026-12-23", status: "a_fazer" }, hoje), "depois");
  assert.equal(grupoDaTarefa({ prazo: null, status: "a_fazer" }, hoje), "sem_prazo");
  // Feita vai para o fim, mesmo vencida.
  assert.equal(grupoDaTarefa({ prazo: "2026-12-01", status: "feito" }, hoje), "feita");
});

test("agrupar mantém a ordem dos grupos e ordena pelo prazo", () => {
  const grupos = agrupar(
    [
      t({ titulo: "B", prazo: "2026-12-15" }),
      t({ titulo: "Sem", prazo: null }),
      t({ titulo: "Velha", prazo: "2026-12-10" }),
      t({ titulo: "A", prazo: "2026-12-15" }),
    ],
    hoje,
  );
  assert.deepEqual(
    grupos.map((g) => [g.chave, g.tarefas.map((x) => x.titulo)]),
    [
      ["atrasada", ["Velha"]],
      ["hoje", ["A", "B"]],
      ["sem_prazo", ["Sem"]],
    ],
  );
});

test("passo da linha do tempo é de quem o playbook diz", () => {
  assert.equal(passoEhMeu("Titular", "titular", "Marco"), true);
  assert.equal(passoEhMeu("Titular e apoio", "apoio", "Marco"), true);
  assert.equal(passoEhMeu("Titular", "apoio", "Marco"), false);
  assert.equal(passoEhMeu("Ricardo", "titular", "Marco"), false);
  // Quem é citado pelo nome vê, mesmo sem ser titular nem apoio (o admin).
  assert.equal(passoEhMeu("Titular e Ricardo", null, "Ricardo"), true);
  assert.equal(passoEhMeu("Ricardo", null, "Ricardo Hass"), false);
  assert.equal(passoEhMeu("Titular e Mac", null, "Ma"), false);
});

test("texto do prazo", () => {
  assert.equal(textoDoPrazo("2026-12-15", hoje), "Hoje · 15/12");
  assert.equal(textoDoPrazo("2026-12-16", hoje), "Amanhã · 16/12");
  assert.equal(textoDoPrazo("2026-12-12", hoje), "Venceu há 3 dias · 12/12");
  assert.equal(textoDoPrazo("2026-12-20", hoje), "Em 5 dias · 20/12");
  assert.equal(textoDoPrazo(null, hoje), "Sem prazo");
});
