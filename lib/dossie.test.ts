import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contarRespondidas,
  lacunas,
  perguntasDaSecao,
  proximoCodigoFonte,
  proximoCodigoPergunta,
  respostaVazia,
  SECOES,
  TOTAL_PADRAO,
  type Resposta,
} from "./dossie.ts";

const r = (codigo: string, extra: Partial<Resposta> = {}): Resposta => ({ ...respostaVazia(codigo, "A"), ...extra });

test("o modelo do Marco tem 23 perguntas padrão, de P01 a P23, sem repetir", () => {
  const codigos = SECOES.flatMap((s) => s.perguntas.map(([c]) => c));
  assert.equal(TOTAL_PADRAO, 23);
  assert.equal(new Set(codigos).size, 23);
  assert.equal(codigos[0], "P01");
  assert.equal(codigos.at(-1), "P23");
});

test("pergunta extra pega o próximo número livre e não renumera", () => {
  assert.equal(proximoCodigoPergunta([]), "P24");
  assert.equal(proximoCodigoPergunta(["P01", "P24", "P26"]), "P27");
  assert.equal(proximoCodigoFonte([]), "F1");
  assert.equal(proximoCodigoFonte(["F1", "F3"]), "F4");
});

test("extras entram no fim da seção, em ordem de número", () => {
  const extras = [r("P26", { pergunta: "Segunda extra" }), r("P24", { pergunta: "Primeira extra" }), r("P01")];
  const lista = perguntasDaSecao(SECOES[0], extras);
  assert.deepEqual(
    lista.map((p) => p.codigo),
    ["P01", "P02", "P03", "P04", "P24", "P26"],
  );
  assert.equal(lista[4].extra, true);
});

test("contagem e painel de lacunas", () => {
  const respostas = [
    r("P01", { status: "respondida" }),
    r("P02", { status: "parcial" }),
    r("P03", { status: "respondida", followup: "Confirmar a data", followup_status: "enviada" }),
    r("P04", { status: "respondida", followup: "Já resolvido", followup_status: "resolvida" }),
    r("P24", { pergunta: "Extra", status: "respondida" }),
  ];
  assert.deepEqual(contarRespondidas(respostas), { respondidas: 4, total: 24 });
  const mapa = new Map(respostas.map((x) => [x.codigo, x]));
  const abertas = lacunas(perguntasDaSecao(SECOES[0], respostas), mapa).map((l) => l.pergunta.codigo);
  assert.deepEqual(abertas, ["P02", "P03"]);
});
