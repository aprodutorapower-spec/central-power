// Testes da entrega das parcerias. Rodar com: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { lerTempo, ordenarClientes, resumirEntregas, situacaoDaEntrega, somarExtras, textoDoPrazo, textoDoTempo, type Entrega } from "./entregas.ts";

const HOJE = "2026-12-10";
const e = (id: string, ordem: number, prazo: string | null, status: Entrega["status"] = "a_fazer"): Entrega => ({
  id, titulo: id, ordem, prazo, status,
});

test("situação da entrega pelo prazo", () => {
  assert.equal(situacaoDaEntrega(e("a", 1, "2026-12-09"), HOJE), "atrasada");
  assert.equal(situacaoDaEntrega(e("a", 1, "2026-12-10"), HOJE), "vence_hoje");
  assert.equal(situacaoDaEntrega(e("a", 1, "2026-12-13"), HOJE), "vence_logo");
  assert.equal(situacaoDaEntrega(e("a", 1, "2026-12-17"), HOJE), "vence_logo");
  assert.equal(situacaoDaEntrega(e("a", 1, "2026-12-18"), HOJE), "no_prazo");
  assert.equal(situacaoDaEntrega(e("a", 1, null), HOJE), "sem_prazo");
  assert.equal(situacaoDaEntrega(e("a", 1, "2026-12-01", "feito"), HOJE), "feita");
  assert.equal(situacaoDaEntrega(e("a", 1, "2026-12-01", "fazendo"), HOJE), "atrasada");
});

test("texto do prazo", () => {
  assert.equal(textoDoPrazo(e("a", 1, "2026-12-09"), HOJE), "atrasada há 1 dia");
  assert.equal(textoDoPrazo(e("a", 1, "2026-12-05"), HOJE), "atrasada há 5 dias");
  assert.equal(textoDoPrazo(e("a", 1, "2026-12-11"), HOJE), "vence amanhã");
  assert.equal(textoDoPrazo(e("a", 1, "2026-12-20"), HOJE), "vence em 10 dias");
  assert.equal(textoDoPrazo(e("a", 1, "2026-12-01", "feito"), HOJE), "");
  assert.equal(textoDoPrazo(e("a", 1, null), HOJE), "");
});

test("resumo: contagem e próxima entrega", () => {
  const r = resumirEntregas(
    [e("feita", 1, "2026-12-01", "feito"), e("sem prazo", 2, null), e("longe", 3, "2026-12-30"), e("atrasada", 4, "2026-12-08")],
    HOJE,
  );
  assert.equal(r.total, 4);
  assert.equal(r.feitas, 1);
  assert.equal(r.atrasadas, 1);
  assert.equal(r.proxima?.id, "atrasada");
});

test("resumo sem prazos: próxima é a primeira em aberto pela ordem", () => {
  const r = resumirEntregas([e("b", 2, null), e("a", 1, null, "feito"), e("c", 3, null)], HOJE);
  assert.equal(r.proxima?.id, "b");
  assert.equal(resumirEntregas([e("a", 1, null, "feito")], HOJE).proxima, null);
});

test("ordem dos clientes: ativas, atrasadas, prazo, venda mais antiga", () => {
  const c = (nome: string, status: "ativa" | "encerrada" | "cancelada", inicio: string, entregas: Entrega[]) => ({
    nome, status, inicio, resumo: resumirEntregas(entregas, HOJE),
  });
  const lista = ordenarClientes([
    c("encerrada", "encerrada", "2026-11-01", [e("x", 1, "2026-12-01")]),
    c("em dia nova", "ativa", "2026-12-05", [e("x", 1, "2026-12-20")]),
    c("atrasada", "ativa", "2026-12-06", [e("x", 1, "2026-12-09")]),
    c("em dia perto", "ativa", "2026-12-07", [e("x", 1, "2026-12-12")]),
    c("sem prazo velha", "ativa", "2026-11-20", [e("x", 1, null)]),
    c("cancelada", "cancelada", "2026-10-01", []),
  ]);
  assert.deepEqual(lista.map((x) => x.nome), [
    "atrasada", "em dia perto", "em dia nova", "sem prazo velha", "encerrada", "cancelada",
  ]);
});

test("extras: soma quantidade e tempo, tempo em branco não soma", () => {
  assert.deepEqual(somarExtras([{ minutos: 30 }, { minutos: null }, { minutos: 90 }]), { quantidade: 3, minutos: 120 });
  assert.deepEqual(somarExtras([]), { quantidade: 0, minutos: 0 });
});

test("texto do tempo", () => {
  assert.equal(textoDoTempo(0), "");
  assert.equal(textoDoTempo(45), "45 min");
  assert.equal(textoDoTempo(60), "1h");
  assert.equal(textoDoTempo(95), "1h35");
  assert.equal(textoDoTempo(125), "2h05");
});

test("ler o tempo digitado", () => {
  assert.equal(lerTempo(""), null);
  assert.equal(lerTempo("45"), 45);
  assert.equal(lerTempo("45 min"), 45);
  assert.equal(lerTempo("1h"), 60);
  assert.equal(lerTempo("1h30"), 90);
  assert.equal(lerTempo("1:30"), 90);
  assert.equal(lerTempo("1,5h"), 90);
  assert.ok(Number.isNaN(lerTempo("bastante")));
});
