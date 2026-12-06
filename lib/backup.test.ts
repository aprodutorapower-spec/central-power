// Testes da cópia do banco. Rodar com: npm test
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { abrirCopia, copiasVencidas, fecharCopia, nomeDaCopia } from "./backup.ts";

const SEGREDO = randomBytes(32).toString("base64");

test("a cópia abre de volta igual", () => {
  const dados = { gerado_em: "2026-12-06", tabelas: { "public.leads": [{ id: 1, nome: "Ána" }] } };
  const arquivo = fecharCopia(dados, SEGREDO);
  assert.deepEqual(abrirCopia(arquivo, SEGREDO), dados);
  assert.ok(!arquivo.toString("utf8").includes("Ána"), "o conteúdo não fica legível");
});

test("chave errada ou arquivo mexido não abre", () => {
  const arquivo = fecharCopia({ a: 1 }, SEGREDO);
  assert.throws(() => abrirCopia(arquivo, randomBytes(32).toString("base64")));
  const mexido = Buffer.from(arquivo);
  mexido[mexido.length - 1] ^= 1;
  assert.throws(() => abrirCopia(mexido, SEGREDO));
  assert.throws(() => fecharCopia({}, "curta"));
});

test("só apaga as cópias mais velhas que o prazo", () => {
  const nomes = ["2026-10-06", "2026-10-07", "2026-12-06"].map(nomeDaCopia);
  assert.deepEqual(copiasVencidas(nomes, "2026-12-06", 60), [nomeDaCopia("2026-10-06")]);
  assert.deepEqual(copiasVencidas(["backups/outro.txt"], "2026-12-06"), []);
});
