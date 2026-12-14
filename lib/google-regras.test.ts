// Testes das regras da Google Agenda. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acaoDoGoogle,
  eventoApagado,
  lerTitulo,
  liberaAgenda,
  lidaHa,
  precisaDeEvento,
  separarEventos,
  tituloDoBloqueio,
  tituloParaStatus,
  type EventoDoGoogle,
} from "./google-regras.ts";

test("títulos especiais e códigos", () => {
  assert.equal(lerTitulo("LIVRE").especial, "livre");
  assert.equal(lerTitulo("  livre ").especial, "livre");
  assert.equal(lerTitulo("Lívre").especial, "livre");
  assert.equal(lerTitulo("Livre para almoço").especial, null);
  assert.equal(lerTitulo("Bloqueado").especial, "bloqueio");
  assert.deepEqual(lerTitulo("bloqueado: médico"), {
    especial: "bloqueio",
    codigo: null,
    base: "bloqueado: médico",
    motivo: "médico",
  });
  assert.equal(lerTitulo("Bloqueado amanhã").especial, null);
  assert.deepEqual(lerTitulo("# Reunião Ana x Carol"), {
    especial: null,
    codigo: "nao_compareceu",
    base: "Reunião Ana x Carol",
    motivo: "",
  });
  assert.equal(lerTitulo("  #Reunião Ana x Carol").codigo, "nao_compareceu");
  assert.equal(lerTitulo("- Reunião Ana x Carol").codigo, "remarcou");
  assert.equal(lerTitulo("Reunião Ana x Carol").codigo, null);
});

test("título do evento acompanha o status do CRM", () => {
  assert.equal(tituloParaStatus("Reunião Ana x Carol", "noshow"), "# Reunião Ana x Carol");
  assert.equal(tituloParaStatus("# Reunião Ana x Carol", "noshow"), "# Reunião Ana x Carol");
  assert.equal(tituloParaStatus("# Reunião Ana x Carol", "realizada"), "Reunião Ana x Carol");
  assert.equal(tituloParaStatus("- Reunião Ana x Carol", "agendado"), "- Reunião Ana x Carol");
  assert.equal(tituloParaStatus("Reunião Ana x Carol", "venda"), "Reunião Ana x Carol");
  assert.equal(tituloDoBloqueio(""), "Bloqueado");
  assert.equal(tituloDoBloqueio(" dentista "), "Bloqueado: dentista");
});

const ev = (extra: Partial<EventoDoGoogle>): EventoDoGoogle => ({
  id: "e1",
  summary: "Reunião Ana x Carol",
  start: { dateTime: "2026-12-10T10:00:00-03:00" },
  end: { dateTime: "2026-12-10T10:45:00-03:00" },
  updated: "2026-12-08T12:00:00Z",
  ...extra,
});

test("separa calls, LIVRE, bloqueios e compromissos", () => {
  const { eventos, bloqueios } = separarEventos(
    [
      ev({ id: "call" }),
      ev({ id: "livre", summary: "LIVRE" }),
      ev({ id: "bloq", summary: "Bloqueado: médico" }),
      ev({ id: "dentista", summary: "Dentista" }),
      ev({ id: "transparente", summary: "Lembrete", transparency: "transparent" }),
      ev({ id: "recusado", summary: "Reunião", attendees: [{ self: true, responseStatus: "declined" }] }),
      ev({ id: "cancelado", summary: "Algo", status: "cancelled" }),
      ev({ id: "dia", summary: "Viagem", start: { date: "2026-12-11" }, end: { date: "2026-12-12" } }),
    ],
    new Map([["call", "lead-1"]]),
  );
  assert.deepEqual(
    eventos.map((e) => [e.id, e.tipo, e.lead_id]),
    [
      ["call", "call", "lead-1"],
      ["livre", "livre", null],
      ["dentista", "compromisso", null],
      ["dia", "compromisso", null],
    ],
  );
  assert.equal(eventos[3].inicio, "2026-12-11T03:00:00.000Z");
  assert.equal(eventos[3].fim, "2026-12-12T03:00:00.000Z");
  assert.deepEqual(bloqueios, [
    { id: "bloq", inicio: "2026-12-10T13:00:00.000Z", fim: "2026-12-10T13:45:00.000Z", motivo: "médico" },
  ]);
});

const call = {
  status: "agendado",
  inicio: "2026-12-10T13:00:00+00:00",
  atualizado_em: "2026-12-08T11:00:00Z",
};
const antes = new Date("2026-12-10T12:00:00Z");

test("# no título mais novo que o CRM: não compareceu", () => {
  assert.deepEqual(acaoDoGoogle(call, ev({ summary: "# Reunião Ana x Carol" }), antes), { tipo: "nao_compareceu" });
  // O CRM mudou depois: vale o CRM.
  assert.equal(
    acaoDoGoogle({ ...call, atualizado_em: "2026-12-08T13:00:00Z" }, ev({ summary: "# Reunião" }), antes),
    null,
  );
});

