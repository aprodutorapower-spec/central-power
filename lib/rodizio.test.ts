import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alertasDoCliente,
  comissaoDoMes,
  gravacaoValida,
  janelaDoMes,
  mesAtual,
  motivoParaRecusar,
  oportunidades,
  pendenciasDaPessoa,
  somarMeses,
  type CallRodizio,
} from "./rodizio.ts";

const T = "titular";
let n = 0;
const call = (mes: number, quem: string, extra: Partial<CallRodizio> = {}): CallRodizio => ({
  id: String(n++),
  parceria_id: "p",
  mes,
  estrategista_id: quem,
  status: "assumida",
  dia: null,
  indicacoes: false,
  assunto: "",
  marcada_para: null,
  realizada_em: null,
  gravacao: null,
  ...extra,
});
const base = { inicio: "2026-12-07", titular: T, hoje: "2026-12-20" };

test("soma meses como o Postgres", () => {
  assert.equal(somarMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(somarMeses("2027-12-07", 3), "2028-03-07");
  assert.equal(somarMeses("2026-01-31", 2), "2026-03-31");
});

test("janela e mês atual", () => {
  assert.deepEqual(janelaDoMes("2026-12-07", 4), { de: "2027-03-07", ate: "2027-04-06" });
  assert.equal(mesAtual("2026-12-07", "2026-12-07"), 1);
  assert.equal(mesAtual("2026-12-07", "2027-01-06"), 1);
  assert.equal(mesAtual("2026-12-07", "2027-01-07"), 2);
  assert.equal(mesAtual("2026-12-07", "2027-03-10"), 4);
});

test("titular não faz o mês 4, mas pode o 5", () => {
  assert.equal(motivoParaRecusar({ ...base, calls: [], mes: 4, estrategista: T }), "seguidos");
  assert.equal(motivoParaRecusar({ ...base, calls: [call(4, "marco")], mes: 5, estrategista: T }), null);
});

test("dois meses seguidos pode, três não (exemplo do Ricardo)", () => {
  const calls = [call(4, "marco"), call(5, "marco")];
  assert.equal(motivoParaRecusar({ ...base, calls, mes: 6, estrategista: "marco" }), "seguidos");
  assert.equal(motivoParaRecusar({ ...base, calls, mes: 6, estrategista: T }), null);
  assert.equal(motivoParaRecusar({ ...base, calls, mes: 6, estrategista: "alexandre" }), null);
  // Também conta o que já está marcado depois: 4 e 6 com ele, o 5 fecharia 3 seguidos.
  assert.equal(motivoParaRecusar({ ...base, calls: [call(4, "marco"), call(6, "marco")], mes: 5, estrategista: "marco" }), "seguidos");
});

test("mesma pessoa duas vezes no mês e mais de 2 calls no mês", () => {
  assert.equal(motivoParaRecusar({ ...base, calls: [call(7, "marco")], mes: 7, estrategista: "marco" }), "repetido");
  const cheio = [call(7, "marco"), call(7, "alexandre")];
  assert.equal(motivoParaRecusar({ ...base, calls: cheio, mes: 7, estrategista: "haron" }), "cheio");
});

test("fora do rodízio e mês que já passou", () => {
  assert.equal(motivoParaRecusar({ ...base, calls: [], mes: 3, estrategista: "marco" }), "mes");
  assert.equal(motivoParaRecusar({ ...base, calls: [], mes: 13, estrategista: "marco" }), "mes");
  const depois = { ...base, hoje: "2027-05-01" };
  assert.equal(motivoParaRecusar({ ...depois, calls: [], mes: 4, estrategista: "marco" }), "passou");
  assert.equal(motivoParaRecusar({ ...depois, calls: [], mes: 4, estrategista: "marco", podePassado: true }), null);
});

test("alertas: mês passado sem call feita, mês atual sem ninguém e próximo mês vazio", () => {
  const hoje = "2027-04-10"; // mês 5
  const alertas = alertasDoCliente({ inicio: "2026-12-07", hoje, calls: [call(4, "marco")] });
  assert.deepEqual(alertas.map((a) => a.mes), [4, 5, 6]);
  const ok = alertasDoCliente({
    inicio: "2026-12-07",
    hoje,
    calls: [call(4, "marco", { status: "feita", dia: "2027-03-20" }), call(5, "alexandre", { marcada_para: "2027-04-20T17:00:00Z" }), call(6, "haron", { marcada_para: "2027-05-20T17:00:00Z" })],
    agora: new Date("2027-04-10T12:00:00Z"),
  });
  assert.deepEqual(ok, []);
  assert.deepEqual(alertasDoCliente({ inicio: "2026-12-07", hoje: "2026-12-20", calls: [] }), []);
  assert.deepEqual(alertasDoCliente({ inicio: "2026-12-07", hoje: "2027-02-10", calls: [] }).map((a) => a.mes), [4]);
});

test("comissão: R$ 50 por call feita no mês, + R$ 50 com indicações", () => {
  const calls = [
    call(4, "marco", { status: "feita", dia: "2027-03-20", indicacoes: true }),
    call(4, "alexandre", { status: "feita", dia: "2027-03-28" }),
    call(5, "marco", { status: "feita", dia: "2027-04-02" }),
    call(5, "haron"),
  ];
  const linhas = comissaoDoMes(calls, "2027-03");
  assert.deepEqual(
    linhas.sort((a, b) => a.estrategista_id.localeCompare(b.estrategista_id)),
    [
      { estrategista_id: "alexandre", calls: 1, comIndicacoes: 0, valor: 50 },
      { estrategista_id: "marco", calls: 1, comIndicacoes: 1, valor: 100 },
    ],
  );
});

test("link da gravação precisa ser endereço completo", () => {
  assert.equal(gravacaoValida("https://drive.google.com/file/d/abc/view"), true);
  assert.equal(gravacaoValida("http://loom.com/share/x"), true);
  assert.equal(gravacaoValida("drive.google.com/abc"), false);
  assert.equal(gravacaoValida("gravei no zoom"), false);
});

test("alertas da call assumida: sem horário e horário que passou sem registro", () => {
  const hoje = "2027-04-10"; // mês 5
  const agora = new Date("2027-04-10T15:00:00-03:00");
  const sem = alertasDoCliente({ inicio: "2026-12-07", hoje, agora, calls: [call(4, "a", { status: "feita", dia: "2027-03-20" }), call(5, "b"), call(6, "c")] });
  assert.deepEqual(sem.map((a) => a.texto), [
    "Mês 5: call assumida sem dia e horário marcados.",
    "Mês 6: call assumida sem dia e horário marcados.",
  ]);
  const passou = alertasDoCliente({
    inicio: "2026-12-07",
    hoje,
    agora,
    calls: [call(4, "a", { status: "feita", dia: "2027-03-20" }), call(5, "b", { marcada_para: "2027-04-09T17:00:00Z" }), call(6, "c", { marcada_para: "2027-05-10T17:00:00Z" })],
  });
  assert.deepEqual(passou.map((a) => a.texto), ["Mês 5: a call de Sex 09/04, 14:00 já passou e não foi registrada como feita."]);
});

test("oportunidades: mês vazio que começou ou começa em 7 dias, se a pessoa pode", () => {
  const cli = { id: "p", nome: "Cliente", titular_id: T, inicio: "2026-12-07" };
  // mês 4 começa em 07/03/2027
  assert.deepEqual(oportunidades({ clientes: [cli], calls: [], pessoa: "marco", hoje: "2027-02-27" }), []);
  assert.deepEqual(oportunidades({ clientes: [cli], calls: [], pessoa: "marco", hoje: "2027-02-28" }).map((o) => o.mes), [4]);
  // titular não pode o mês 4
  assert.deepEqual(oportunidades({ clientes: [cli], calls: [], pessoa: T, hoje: "2027-03-10" }), []);
  // mês já com alguém não é oportunidade (a 2ª call só se o expert pedir)
  assert.deepEqual(oportunidades({ clientes: [cli], calls: [call(4, "alexandre")], pessoa: "marco", hoje: "2027-03-10" }), []);
  // depois de 2 meses seguidos, a mesma pessoa não vê o 3º
  const dois = [call(4, "marco"), call(5, "marco")];
  assert.deepEqual(oportunidades({ clientes: [cli], calls: dois, pessoa: "marco", hoje: "2027-05-05" }), []);
  assert.deepEqual(oportunidades({ clientes: [cli], calls: dois, pessoa: "alexandre", hoje: "2027-05-05" }).map((o) => o.mes), [6]);
});

test("pendências: falta horário ou falta registrar a call que passou", () => {
  const cli = { id: "p", nome: "Cliente", titular_id: T, inicio: "2026-12-07" };
  const agora = new Date("2027-03-20T12:00:00Z");
  const calls = [
    call(4, "marco", { marcada_para: "2027-03-15T17:00:00Z" }),
    call(5, "marco"),
    call(6, "marco", { marcada_para: "2027-05-20T17:00:00Z" }),
    call(7, "alexandre"),
  ];
  assert.deepEqual(
    pendenciasDaPessoa({ clientes: [cli], calls, pessoa: "marco", hoje: "2027-03-20", agora }).map((p) => [p.call.mes, p.falta]),
    [[4, "registro"], [5, "horario"]],
  );
});
