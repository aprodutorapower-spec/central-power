// Testes da rotina das SDRs. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contar,
  envios,
  enviosPorHora,
  horaSP,
  metaAte,
  noRitmo,
  porPerfil,
  proximoPrazo,
  relatorioDaSdr,
} from "./prospeccao.ts";

test("meta acumulada: 16 por hora a partir das 9h, teto de 160", () => {
  assert.equal(metaAte(8), 0);
  assert.equal(metaAte(9), 16);
  assert.equal(metaAte(11), 48);
  assert.equal(metaAte(18), 160);
  assert.equal(metaAte(22), 160);
});

test("ritmo compara envios com a meta da hora", () => {
  assert.equal(noRitmo(48, 11), true);
  assert.equal(noRitmo(47, 11), false);
  assert.equal(noRitmo(0, 8), true);
});

test("conversão não conta como envio", () => {
  const c = contar([
    { tipo: "fria" },
    { tipo: "quente" },
    { tipo: "follow" },
    { tipo: "follow" },
    { tipo: "conversao" },
    { tipo: "agendamento" },
  ]);
  assert.equal(envios(c), 4);
  assert.equal(c.conversao, 1);
  assert.equal(c.agendamento, 1);
});

test("hora em São Paulo, não em UTC", () => {
  assert.deepEqual(horaSP(new Date("2026-12-03T14:20:00Z")), { hora: 11, minuto: 20 });
  assert.deepEqual(horaSP(new Date("2026-12-04T02:30:00Z")), { hora: 23, minuto: 30 });
});

test("barras por hora: antes das 9h entra às 9h, conversão fica de fora", () => {
  const barras = enviosPorHora([
    { tipo: "fria", criado_em: "2026-12-03T10:30:00Z" }, // 7h30 em SP
    { tipo: "follow", criado_em: "2026-12-03T14:05:00Z" }, // 11h
    { tipo: "conversao", criado_em: "2026-12-03T14:06:00Z" },
    { tipo: "quente", criado_em: "2026-12-03T23:00:00Z" }, // 20h
  ]);
  assert.equal(barras.length, 10);
  assert.equal(barras[0].envios, 1);
  assert.equal(barras[2].envios, 1);
  assert.equal(barras[9].envios, 1);
});

test("próximo prazo é o primeiro grupo com item pendente", () => {
  assert.equal(proximoPrazo(new Set())?.id, "abertura");
  const abertura = new Set(["abertura-1", "abertura-2", "abertura-3", "abertura-4"]);
  assert.equal(proximoPrazo(abertura)?.id, "links1");
});

test("relatório no modelo do grupo Funis", () => {
  const c = contar([
    ...Array(18).fill({ tipo: "fria" }),
    ...Array(16).fill({ tipo: "quente" }),
    ...Array(28).fill({ tipo: "follow" }),
    ...Array(9).fill({ tipo: "conversao" }),
  ]);
  assert.equal(
    relatorioDaSdr("Lais", "2026-12-03", c),
    [
      "RELATÓRIO DE PROSPECÇÃO 03/12/2026",
      "Lais",
      "",
      "Agendamentos: 0",
      "",
      "Sendo:",
      "34 abordagens (18 frias e 16 quentes)",
      "28 follows",
      "9 conversões",
      "",
      "Total de envios: 62 de 160",
    ].join("\n"),
  );
});

test("relatório mostra transferências só quando há", () => {
  const c = contar([{ tipo: "agendamento" }]);
  const texto = relatorioDaSdr("Lais", "2026-12-03", c, {
    recebidos: [{ lead: "Ana", outra: "Bia" }],
    transferidos: [],
  });
  assert.match(texto, /Agendamentos: 1\nRecebidos por transferência: 1 \(Ana, de Bia\)\n\nSendo:/);
  assert.doesNotMatch(texto, /Transferidos/);
});

test("contagem por perfil e relatório da SDR com a quebra por perfil", () => {
  const toques = [
    { tipo: "fria", perfil: "eusouomac" },
    { tipo: "fria", perfil: "eusouomac" },
    { tipo: "conversao", perfil: "arthur" },
    { tipo: "follow", perfil: null },
  ];
  const perfis = porPerfil(toques);
  assert.equal(perfis.find((p) => p.id === "eusouomac")?.c.fria, 2);
  assert.equal(perfis.find((p) => p.id === "arthur")?.c.conversao, 1);
  const texto = relatorioDaSdr("Lais", "2026-12-07", contar(toques), undefined, perfis);
  assert.ok(texto.includes("Por perfil"));
  assert.ok(texto.includes("Eusouomac: 2 envios"));
  assert.ok(texto.includes("Arthur: 0 envios"));
});
