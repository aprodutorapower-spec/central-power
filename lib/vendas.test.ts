// Testes das regras de venda das parcerias. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ehVendaCheia,
  formatarQuando,
  textoDoEvento,
  instanteDeBrasilia,
  mensagemDeErro,
  numeroBR,
  primeiraParcelaSugerida,
  somarMeses,
  statusEfetivo,
  textoDaCondicao,
  totalDaCondicao,
  textoNovaCall,
  voltouParaMarcar,
} from "./vendas.ts";

test("call agendada cujo horário passou fica aguardando confirmação", () => {
  const agora = new Date("2026-12-07T15:00:00Z");
  assert.equal(statusEfetivo("agendado", "2026-12-07T14:00:00Z", agora), "aguardando");
  assert.equal(statusEfetivo("agendado", "2026-12-07T16:00:00Z", agora), "agendado");
  assert.equal(statusEfetivo("realizada", "2026-12-07T14:00:00Z", agora), "realizada");
});

test("total e venda cheia (a partir de R$ 28 mil)", () => {
  const semCall = { entrada: 4000, parcelas: 12, valor_parcela: 2000 };
  assert.equal(totalDaCondicao(semCall), 28000);
  assert.equal(ehVendaCheia(28000), true);
  assert.equal(ehVendaCheia(18000), false);
});

test("texto da condição", () => {
  const texto = textoDaCondicao;
  assert.equal(texto({ entrada: 0, parcelas: 12, valor_parcela: 3500 }), "12x de R$ 3.500");
  assert.equal(texto({ entrada: 36000, parcelas: 0, valor_parcela: 0 }), "R$ 36.000 à vista");
  assert.equal(texto({ entrada: 8000, parcelas: 12, valor_parcela: 2500 }), "Entrada de R$ 8.000 + 12x de R$ 2.500");
});

test("somar meses: dia 31 cai no último dia do mês mais curto", () => {
  assert.equal(somarMeses("2026-12-03", 3), "2027-03-03");
  assert.equal(somarMeses("2026-11-30", 3), "2027-02-28");
  assert.equal(somarMeses("2027-12-31", 2), "2028-02-29");
});

test("1ª parcela: carência de 2 meses cai por volta do dia 91", () => {
  assert.equal(primeiraParcelaSugerida("2026-12-03", 2, 12), "2027-03-03");
  assert.equal(primeiraParcelaSugerida("2026-12-03", 0, 12), "2026-12-03");
  assert.equal(primeiraParcelaSugerida("2026-12-03", 0, 0), null);
});

test("data e hora de Brasília", () => {
  assert.equal(instanteDeBrasilia("2026-12-07", "14:00"), "2026-12-07T17:00:00.000Z");
  assert.equal(formatarQuando("2026-12-07T17:00:00.000Z"), "Seg 07/12, 14:00");
});

test("o que volta para a SDR marcar", () => {
  const hoje = "2026-12-07";
  const base = { perda_retomar_em: null, retomar_em: null };
  assert.equal(voltouParaMarcar({ ...base, status: "noshow" }, hoje), true);
  assert.equal(voltouParaMarcar({ ...base, status: "agendado" }, hoje), false);
  assert.equal(voltouParaMarcar({ ...base, status: "perdido", perda_retomar_em: "2026-12-07" }, hoje), true);
  assert.equal(voltouParaMarcar({ ...base, status: "perdido", perda_retomar_em: "2026-12-14" }, hoje), false);
  assert.equal(voltouParaMarcar({ ...base, status: "perdido" }, hoje), false);
  const faltas = new Set(["m-falta"]);
  assert.equal(voltouParaMarcar({ ...base, status: "perdido", perda_motivo_id: "m-falta" }, hoje, faltas), true);
  assert.equal(voltouParaMarcar({ ...base, status: "perdido", perda_motivo_id: "m-caro" }, hoje, faltas), false);
});

test("erro do banco vira mensagem em português", () => {
  assert.match(mensagemDeErro({ message: "ANTECEDENCIA" }), /2 horas/);
  assert.match(mensagemDeErro({ message: "qualquer" }), /Não foi possível/);
});

test("histórico do lead em português", () => {
  const nomes = { c1: "Karol", s1: "Lais", s2: "Bia" };
  assert.equal(
    textoDoEvento({ tipo: "agendou", de_status: null, para_status: "agendado",
      detalhe: { closer_id: "c1", inicio: "2026-12-07T17:00:00Z" } }, nomes),
    "Call agendada com Karol para Seg 07/12, 14:00",
  );
  assert.equal(
    textoDoEvento({ tipo: "transferiu", de_status: null, para_status: null,
      detalhe: { de: "s1", para: "s2", recado: "" } }, nomes),
    "Transferido de Lais para Bia",
  );
  assert.equal(
    textoDoEvento({ tipo: "status", de_status: "agendado", para_status: "realizada", detalhe: {} }, nomes),
    "Agendado → Call realizada",
  );
});

test("valor digitado no jeito brasileiro", () => {
  assert.equal(numeroBR("3.500"), 3500);
  assert.equal(numeroBR("R$ 8.000"), 8000);
  assert.equal(numeroBR("1250,50"), 1250.5);
  assert.equal(numeroBR(""), null);
});

test("quadro de nova call agendada", () => {
  const base = {
    nome: "Ana Teste",
    instagram: "@anateste",
    email: "",
    whatsapp: "11999990000",
    seller: "Bia",
    perfil: "eusouomac",
    inicio: "2026-12-10T17:00:00Z",
    closer: "Kiko",
    origem: "seguidor",
  };
  assert.equal(
    textoNovaCall(base),
    "NOVA CALL AGENDADA\n\nNome: Ana Teste\nInstagram: www.instagram.com/anateste\nEmail:\nNúmero: 11999990000\nComo chegou: Seguidor do Instagram\n\nSeller: Bia\nPerfil: Eusouomac\n\nCloser: Kiko\nData e horário: Qui 10/12, 14:00 (horário de Brasília)",
  );
  const completo = textoNovaCall({ ...base, meet_link: "https://meet.google.com/abc", observacao: " quer parcelar " });
  assert.ok(completo.endsWith("\nLink da call: https://meet.google.com/abc\nObservação: quer parcelar"));
});