test("# depois de a call virar Realizada sozinha também vale", () => {
  const realizada = { ...call, status: "realizada", atualizado_em: "2026-12-10T15:45:00Z" };
  const depois = new Date("2026-12-10T18:00:00Z");
  assert.deepEqual(
    acaoDoGoogle(realizada, ev({ summary: "# Reunião", updated: "2026-12-10T17:00:00Z" }), depois),
    { tipo: "nao_compareceu" },
  );
  // "#" antigo, anterior à mudança no CRM (closer marcou Realizada à mão): vale o CRM.
  assert.equal(acaoDoGoogle(realizada, ev({ summary: "# Reunião", updated: "2026-12-10T15:00:00Z" }), depois), null);
  // Sem "#", nada muda.
  assert.equal(acaoDoGoogle(realizada, ev({ updated: "2026-12-10T17:00:00Z" }), depois), null);
});

test("tirar o # devolve a call", () => {
  assert.deepEqual(acaoDoGoogle({ ...call, status: "noshow" }, ev({}), antes), { tipo: "voltou" });
  assert.equal(acaoDoGoogle({ ...call, status: "noshow" }, ev({ summary: "# Reunião" }), antes), null);
});

test("mudar o horário no Google remarca", () => {
  assert.deepEqual(
    acaoDoGoogle(
      call,
      ev({ summary: "- Reunião", start: { dateTime: "2026-12-11T15:00:00-03:00" }, end: { dateTime: "2026-12-11T15:45:00-03:00" } }),
      antes,
    ),
    { tipo: "remarcou", inicio: "2026-12-11T18:00:00.000Z" },
  );
  assert.equal(acaoDoGoogle(call, ev({}), antes), null);
});

test("sem código, 2 horas depois do fim vira Realizada", () => {
  // Fim às 10:45 de Brasília = 13:45 UTC; Realizada a partir das 15:45 UTC.
  assert.equal(acaoDoGoogle(call, ev({}), new Date("2026-12-10T15:44:00Z")), null);
  assert.deepEqual(acaoDoGoogle(call, ev({}), new Date("2026-12-10T15:45:00Z")), { tipo: "realizada" });
  // Mesmo com o CRM mais novo (lead transferido, por exemplo).
  assert.deepEqual(
    acaoDoGoogle({ ...call, atualizado_em: "2026-12-10T14:00:00Z" }, ev({}), new Date("2026-12-10T16:00:00Z")),
    { tipo: "realizada" },
  );
  assert.equal(acaoDoGoogle({ ...call, atualizado_em: "2026-12-10T14:00:00Z" }, ev({ summary: "# R" }), new Date("2026-12-10T16:00:00Z")), null);
  assert.equal(acaoDoGoogle({ ...call, status: "venda" }, ev({}), new Date("2026-12-10T16:00:00Z")), null);
});

test("quando a call precisa ou libera evento no Google", () => {
  const agora = new Date("2026-12-09T12:00:00Z");
  assert.equal(precisaDeEvento("agendado", "2026-12-10T13:00:00Z", agora), true);
  assert.equal(precisaDeEvento("agendado", "2026-12-08T13:00:00Z", agora), false);
  assert.equal(precisaDeEvento("noshow", "2026-12-10T13:00:00Z", agora), false);
  assert.equal(liberaAgenda("remarcar", "2026-12-08T13:00:00Z", agora), true);
  assert.equal(liberaAgenda("perdido", "2026-12-10T13:00:00Z", agora), true);
  assert.equal(liberaAgenda("perdido", "2026-12-08T13:00:00Z", agora), false);
  assert.equal(liberaAgenda("noshow", "2026-12-10T13:00:00Z", agora), false);
});

test("selo de leitura", () => {
  const agora = new Date("2026-12-09T12:00:00Z");
  assert.equal(lidaHa(null, agora), "ainda não lida");
  assert.equal(lidaHa("2026-12-09T11:59:30Z", agora), "lida agora");
  assert.equal(lidaHa("2026-12-09T11:50:00Z", agora), "lida há 10 min");
  assert.equal(lidaHa("2026-12-09T10:00:00Z", agora), "lida há 2 horas");
});

test("evento apagado no Google devolve a call futura para a SDR", () => {
  assert.equal(eventoApagado(call, null, antes), true);
  assert.equal(eventoApagado(call, ev({ status: "cancelled" }), antes), true);
  assert.equal(eventoApagado(call, ev({}), antes), false);
  // Call que já passou ou que não está mais marcada: não mexe.
  assert.equal(eventoApagado(call, null, new Date("2026-12-10T14:00:00Z")), false);
  assert.equal(eventoApagado({ ...call, status: "realizada" }, null, antes), false);
});
